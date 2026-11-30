import "server-only";
import { asc, desc, eq, sql } from "drizzle-orm";
import { withUser, type Tx } from "@/db";
import { applications, portals, resumeVersions, users } from "@/db/schema";
import { ACTIVE, INTERVIEWED, RESPONDED, SUBMITTED } from "@/lib/constants";

// Data access layer. Every function takes the signed-in user id and runs
// inside withUser(), so Postgres row-level security scopes all reads.

const inList = (keys: readonly string[]) =>
  sql.join(keys.map((k) => sql`${k}`), sql`, `);

/** How much one activity entry adds to the heatmap. */
export const contributionExpr = sql`case when a.type in ('applied','saved_job') then a.quantity else 1 end`;

async function profile(tx: Tx, userId: string) {
  const [u] = await tx.select().from(users).where(eq(users.id, userId));
  if (!u) throw new Error("User not found");
  const [{ today }] = (
    await tx.execute<{ today: string }>(
      sql`select to_char((now() at time zone ${u.timezone})::date, 'YYYY-MM-DD') as today`,
    )
  ).rows;
  return { ...u, today };
}

export async function getProfile(userId: string) {
  return withUser(userId, (tx) => profile(tx, userId));
}

export type DayStat = { date: string; count: number; byType: Record<string, number> };

async function contributionDays(tx: Tx, tz: string, counted: string[], from: string, to: string) {
  if (!counted.length) return [] as DayStat[];
  const rows = (
    await tx.execute<{ day: string; type: string; c: number }>(sql`
      select to_char((a.occurred_at at time zone ${tz})::date, 'YYYY-MM-DD') as day,
             a.type, sum(${contributionExpr})::int as c
      from activities a
      where (a.occurred_at at time zone ${tz})::date between ${from}::date and ${to}::date
        and a.type in (${inList(counted)})
      group by 1, 2`)
  ).rows;
  const map = new Map<string, DayStat>();
  for (const r of rows) {
    const d = map.get(r.day) ?? { date: r.day, count: 0, byType: {} };
    d.count += r.c;
    d.byType[r.type] = r.c;
    map.set(r.day, d);
  }
  return [...map.values()];
}

function addDays(iso: string, n: number) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function computeStreaks(activeDates: string[], today: string) {
  const set = new Set(activeDates);
  const sorted = [...set].sort();
  let longest = 0;
  let run = 0;
  let prev: string | null = null;
  for (const d of sorted) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = d;
  }
  // The streak stays alive until the end of today even if today is still empty.
  let cursor = set.has(today) ? today : addDays(today, -1);
  let current = 0;
  while (set.has(cursor)) {
    current++;
    cursor = addDays(cursor, -1);
  }
  return { current, longest, activeToday: set.has(today), totalActiveDays: set.size };
}

export async function getDashboard(userId: string, year: number) {
  return withUser(userId, async (tx) => {
    const p = await profile(tx, userId);
    const tz = p.timezone;
    const counted = p.countedActivityTypes;
    const today = p.today;
    const monthStart = today.slice(0, 8) + "01";
    const prevMonthStart = (() => {
      const d = new Date(monthStart + "T00:00:00Z");
      d.setUTCMonth(d.getUTCMonth() - 1);
      return d.toISOString().slice(0, 10);
    })();
    // ISO week starting Monday
    const dow = (new Date(today + "T00:00:00Z").getUTCDay() + 6) % 7;
    const weekStart = addDays(today, -dow);

    const yearDays = await contributionDays(tx, tz, counted, `${year}-01-01`, `${year}-12-31`);
    // Streaks look at all history, not just the selected year.
    const allActive = (
      await tx.execute<{ day: string }>(sql`
        select distinct to_char((a.occurred_at at time zone ${tz})::date, 'YYYY-MM-DD') as day
        from activities a where a.type in (${inList(counted.length ? counted : ["__none__"])})`)
    ).rows.map((r) => r.day);
    const streaks = computeStreaks(allActive, today);

    const [m] = (
      await tx.execute<Record<string, number>>(sql`
        with ever as (
          select application_id,
                 bool_or(to_status in (${inList(RESPONDED)})) as responded,
                 bool_or(to_status in (${inList(INTERVIEWED)})) as interviewed,
                 bool_or(to_status in ('recruiter_contacted','online_assessment','interview_scheduled','interview_completed','offer')) as callback,
                 min(changed_at) filter (where to_status in (${inList(INTERVIEWED)})) as first_interview_at,
                 min(changed_at) filter (where to_status in ('recruiter_contacted','online_assessment','interview_scheduled','interview_completed','offer')) as first_callback_at
          from status_events group by application_id
        ), apps as (
          select a.*, coalesce(e.responded,false) responded, coalesce(e.interviewed,false) interviewed,
                 coalesce(e.callback,false) callback, e.first_interview_at, e.first_callback_at
          from applications a left join ever e on e.application_id = a.id
          where a.status in (${inList(SUBMITTED)})
        )
        select
          count(*)::int as total,
          count(*) filter (where date_applied >= ${monthStart}::date)::int as this_month,
          count(*) filter (where date_applied >= ${prevMonthStart}::date and date_applied < ${monthStart}::date)::int as last_month,
          count(*) filter (where interviewed)::int as interviews,
          count(*) filter (where first_interview_at at time zone ${tz} >= ${monthStart}::date)::int as interviews_this_month,
          count(*) filter (where first_interview_at at time zone ${tz} >= ${prevMonthStart}::date and first_interview_at at time zone ${tz} < ${monthStart}::date)::int as interviews_last_month,
          count(*) filter (where callback)::int as callbacks,
          count(*) filter (where first_callback_at at time zone ${tz} >= ${monthStart}::date)::int as callbacks_this_month,
          count(*) filter (where first_callback_at at time zone ${tz} >= ${prevMonthStart}::date and first_callback_at at time zone ${tz} < ${monthStart}::date)::int as callbacks_last_month,
          count(*) filter (where status = 'rejected')::int as rejections,
          count(*) filter (where status = 'rejected' and status_updated_at at time zone ${tz} >= ${monthStart}::date)::int as rejections_this_month,
          count(*) filter (where status = 'rejected' and status_updated_at at time zone ${tz} >= ${prevMonthStart}::date and status_updated_at at time zone ${tz} < ${monthStart}::date)::int as rejections_last_month,
          count(*) filter (where status in (${inList(ACTIVE)}))::int as active,
          count(*) filter (where responded)::int as responded,
          count(*) filter (where status <> 'withdrawn')::int as response_base,
          count(*) filter (where responded and date_applied < ${monthStart}::date and date_applied >= ${prevMonthStart}::date)::int as responded_last_month,
          count(*) filter (where status <> 'withdrawn' and date_applied < ${monthStart}::date and date_applied >= ${prevMonthStart}::date)::int as base_last_month,
          count(*) filter (where responded and date_applied >= ${monthStart}::date)::int as responded_this_month,
          count(*) filter (where status <> 'withdrawn' and date_applied >= ${monthStart}::date)::int as base_this_month
        from apps`)
    ).rows;

    const weekDays = await contributionDays(tx, tz, counted, weekStart, today);
    const monthDays = await contributionDays(tx, tz, counted, monthStart, today);
    const sum = (d: DayStat[]) => d.reduce((s, x) => s + x.count, 0);
    const [wk] = (
      await tx.execute<{ apps: number }>(sql`
        select count(*)::int as apps from applications
        where date_applied between ${weekStart}::date and ${today}::date and status in (${inList(SUBMITTED)})`)
    ).rows;

    const recent = await tx.execute<{
      id: string; type: string; title: string; quantity: number; occurred_at: string; is_auto: boolean;
    }>(sql`select a.id, a.type, a.title, a.quantity, a.occurred_at, a.is_auto from activities a
           order by a.occurred_at desc limit 8`);

    const followUps = await tx
      .select({
        id: applications.id, company: applications.company, title: applications.title,
        status: applications.status, nextFollowUp: applications.nextFollowUp,
      })
      .from(applications)
      .where(sql`${applications.nextFollowUp} is not null and ${applications.status} in (${inList(ACTIVE)})`)
      .orderBy(asc(applications.nextFollowUp))
      .limit(6);

    const pipeline = (
      await tx.execute<{ status: string; n: number }>(
        sql`select status, count(*)::int as n from applications group by status`,
      )
    ).rows;

    const firstYear = (
      await tx.execute<{ y: number }>(sql`
        select coalesce(extract(year from min(occurred_at at time zone ${tz}))::int, extract(year from now())::int) as y
        from activities`)
    ).rows[0].y;

    return {
      profile: p,
      today,
      year,
      years: Array.from({ length: Number(today.slice(0, 4)) - firstYear + 1 }, (_, i) => firstYear + i).reverse(),
      heatmap: yearDays,
      streaks,
      metrics: m,
      week: { contributions: sum(weekDays), applications: wk.apps, start: weekStart },
      month: { contributions: sum(monthDays) },
      recent: recent.rows,
      followUps,
      pipeline,
    };
  });
}

export async function getDayActivities(userId: string, day: string) {
  return withUser(userId, async (tx) => {
    const p = await profile(tx, userId);
    return (
      await tx.execute<{
        id: string; type: string; title: string; quantity: number; duration_minutes: number | null;
        occurred_at: string; is_auto: boolean; counted: boolean;
      }>(sql`
        select a.id, a.type, a.title, a.quantity, a.duration_minutes, a.occurred_at, a.is_auto,
               coalesce(a.type in (${inList(p.countedActivityTypes.length ? p.countedActivityTypes : ["__none__"])}), false) as counted
        from activities a
        where (a.occurred_at at time zone ${p.timezone})::date = ${day}::date
        order by a.occurred_at`)
    ).rows;
  });
}

export async function listApplications(userId: string) {
  return withUser(userId, async (tx) => {
    const rows = await tx
      .select({ app: applications, portalName: portals.name, resumeName: resumeVersions.name })
      .from(applications)
      .leftJoin(portals, eq(portals.id, applications.portalId))
      .leftJoin(resumeVersions, eq(resumeVersions.id, applications.resumeVersionId))
      .orderBy(desc(applications.dateApplied), desc(applications.createdAt));
    return rows.map((r) => ({ ...r.app, portalName: r.portalName, resumeName: r.resumeName }));
  });
}

export async function getFormOptions(userId: string) {
  return withUser(userId, async (tx) => {
    const ps = await tx
      .select({ id: portals.id, name: portals.name })
      .from(portals)
      .orderBy(desc(portals.isFavorite), asc(portals.name));
    const rs = await tx
      .select({ id: resumeVersions.id, name: resumeVersions.name })
      .from(resumeVersions)
      .orderBy(asc(resumeVersions.name));
    return { portals: ps, resumes: rs };
  });
}

export async function listPortals(userId: string) {
  return withUser(userId, async (tx) => {
    const rows = await tx.execute<{
      id: string; name: string; url: string | null; category: string; first_explored: string | null;
      last_visited: string | null; visits: number; jobs_discovered: number; is_favorite: boolean;
      is_preset: boolean; notes: string | null; applications: number; callbacks: number;
      interviews: number; offers: number;
    }>(sql`
      with ever as (
        select application_id,
               bool_or(to_status in ('recruiter_contacted','online_assessment','interview_scheduled','interview_completed','offer')) as callback,
               bool_or(to_status in (${inList(INTERVIEWED)})) as interviewed,
               bool_or(to_status = 'offer') as offered
        from status_events group by application_id)
      select p.id, p.name, p.url, p.category,
             to_char(p.first_explored, 'YYYY-MM-DD') as first_explored,
             to_char(p.last_visited, 'YYYY-MM-DD') as last_visited,
             p.visits, p.jobs_discovered, p.is_favorite, p.is_preset, p.notes,
             count(a.id) filter (where a.status in (${inList(SUBMITTED)}))::int as applications,
             count(a.id) filter (where e.callback)::int as callbacks,
             count(a.id) filter (where e.interviewed)::int as interviews,
             count(a.id) filter (where e.offered)::int as offers
      from portals p
      left join applications a on a.portal_id = p.id
      left join ever e on e.application_id = a.id
      group by p.id
      order by p.is_favorite desc, count(a.id) desc, p.visits desc, p.name`);
    return rows.rows;
  });
}

export async function listActivities(userId: string, limit = 200) {
  return withUser(userId, async (tx) => {
    const p = await profile(tx, userId);
    const rows = await tx.execute<{
      id: string; type: string; title: string; quantity: number; duration_minutes: number | null;
      occurred_at: string; is_auto: boolean; day: string; portal_name: string | null;
      company: string | null;
    }>(sql`
      select a.id, a.type, a.title, a.quantity, a.duration_minutes, a.occurred_at, a.is_auto,
             to_char((a.occurred_at at time zone ${p.timezone})::date, 'YYYY-MM-DD') as day,
             p.name as portal_name, ap.company
      from activities a
      left join portals p on p.id = a.portal_id
      left join applications ap on ap.id = a.application_id
      order by a.occurred_at desc limit ${limit}`);
    return { items: rows.rows, today: p.today, timezone: p.timezone };
  });
}

export async function getAnalytics(userId: string, weeks = 26) {
  return withUser(userId, async (tx) => {
    const p = await profile(tx, userId);
    const submitted = inList(SUBMITTED);
    const trend = (
      await tx.execute<{ week: string; applications: number; responses: number }>(sql`
        with w as (
          select generate_series(date_trunc('week', ${p.today}::date) - make_interval(weeks => ${weeks - 1}),
                                 date_trunc('week', ${p.today}::date), interval '1 week')::date as week)
        select to_char(w.week, 'YYYY-MM-DD') as week,
               count(a.id) filter (where a.status in (${submitted}))::int as applications,
               count(a.id) filter (where a.status in (${inList(RESPONDED)}))::int as responses
        from w left join applications a on date_trunc('week', a.date_applied)::date = w.week
        group by w.week order by w.week`)
    ).rows;

    const funnel = (
      await tx.execute<Record<string, number>>(sql`
        with ever as (
          select application_id,
            bool_or(to_status in ('saved','interested')) as saved,
            bool_or(to_status in (${submitted})) as applied,
            bool_or(to_status in ('recruiter_contacted','online_assessment','interview_scheduled','interview_completed','offer')) as contacted,
            bool_or(to_status = 'online_assessment') as assessment,
            bool_or(to_status in (${inList(INTERVIEWED)})) as interview,
            bool_or(to_status = 'offer') as offer,
            bool_or(to_status in (${inList(RESPONDED)})) as responded
          from status_events group by application_id)
        select count(*) filter (where saved or applied)::int as tracked,
               count(*) filter (where applied and responded and a.status <> 'withdrawn')::int as responded,
               count(*) filter (where applied and a.status <> 'withdrawn')::int as response_base,
               count(*) filter (where applied)::int as applied,
               count(*) filter (where contacted)::int as contacted,
               count(*) filter (where assessment)::int as assessment,
               count(*) filter (where interview)::int as interview,
               count(*) filter (where offer)::int as offer
        from ever join applications a on a.id = ever.application_id`)
    ).rows[0];

    const statuses = (
      await tx.execute<{ status: string; n: number }>(sql`select status, count(*)::int n from applications group by status`)
    ).rows;

    const roles = (
      await tx.execute<{ role: string; applications: number; callbacks: number; interviews: number }>(sql`
        with ever as (
          select application_id,
            bool_or(to_status in ('recruiter_contacted','online_assessment','interview_scheduled','interview_completed','offer')) as callback,
            bool_or(to_status in (${inList(INTERVIEWED)})) as interviewed
          from status_events group by application_id)
        select coalesce(a.role_category, 'Uncategorised') as role, count(*)::int applications,
               count(*) filter (where e.callback)::int callbacks, count(*) filter (where e.interviewed)::int interviews
        from applications a left join ever e on e.application_id = a.id
        where a.status in (${submitted}) group by 1 having count(*) >= 1 order by applications desc`)
    ).rows;

    const stacks = (
      await tx.execute<{ tech: string; applications: number; callbacks: number }>(sql`
        with ever as (
          select application_id,
            bool_or(to_status in ('recruiter_contacted','online_assessment','interview_scheduled','interview_completed','offer')) as callback
          from status_events group by application_id)
        select t.tech, count(*)::int applications, count(*) filter (where e.callback)::int callbacks
        from applications a cross join lateral unnest(a.tech_stack) as t(tech)
        left join ever e on e.application_id = a.id
        where a.status in (${submitted}) group by t.tech order by applications desc limit 12`)
    ).rows;

    return { trend, funnel, statuses, roles, stacks };
  });
}
