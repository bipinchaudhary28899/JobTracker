import "server-only";
import { eq, sql, type SQL } from "drizzle-orm";
import { withUser, type Tx } from "@/db";
import { users } from "@/db/schema";
import { statusMeta } from "@/lib/constants";
import { setApplicationStatusFor } from "@/lib/mutations";
import { referralJobsTx } from "@/lib/referrals";
import {
  reminderColumns, reminderSettingsOf, type NotificationAction, type ReminderGroup, type ReminderKind,
  type ReminderSettings,
} from "@/lib/reminder-settings";
import { roundMeta } from "@/lib/tracks";

// Smart reminders. Nothing is scheduled: every read computes the current
// reminders from the student's data, then applies what they did with each one
// (read / dismissed / snoozed) from notification_states, keyed by a
// deterministic key so the state survives recomputation.

export type Reminder = {
  key: string;
  kind: ReminderKind;
  title: string;
  body: string;
  /** ISO instant: the interview time, or the due date at the daily reminder time. */
  dueAt: string | null;
  group: ReminderGroup;
  applicationId: string | null;
  read: boolean;
};

export type Inbox = { unread: number; items: Reminder[] };

const CLOSED = ["rejected", "withdrawn", "no_response"];
/** Status-based "pending assessment" reminders stop after this many days without a status change. */
const ASSESSMENT_STATUS_WINDOW_DAYS = 30;
/** "No response" reminders show for this many days after crossing the threshold. */
const NO_RESPONSE_WINDOW_DAYS = 30;

const list = (items: readonly string[]) => sql.join(items.map((i) => sql`${i}`), sql`, `);
const isoUtc = (ts: SQL) => sql`to_char((${ts}) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const compactTs = (iso: string) => iso.replace(/[-:]/g, "").slice(0, 13); // 20261201T1030

type Ctx = { tz: string; today: string; tomorrow: string; settings: ReminderSettings; counted: string[] };

async function context(tx: Tx): Promise<Ctx> {
  const [u] = await tx.select().from(users).where(sql`${users.id} = app_user_id()`);
  if (!u) throw new Error("User not found");
  const [d] = (
    await tx.execute<{ today: string; tomorrow: string }>(sql`
      select to_char((now() at time zone ${u.timezone})::date, 'YYYY-MM-DD') as today,
             to_char((now() at time zone ${u.timezone})::date + 1, 'YYYY-MM-DD') as tomorrow`)
  ).rows;
  return { tz: u.timezone, today: d.today, tomorrow: d.tomorrow, settings: reminderSettingsOf(u), counted: u.countedActivityTypes };
}

function groupFor(date: string | null, today: string): ReminderGroup {
  if (!date || date === today) return "today";
  return date < today ? "overdue" : "upcoming";
}

function fmtDay(d: string) {
  return new Date(d + "T00:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}
function fmtTime(iso: string, tz: string) {
  return new Date(iso).toLocaleString("en-US", {
    weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: tz,
  });
}
const dayDiff = (a: string, b: string) => Math.round((Date.parse(a + "T00:00:00Z") - Date.parse(b + "T00:00:00Z")) / 86_400_000);

/** Every reminder that applies right now, before read / dismiss / snooze state. */
async function compute(tx: Tx, c: Ctx): Promise<Omit<Reminder, "read">[]> {
  const { tz, today, settings: s } = c;
  // A date-only reminder is due at the student's daily reminder time on that day.
  const dueAt = (date: SQL) => isoUtc(sql`((${date}) + ${s.dailyReminderTime}::time) at time zone ${tz}`);
  const out: Omit<Reminder, "read">[] = [];
  const followUpApps = new Set<string>();

  if (s.followUps) {
    const rows = (
      await tx.execute<{ id: string; company: string; title: string; status: string; d: string; due: string }>(sql`
        select a.id, a.company, a.title, a.status, to_char(a.next_follow_up, 'YYYY-MM-DD') as d,
               ${dueAt(sql`a.next_follow_up`)} as due
        from applications a
        where a.next_follow_up is not null and a.next_follow_up <= ${today}::date + 1
          and a.status not in (${list(CLOSED)})
        order by a.next_follow_up limit 300`)
    ).rows;
    for (const r of rows) {
      followUpApps.add(r.id);
      const late = dayDiff(today, r.d);
      const when = late > 0 ? `${plural(late, "day")} overdue` : late === 0 ? "due today" : "due tomorrow";
      out.push({
        key: `follow_up:${r.id}:${r.d}`,
        kind: "follow_up",
        title: `Follow up with ${r.company}`,
        body: `${r.title} · ${statusMeta(r.status).label} · ${when}`,
        dueAt: r.due,
        group: groupFor(r.d, today),
        applicationId: r.id,
      });
    }
  }

  const pendingAssessmentApps = new Set<string>();
  if (s.interviews || s.assessments) {
    const rows = (
      await tx.execute<{
        id: string; round_type: string; round_title: string | null; app_id: string; company: string; title: string;
        at: string | null; d: string | null; past: boolean | null; soon: boolean | null;
      }>(sql`
        select r.id, r.round_type, r.title as round_title, r.application_id as app_id, a.company, a.title,
               case when r.scheduled_at is null then null else ${isoUtc(sql`r.scheduled_at`)} end as at,
               to_char((r.scheduled_at at time zone ${tz})::date, 'YYYY-MM-DD') as d,
               r.scheduled_at <= now() as past,
               r.scheduled_at <= now() + interval '48 hours' as soon
        from interview_rounds r join applications a on a.id = r.application_id
        where r.outcome = 'scheduled' and a.status not in (${list(CLOSED)})
          and (r.scheduled_at is null or (
                r.scheduled_at >= ((${today}::date - 7)::timestamp at time zone ${tz})
                and r.scheduled_at <= now() + interval '7 days'))
        order by r.scheduled_at nulls last limit 300`)
    ).rows;
    for (const r of rows) {
      const meta = roundMeta(r.round_type);
      const label = r.round_title?.trim() || meta.label;
      if (meta.category === "assessment") {
        if (!s.assessments) continue;
        pendingAssessmentApps.add(r.app_id);
        out.push({
          key: `assessment:round:${r.id}:${r.at ? compactTs(r.at) : "nodate"}`,
          kind: "assessment",
          title: `${label} for ${r.company}`,
          body: !r.at
            ? `${r.title} · No deadline set. Record the outcome when it's done.`
            : r.past
              ? `${r.title} · Was due ${fmtTime(r.at, tz)}. Record the outcome.`
              : `${r.title} · Due ${fmtTime(r.at, tz)}`,
          dueAt: r.at,
          group: groupFor(r.d, today),
          applicationId: r.app_id,
        });
      } else {
        // Interviews: the next 48 hours, plus the last two days if the outcome wasn't recorded.
        if (!s.interviews || !r.at || !r.d || !r.soon || dayDiff(today, r.d) > 2) continue;
        out.push({
          key: `interview:${r.id}:${compactTs(r.at)}`,
          kind: "interview",
          title: `${label} with ${r.company}`,
          body: r.past ? `${r.title} · Was ${fmtTime(r.at, tz)}. How did it go? Record the outcome.` : `${r.title} · ${fmtTime(r.at, tz)}`,
          dueAt: r.at,
          group: groupFor(r.d, today),
          applicationId: r.app_id,
        });
      }
    }
  }

  if (s.assessments) {
    const rows = (
      await tx.execute<{ id: string; company: string; title: string; since: string }>(sql`
        select a.id, a.company, a.title, to_char((a.status_updated_at at time zone ${tz})::date, 'YYYY-MM-DD') as since
        from applications a
        where a.status = 'online_assessment'
          and a.status_updated_at >= now() - make_interval(days => ${ASSESSMENT_STATUS_WINDOW_DAYS})
        order by a.status_updated_at desc limit 100`)
    ).rows;
    for (const r of rows) {
      if (pendingAssessmentApps.has(r.id)) continue;
      out.push({
        key: `assessment:app:${r.id}:${r.since}`,
        kind: "assessment",
        title: `Assessment pending: ${r.company}`,
        body: `${r.title} · In Online Assessment since ${fmtDay(r.since)}. Finish it, or update the status.`,
        dueAt: null,
        group: "today",
        applicationId: r.id,
      });
    }
  }

  if (s.noResponse) {
    const n = s.noResponseDays;
    const rows = (
      await tx.execute<{ id: string; company: string; title: string; status: string; since: string; d: string; due: string }>(sql`
        with x as (
          select a.*, (a.status_updated_at at time zone ${tz})::date as since from applications a
          where a.status in ('applied', 'resume_viewed'))
        select x.id, x.company, x.title, x.status, to_char(x.since, 'YYYY-MM-DD') as since,
               to_char(x.since + ${n}::int, 'YYYY-MM-DD') as d, ${dueAt(sql`x.since + ${n}::int`)} as due
        from x
        where x.since <= ${today}::date - ${n}::int and x.since > ${today}::date - ${n + NO_RESPONSE_WINDOW_DAYS}::int
        order by x.since desc limit 200`)
    ).rows;
    for (const r of rows) {
      if (followUpApps.has(r.id)) continue;
      const days = dayDiff(today, r.since);
      const what = r.status === "resume_viewed" ? "Resume viewed" : "Applied";
      out.push({
        key: `no_response:${r.id}:${r.since}`,
        kind: "no_response",
        title: `No response from ${r.company}`,
        body: `${r.title} · ${what} ${plural(days, "day")} ago. Follow up, or mark it No Response.`,
        dueAt: r.due,
        group: groupFor(r.d, today),
        applicationId: r.id,
      });
    }
  }

  // Contact follow-ups (Contacts screen), shown with the application follow-ups.
  if (s.followUps) {
    const rows = (
      await tx.execute<{ id: string; name: string; company: string | null; referral_status: string; d: string; due: string; app: string | null }>(sql`
        select c.id, c.name, c.company, c.referral_status, to_char(c.next_follow_up, 'YYYY-MM-DD') as d,
               ${dueAt(sql`c.next_follow_up`)} as due, c.application_id as app
        from contacts c
        where c.next_follow_up is not null and c.next_follow_up <= ${today}::date + 1
          and c.referral_status not in ('referred', 'declined')
        order by c.next_follow_up limit 200`)
    ).rows;
    for (const r of rows) {
      const late = dayDiff(today, r.d);
      const when = late > 0 ? `${plural(late, "day")} overdue` : late === 0 ? "due today" : "due tomorrow";
      const ask = r.referral_status === "to_ask" ? "Ask for a referral" : r.referral_status === "asked" ? "Referral asked" : "Follow up";
      out.push({
        key: `contact:${r.id}:${r.d}`,
        kind: "contact",
        title: `Follow up with ${r.name}${r.company ? ` (${r.company})` : ""}`,
        body: `${ask} · ${when}`,
        dueAt: r.due,
        group: groupFor(r.d, today),
        applicationId: r.app,
      });
    }
  }

  // Referrals: apply with a referral you got, thank the others, stop waiting, nudge, ask more people.
  if (s.followUps) {
    const { jobs } = await referralJobsTx(tx);
    for (const j of jobs) {
      const anchor = j.referees[0]?.referralId;
      if (!anchor) continue;
      for (const t of j.todo) {
        const ids = "referralIds" in t ? t.referralIds : "referralId" in t ? [t.referralId] : [anchor];
        const urgent = t.kind === "apply_via_link" || t.kind === "apply_anyway";
        out.push({
          key: `referral:${t.kind}:${ids[0]}:${ids.length}`,
          kind: "referral",
          title: `${j.company}${j.role ? ` · ${j.role}` : ""}`,
          body: t.text,
          dueAt: null,
          group: urgent || t.kind === "thank" ? "today" : "upcoming",
          applicationId: j.applicationId,
        });
      }
    }
  }

  if (s.dailyGoal && c.counted.length) {
    const [{ n }] = (
      await tx.execute<{ n: number }>(sql`
        select coalesce(sum(case when a.type in ('applied','saved_job') then a.quantity else 1 end), 0)::int as n
        from activities a
        where (a.occurred_at at time zone ${tz})::date = ${today}::date and a.type in (${list(c.counted)})`)
    ).rows;
    if (n < s.dailyGoalCount) {
      const left = s.dailyGoalCount - n;
      out.push({
        key: `daily_goal:${today}`,
        kind: "daily_goal",
        title: `Daily goal: ${n} of ${s.dailyGoalCount}`,
        body: `Log ${plural(left, "more step")} today to hit your goal and keep the streak going.`,
        dueAt: (await tx.execute<{ due: string }>(sql`select ${dueAt(sql`${today}::date`)} as due`)).rows[0].due,
        group: "today",
        applicationId: null,
      });
    }
  }
  return out;
}

const GROUP_ORDER: Record<ReminderGroup, number> = { overdue: 0, today: 1, upcoming: 2 };

async function inbox(tx: Tx): Promise<Inbox> {
  const c = await context(tx);
  const all = await compute(tx, c);
  const states = all.length
    ? (
        await tx.execute<{ key: string; read: boolean; hidden: boolean }>(sql`
          select key, read_at is not null as read,
                 (dismissed_at is not null or coalesce(snoozed_until > now(), false)) as hidden
          from notification_states where key in (${list(all.map((r) => r.key))})`)
      ).rows
    : [];
  const byKey = new Map(states.map((s) => [s.key, s]));
  const items = all
    .filter((r) => !byKey.get(r.key)?.hidden)
    .map((r) => ({ ...r, read: byKey.get(r.key)?.read ?? false }))
    .sort((a, b) => {
      const g = GROUP_ORDER[a.group] - GROUP_ORDER[b.group];
      if (g) return g;
      const x = a.dueAt ?? "9999", y = b.dueAt ?? "9999";
      // Overdue: most recent first. Today / upcoming: soonest first.
      return a.group === "overdue" ? y.localeCompare(x) : x.localeCompare(y);
    });
  return { unread: items.filter((i) => !i.read).length, items };
}

export async function getInbox(userId: string) {
  return withUser(userId, inbox);
}

/** Marks reminders read, dismisses them, snoozes them for a day, or closes quiet applications. */
export async function applyNotificationAction(userId: string, a: NotificationAction) {
  if (a.action === "close_quiet") {
    // "Mark No Response": only applications still waiting (applied / resume viewed) are closed,
    // through the normal status change so the history and side effects match the app.
    const ids = [...new Set(a.keys.map((k) => k.split(":")[1]))];
    const waiting = await withUser(userId, async (tx) =>
      (await tx.execute<{ id: string }>(sql`select id from applications where id in (${list(ids)}) and status in ('applied', 'resume_viewed')`)).rows.map((r) => r.id));
    for (const id of waiting) await setApplicationStatusFor(userId, id, "no_response");
  }
  await withUser(userId, async (tx) => {
    let keys: string[];
    let action: "read" | "dismiss" | "snooze";
    if (a.action === "close_quiet") {
      keys = a.keys; // closed above; the reminders go away
      action = "dismiss";
    } else if (a.action === "read_all") {
      keys = (await inbox(tx)).items.filter((i) => !i.read).map((i) => i.key);
      action = "read";
    } else {
      keys = [...new Set(a.keys)];
      action = a.action;
    }
    if (!keys.length) return;
    const values = sql.join(keys.map((k) => sql`(${k})`), sql`, `);
    const [ins, upd] =
      action === "read"
        ? [sql`now(), null::timestamptz, null::timestamptz`, sql`read_at = coalesce(notification_states.read_at, now())`]
        : action === "dismiss"
          ? [sql`now(), now(), null::timestamptz`, sql`dismissed_at = now(), read_at = coalesce(notification_states.read_at, now())`]
          : [sql`null::timestamptz, null::timestamptz, now() + interval '1 day'`, sql`snoozed_until = now() + interval '1 day', read_at = null`];
    await tx.execute(sql`
      insert into notification_states (key, read_at, dismissed_at, snoozed_until)
      select v.k, ${ins} from (values ${values}) as v(k)
      on conflict (user_id, key) do update set ${upd}, updated_at = now()`);
  });
}

export async function getReminderSettings(userId: string) {
  return withUser(userId, async (tx) => {
    const [u] = await tx.select().from(users).where(eq(users.id, userId));
    if (!u) throw new Error("User not found");
    return reminderSettingsOf(u);
  });
}

export async function updateReminderSettings(userId: string, patch: Partial<ReminderSettings>) {
  const cols = reminderColumns(patch);
  return withUser(userId, async (tx) => {
    if (Object.keys(cols).length) await tx.update(users).set(cols).where(eq(users.id, userId));
    const [u] = await tx.select().from(users).where(eq(users.id, userId));
    return reminderSettingsOf(u);
  });
}
