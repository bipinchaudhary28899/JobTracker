import "server-only";
import { sql } from "drizzle-orm";
import { withUser } from "@/db";
import { SUBMITTED } from "@/lib/constants";
import { roundMeta } from "@/lib/tracks";

// Calendar events derived from interview rounds, follow-up dates and
// applications. Dates are calendar days in the student's time zone.

export type CalendarEvent = {
  id: string;
  kind: "interview" | "assessment" | "follow_up" | "applied";
  /** YYYY-MM-DD in the student's time zone. */
  date: string;
  /** ISO instant for timed events (interviews, assessments). */
  at: string | null;
  title: string;
  subtitle: string | null;
  applicationId: string | null;
  /** Round outcome for interviews / assessments, application status for follow-ups. */
  status: string | null;
};

export type AppliedEntry = { id: string; company: string; title: string; status: string };

const list = (items: readonly string[]) => sql.join(items.map((i) => sql`${i}`), sql`, `);
const CLOSED = ["rejected", "withdrawn", "no_response"];
export const MAX_CALENDAR_DAYS = 400;

export async function getCalendar(userId: string, from: string, to: string) {
  return withUser(userId, async (tx) => {
    const [u] = (
      await tx.execute<{ tz: string; today: string }>(sql`
        select timezone as tz, to_char((now() at time zone timezone)::date, 'YYYY-MM-DD') as today
        from users where id = app_user_id()`)
    ).rows;
    const tz = u.tz;

    const rounds = (
      await tx.execute<{
        id: string; round_type: string; round_title: string | null; outcome: string; app_id: string;
        company: string; title: string; d: string; at: string;
      }>(sql`
        select r.id, r.round_type, r.title as round_title, r.outcome, r.application_id as app_id, a.company, a.title,
               to_char((r.scheduled_at at time zone ${tz})::date, 'YYYY-MM-DD') as d,
               to_char(r.scheduled_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as at
        from interview_rounds r join applications a on a.id = r.application_id
        where r.scheduled_at is not null and r.outcome <> 'cancelled'
          and (r.scheduled_at at time zone ${tz})::date between ${from}::date and ${to}::date
        order by r.scheduled_at`)
    ).rows;

    const followUps = (
      await tx.execute<{ id: string; company: string; title: string; status: string; d: string }>(sql`
        select a.id, a.company, a.title, a.status, to_char(a.next_follow_up, 'YYYY-MM-DD') as d
        from applications a
        where a.next_follow_up between ${from}::date and ${to}::date and a.status not in (${list(CLOSED)})
        order by a.next_follow_up, a.company`)
    ).rows;

    const applied = (
      await tx.execute<{ id: string; company: string; title: string; status: string; d: string }>(sql`
        select a.id, a.company, a.title, a.status, to_char(a.date_applied, 'YYYY-MM-DD') as d
        from applications a
        where a.date_applied between ${from}::date and ${to}::date and a.status in (${list(SUBMITTED)})
        order by a.date_applied, a.created_at`)
    ).rows;

    const events: CalendarEvent[] = [];
    for (const r of rounds) {
      const meta = roundMeta(r.round_type);
      events.push({
        id: `round:${r.id}`,
        kind: meta.category === "assessment" ? "assessment" : "interview",
        date: r.d,
        at: r.at,
        title: `${r.round_title?.trim() || meta.label} · ${r.company}`,
        subtitle: r.title,
        applicationId: r.app_id,
        status: r.outcome,
      });
    }
    for (const f of followUps) {
      events.push({
        id: `follow_up:${f.id}`,
        kind: "follow_up",
        date: f.d,
        at: null,
        title: `Follow up · ${f.company}`,
        subtitle: f.title,
        applicationId: f.id,
        status: f.status,
      });
    }
    const appliedByDay: Record<string, AppliedEntry[]> = {};
    for (const a of applied) (appliedByDay[a.d] ??= []).push({ id: a.id, company: a.company, title: a.title, status: a.status });
    for (const [d, apps] of Object.entries(appliedByDay)) {
      const names = [...new Set(apps.map((a) => a.company))];
      events.push({
        id: `applied:${d}`,
        kind: "applied",
        date: d,
        at: null,
        title: `Applied to ${apps.length} ${apps.length === 1 ? "job" : "jobs"}`,
        subtitle: names.slice(0, 3).join(", ") + (names.length > 3 ? ` +${names.length - 3} more` : ""),
        applicationId: apps.length === 1 ? apps[0].id : null,
        status: null,
      });
    }
    const order = { interview: 0, assessment: 1, follow_up: 2, applied: 3 };
    events.sort((a, b) =>
      a.date.localeCompare(b.date) || (a.at ?? "~").localeCompare(b.at ?? "~") || order[a.kind] - order[b.kind] ||
      a.title.localeCompare(b.title));
    return { events, appliedByDay, today: u.today, timezone: tz };
  });
}

// ---------------------------------------------------------------- iCalendar export

const icsText = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const icsStamp = (iso: string) => iso.replace(/[-:]/g, "").replace(/\.\d+/, "").slice(0, 15) + "Z";

/** Folds a content line at 75 octets (RFC 5545 §3.1). */
function fold(line: string) {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  let len = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (len + n > (out.length ? 74 : 75)) { out.push(cur); cur = ""; len = 0; }
    cur += ch;
    len += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}

/**
 * Upcoming interviews / assessments (timed, 1 hour, with a 30-minute alarm) and
 * follow-ups (all-day) for the next year, as an .ics file for Google / Apple Calendar.
 */
export async function buildIcs(userId: string, baseUrl: string) {
  const data = await withUser(userId, async (tx) => {
    const [u] = (
      await tx.execute<{ tz: string; today: string }>(sql`
        select timezone as tz, to_char((now() at time zone timezone)::date, 'YYYY-MM-DD') as today
        from users where id = app_user_id()`)
    ).rows;
    const rounds = (
      await tx.execute<{ id: string; round_type: string; round_title: string | null; app_id: string; company: string; title: string; at: string; updated: string }>(sql`
        select r.id, r.round_type, r.title as round_title, r.application_id as app_id, a.company, a.title,
               to_char(r.scheduled_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as at,
               to_char(r.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as updated
        from interview_rounds r join applications a on a.id = r.application_id
        where r.outcome = 'scheduled' and r.scheduled_at >= now() - interval '1 day'
          and r.scheduled_at <= now() + interval '365 days' and a.status not in (${list(CLOSED)})
        order by r.scheduled_at`)
    ).rows;
    const followUps = (
      await tx.execute<{ id: string; company: string; title: string; d: string; next: string }>(sql`
        select a.id, a.company, a.title, to_char(a.next_follow_up, 'YYYYMMDD') as d,
               to_char(a.next_follow_up + 1, 'YYYYMMDD') as next
        from applications a
        where a.next_follow_up >= ${u.today}::date and a.next_follow_up <= ${u.today}::date + 365
          and a.status not in (${list(CLOSED)})
        order by a.next_follow_up`)
    ).rows;
    return { ...u, rounds, followUps };
  });

  const now = icsStamp(new Date().toISOString());
  const link = (id: string) => `${baseUrl}/applications?open=${id}`;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//JobTracker//Job search calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:JobTracker",
    `X-WR-TIMEZONE:${data.tz}`,
  ];
  for (const r of data.rounds) {
    const meta = roundMeta(r.round_type);
    const start = new Date(r.at);
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    lines.push(
      "BEGIN:VEVENT",
      `UID:round-${r.id}@jobtracker`,
      `DTSTAMP:${now}`,
      `LAST-MODIFIED:${icsStamp(r.updated)}`,
      `DTSTART:${icsStamp(start.toISOString())}`,
      `DTEND:${icsStamp(end.toISOString())}`,
      `SUMMARY:${icsText(`${r.round_title?.trim() || meta.label} · ${r.company}`)}`,
      `DESCRIPTION:${icsText(`${r.title}\nOpen in JobTracker: ${link(r.app_id)}`)}`,
      `URL:${link(r.app_id)}`,
      `CATEGORIES:${meta.category === "assessment" ? "Assessment" : "Interview"}`,
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      "TRIGGER:-PT30M",
      `DESCRIPTION:${icsText(`${meta.label} with ${r.company}`)}`,
      "END:VALARM",
      "END:VEVENT",
    );
  }
  for (const f of data.followUps) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:followup-${f.id}-${f.d}@jobtracker`,
      `DTSTAMP:${now}`,
      `DTSTART;VALUE=DATE:${f.d}`,
      `DTEND;VALUE=DATE:${f.next}`,
      `SUMMARY:${icsText(`Follow up · ${f.company}`)}`,
      `DESCRIPTION:${icsText(`${f.title}\nOpen in JobTracker: ${link(f.id)}`)}`,
      `URL:${link(f.id)}`,
      "CATEGORIES:Follow-up",
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return { ics: lines.map(fold).join("\r\n") + "\r\n", today: data.today, count: data.rounds.length + data.followUps.length };
}
