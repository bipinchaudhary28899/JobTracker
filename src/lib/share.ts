import "server-only";
import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { db, withUser } from "@/db";
import { describeBadge, topBadges } from "@/lib/achievements";
import { getAchievements } from "@/lib/achievements-server";
import { computeStreaks, getProfile } from "@/lib/data";
import { INTERVIEWED, RESPONDED, SUBMITTED } from "@/lib/constants";
import { getProfileOverview } from "@/lib/profile";
import type { MomentChoices, MomentKind, ShareOptions, ShareSnapshot, ShareStatKey } from "@/lib/share-types";
import { SHARE_STATS } from "@/lib/share-types";
import { STAGE_EVENTS } from "@/lib/stage-events";

// Public "Share my journey" short links (/s/<8-char id>, migration 016). A row holds the compact
// snapshot of the highlights the student chose; the public page reads it through share_link_get(),
// which returns the snapshot only (never the owner) and nothing for links that were turned off.
// "Stop sharing" turns off every link at once; deleting the account deletes them.

const STAT_CODES: Record<ShareStatKey, string> = {
  applications: "a", companies: "c", interviews: "i", offers: "o", responseRate: "r", bestStreak: "s", activeDays: "d", roundsCleared: "k",
};
const CODE_STATS = Object.fromEntries(Object.entries(STAT_CODES).map(([k, c]) => [c, k])) as Record<string, ShareStatKey>;

/** What's stored for a link (short keys; badges by id). `l` is the older "landed" field. */
type Wire = {
  n: string | null; h: string | null; s: [string, number][]; b: string[];
  mo?: [MomentKind, string, string] | null; l?: [string, string] | null;
  f: string | null; d: number | null; o: string;
  r?: [string, string | null] | null;
};
const KINDS: MomentKind[] = ["interview", "assessment", "offer", "landed"];

const clean = (s: unknown, max: number) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, max) : "");

const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

export function parseShareOptions(body: Record<string, unknown>): ShareOptions {
  const keys = SHARE_STATS.map((s) => s.key);
  const stats = Array.isArray(body.stats) ? body.stats.filter((k): k is ShareStatKey => keys.includes(k as ShareStatKey)) : [];
  // Apps up to 1.5.2 send `landed: { role, company }` instead of a moment.
  const legacy = body.landed && typeof body.landed === "object" ? { kind: "landed", ...(body.landed as object) } : null;
  const mIn = (body.moment ?? legacy) as { kind?: unknown; applicationId?: unknown; role?: unknown; company?: unknown } | null;
  const kind = KINDS.includes(mIn?.kind as MomentKind) ? (mIn!.kind as MomentKind) : null;
  const applicationId = typeof mIn?.applicationId === "string" && /^[0-9a-f-]{36}$/i.test(mIn.applicationId) ? mIn.applicationId : null;
  const role = clean(mIn?.role, 80);
  const company = clean(mIn?.company, 80);
  const per = (body.period ?? {}) as { mode?: unknown; from?: unknown; to?: unknown };
  const mode = per.mode === "current" || per.mode === "custom" ? per.mode : "all";
  let from = isDay(per.from) ? per.from : null;
  let to = isDay(per.to) ? per.to : null;
  if (from && to && to < from) [from, to] = [to, from];
  return {
    name: body.name === "first" || body.name === "none" ? body.name : "full",
    headline: body.headline !== false,
    stats: [...new Set(stats)].slice(0, 8),
    badges: body.badges !== false,
    moment: kind && (kind === "landed" ? role || company : applicationId) ? { kind, applicationId, role, company } : null,
    period: mode === "all" ? { mode, from: null, to: null } : { mode, from, to },
  };
}

const GAP_DAYS = 45;
const dayDiff = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/**
 * The student's job searches, for the period picker: the first application ever, and the start of
 * the current search (the first application after the latest gap of 45+ days with none).
 */
export async function searchPeriods(userId: string) {
  const p = await getProfile(userId);
  const days = await withUser(userId, async (tx) =>
    (await tx.execute<{ d: string }>(sql`
      select distinct to_char(coalesce(date_applied, (created_at at time zone ${p.timezone})::date), 'YYYY-MM-DD') d
      from applications where status in (${inList(SUBMITTED)}) order by 1`)).rows.map((r) => r.d),
  );
  let current = days[0] ?? null;
  for (let i = 1; i < days.length; i++) if (dayDiff(days[i - 1], days[i]) >= GAP_DAYS) current = days[i];
  return { first: days[0] ?? null, current, today: p.today, gapDays: GAP_DAYS };
}

const inList = (keys: readonly string[]) => sql.join(keys.map((k) => sql`${k}`), sql`, `);

type MomentRow = { id: string; company: string; role: string; interview: string | null; assessment: string | null; offer: string | null };

/**
 * When each application reached an interview call, an online assessment and an offer (first time,
 * YYYY-MM-DD), from its status history, its interview rounds and its current status.
 */
async function momentRows(userId: string, tz: string, applicationId?: string) {
  return withUser(userId, async (tx) => (await tx.execute<MomentRow>(sql`
    with ev as (
      select application_id,
        min(changed_at) filter (where to_status in (${inList(INTERVIEWED)})) iv,
        min(changed_at) filter (where to_status = 'online_assessment') oa,
        min(changed_at) filter (where to_status = 'offer') off
      from status_events group by application_id
    ), r as (
      select application_id,
        min(coalesce(scheduled_at, created_at)) filter (where round_type = 'online_assessment') oa,
        min(coalesce(scheduled_at, created_at)) filter (where round_type <> 'online_assessment') iv
      from interview_rounds group by application_id
    ), m as (
      select a.id, a.company, a.title role, a.status_updated_at su,
        least(ev.iv, r.iv, case when a.status in (${inList(INTERVIEWED)}) then a.status_updated_at end) iv,
        least(ev.oa, r.oa, case when a.status = 'online_assessment' then a.status_updated_at end) oa,
        least(ev.off, case when a.status = 'offer' then a.status_updated_at end) off
      from applications a
      left join ev on ev.application_id = a.id
      left join r on r.application_id = a.id
      ${applicationId ? sql`where a.id = ${applicationId}` : sql``}
    )
    select id, company, role,
      to_char((iv at time zone ${tz})::date, 'YYYY-MM-DD') interview,
      to_char((oa at time zone ${tz})::date, 'YYYY-MM-DD') assessment,
      to_char((off at time zone ${tz})::date, 'YYYY-MM-DD') offer
    from m where iv is not null or oa is not null or off is not null
    order by greatest(iv, oa, off) desc nulls last
    limit 200`)).rows);
}

/** The student's applications that reached each moment, newest first, for the "Share a moment" picker. */
export async function shareMoments(userId: string): Promise<MomentChoices> {
  const p = await getProfile(userId);
  const rows = await momentRows(userId, p.timezone);
  const pick = (k: "interview" | "assessment" | "offer") =>
    rows.filter((x) => x[k]).sort((a, b) => (b[k]! < a[k]! ? -1 : 1)).slice(0, 40).map((x) => ({ id: x.id, company: x.company, role: x.role, on: x[k] }));
  return { interview: pick("interview"), assessment: pick("assessment"), offer: pick("offer") };
}

/** The moment for the card, checked against the student's own data (an application really reached it). */
async function resolveMoment(userId: string, tz: string, m: ShareOptions["moment"]): Promise<ShareSnapshot["moment"]> {
  if (!m) return null;
  if (m.kind === "landed") return m.role || m.company ? { kind: "landed", role: m.role, company: m.company } : null;
  const [row] = m.applicationId ? await momentRows(userId, tz, m.applicationId) : [];
  if (!row || !row[m.kind]) throw new MomentError();
  return { kind: m.kind, role: row.role, company: row.company };
}

/** The picked application hasn't reached that moment (or isn't theirs). */
export class MomentError extends Error {
  constructor() { super("That application hasn't reached this step in your tracker."); }
}

/** The numbers for applications sent in [from, to] (either end open). Same definitions as the profile. */
async function periodStats(userId: string, tz: string, counted: string[], from: string | null, to: string | null) {
  return withUser(userId, async (tx) => {
    const lo = from ?? "0001-01-01";
    const hi = to ?? "9999-12-31";
    const [m] = (await tx.execute<{
      apps: number; companies: number; interviews: number; offers: number; responded: number; base: number; first: string | null;
    }>(sql`
      with ev as (
        select application_id,
          bool_or(to_status in (${inList(RESPONDED)})) responded,
          bool_or(to_status in (${inList(INTERVIEWED)})) iv,
          bool_or(to_status = 'offer') off
        from ${STAGE_EVENTS} group by application_id
      ), a as (
        select ap.*, coalesce(ap.date_applied, (ap.created_at at time zone ${tz})::date) d
        from applications ap where ap.status in (${inList(SUBMITTED)})
      )
      select count(*)::int apps,
        count(distinct lower(trim(a.company)))::int companies,
        count(*) filter (where coalesce(ev.iv, false) or a.status in (${inList(INTERVIEWED)}))::int interviews,
        count(*) filter (where coalesce(ev.off, false) or a.status = 'offer')::int offers,
        count(*) filter (where (coalesce(ev.responded, false) or a.status in (${inList(RESPONDED)})) and a.status <> 'withdrawn')::int responded,
        count(*) filter (where a.status <> 'withdrawn')::int base,
        to_char(min(a.d), 'YYYY-MM-DD') first
      from a left join ev on ev.application_id = a.id
      where a.d between ${lo}::date and ${hi}::date`)).rows;
    const [r] = (await tx.execute<{ n: number }>(sql`
      select count(*)::int n from interview_rounds
      where outcome = 'passed' and (coalesce(scheduled_at, updated_at) at time zone ${tz})::date between ${lo}::date and ${hi}::date`)).rows;
    const active = counted.length
      ? (await tx.execute<{ d: string }>(sql`
          select distinct to_char((occurred_at at time zone ${tz})::date, 'YYYY-MM-DD') d from activities
          where type in (${inList(counted)}) and (occurred_at at time zone ${tz})::date between ${lo}::date and ${hi}::date`)).rows.map((x) => x.d)
      : [];
    return { ...m, roundsCleared: r.n, activeDays: active.length, bestStreak: computeStreaks(active, hi === "9999-12-31" ? "9999-12-31" : hi).longest };
  });
}

/** Works out the card from the student's real data right now, for the chosen period. */
export async function buildSnapshot(userId: string, opts: ShareOptions): Promise<ShareSnapshot> {
  const [p, ach, periods] = await Promise.all([getProfile(userId), getAchievements(userId), searchPeriods(userId)]);
  const { headline, currentTitle, currentCompany } = await profileHeadline(userId);
  const from = opts.period.mode === "current" ? (opts.period.from ?? periods.current) : opts.period.mode === "custom" ? opts.period.from : null;
  const to = opts.period.mode === "all" ? null : opts.period.to;
  const m = await periodStats(userId, p.timezone, p.countedActivityTypes, from, to);
  const values: Record<ShareStatKey, number> = {
    applications: m.apps, companies: m.companies, interviews: m.interviews, offers: m.offers,
    responseRate: m.base ? Math.round((m.responded / m.base) * 100) : 0,
    bestStreak: m.bestStreak, activeDays: m.activeDays, roundsCleared: m.roundsCleared,
  };
  const start = from ?? m.first;
  const end = to ?? p.today;
  const fullName = p.name.trim();
  return {
    v: 1,
    name: opts.name === "none" ? null : opts.name === "first" ? fullName.split(/\s+/)[0] : fullName,
    headline: opts.headline ? (headline || [currentTitle, currentCompany].filter(Boolean).join(" at ") || null) : null,
    stats: opts.stats.map((key) => ({ key, value: values[key] })),
    badges: opts.badges && !ach.view.locked
      ? topBadges(ach.view, 4).map((b) => ({ id: b.id, tier: b.tier, label: b.label, title: b.title, icon: b.icon, shape: b.shape }))
      : [],
    moment: await resolveMoment(userId, p.timezone, opts.moment),
    since: start ? start.slice(0, 7) : null,
    days: start ? Math.max(1, dayDiff(start, end) + 1) : null,
    on: p.today,
    range: from ? { from, to } : null,
  };
}

async function profileHeadline(userId: string) {
  const o = await getProfileOverview(userId);
  return { headline: o.profile.headline, currentTitle: o.profile.currentTitle, currentCompany: o.profile.currentCompany };
}

const ID_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
const newId = () => [...randomBytes(8)].map((b) => ID_CHARS[b % ID_CHARS.length]).join("");

/** Saves the card and returns its short id. */
export async function saveShare(userId: string, snapshot: ShareSnapshot) {
  const wire: Wire = {
    n: snapshot.name, h: snapshot.headline,
    s: snapshot.stats.map((x) => [STAT_CODES[x.key], x.value]),
    b: snapshot.badges.map((b) => b.id),
    mo: snapshot.moment ? [snapshot.moment.kind, snapshot.moment.role, snapshot.moment.company] : null,
    f: snapshot.since, d: snapshot.days, o: snapshot.on,
    r: snapshot.range ? [snapshot.range.from, snapshot.range.to] : null,
  };
  for (let i = 0; i < 5; i++) {
    const id = newId();
    const res = await withUser(userId, (tx) =>
      tx.execute(sql`insert into share_links (id, snapshot) values (${id}, ${JSON.stringify(wire)}::jsonb) on conflict (id) do nothing returning id`),
    );
    if (res.rows.length) return id;
  }
  throw new Error("Couldn't make a unique link id");
}

/** The card behind a public link, or null if it's unknown or the student stopped sharing. */
export async function readShare(id: string): Promise<ShareSnapshot | null> {
  if (!/^[A-Za-z0-9]{8}$/.test(id)) return null;
  try {
    const r = await db.execute<{ v: Wire | null }>(sql`select share_link_get(${id}) as v`);
    const w = r.rows[0]?.v;
    if (!w) return null;
    return {
      v: 1,
      name: w.n, headline: w.h,
      stats: w.s.flatMap(([c, value]) => (CODE_STATS[c] ? [{ key: CODE_STATS[c], value }] : [])),
      badges: w.b.flatMap((bid) => { const b = describeBadge(bid); return b ? [{ id: bid, ...b }] : []; }),
      moment: w.mo && KINDS.includes(w.mo[0])
        ? { kind: w.mo[0], role: w.mo[1], company: w.mo[2] }
        : w.l ? { kind: "landed", role: w.l[0], company: w.l[1] } : null,
      since: w.f, days: w.d, on: w.o,
      range: w.r ? { from: w.r[0], to: w.r[1] } : null,
    };
  } catch (err) {
    console.error("share read failed", err);
    return null;
  }
}

/** Turns off every link this student has shared so far. */
export async function revokeShares(userId: string) {
  await withUser(userId, (tx) => tx.execute(sql`update share_links set revoked_at = now() where revoked_at is null`));
}

export const shareUrl = (site: string, token: string) => `${site.replace(/\/+$/, "")}/s/${token}`;
