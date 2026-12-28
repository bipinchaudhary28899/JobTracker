import "server-only";
import { asc, desc, eq, sql } from "drizzle-orm";
import { withUser, type Tx } from "@/db";
import { applications, portals, resumeVersions, users } from "@/db/schema";
import { ACTIVE, INTERVIEWED, RESPONDED, SUBMITTED } from "@/lib/constants";
import { STAGE_EVENTS } from "@/lib/stage-events";
import { analyseConversion } from "@/lib/conversion";
import { analyseExperiments } from "@/lib/experiments";
import { groupOptions, readExperiments } from "@/lib/experiments-server";
import { type AskedQuestion, syncQuestions } from "@/lib/interview-questions";
import { analysePlatforms, type Outreach } from "@/lib/platforms";
import { analyseRejections, type RejectionApp } from "@/lib/rejections";
import { analyseShortlisting, type ShortlistMe } from "@/lib/shortlist";
import { CORE_ROUNDS, getTrack } from "@/lib/tracks";
import { COUNTED_SITES } from "@/lib/visibility";
import { listCounts } from "@/lib/visibility-server";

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
          from ${STAGE_EVENTS} group by application_id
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
      weekly: await weeklyReport(tx, today),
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
    const groups = new Map((await tx.execute<{ id: string; arm: string }>(sql`
      select application_id as id, arm_id as arm from experiment_applications`)).rows.map((x) => [x.id, x.arm]));
    const rows = await tx
      .select({ app: applications, portalName: portals.name, resumeName: resumeVersions.name })
      .from(applications)
      .leftJoin(portals, eq(portals.id, applications.portalId))
      .leftJoin(resumeVersions, eq(resumeVersions.id, applications.resumeVersionId))
      .orderBy(desc(applications.dateApplied), desc(applications.createdAt));
    return rows.map((r) => ({ ...r.app, portalName: r.portalName, resumeName: r.resumeName, experimentGroupId: groups.get(r.app.id) ?? null }));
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
    return { portals: ps, resumes: rs, groups: await groupOptions(tx) };
  });
}

export async function listPortals(userId: string) {
  return withUser(userId, async (tx) => {
    const rows = await tx.execute<{
      id: string; name: string; url: string | null; category: string; first_explored: string | null;
      last_visited: string | null; visits: number; jobs_discovered: number; is_favorite: boolean;
      is_preset: boolean; notes: string | null; applications: number; callbacks: number;
      interviews: number; offers: number; login_email: string | null; login_username: string | null;
      sign_in_method: string | null; has_password: boolean; login_origin: string | null;
    }>(sql`
      with ever as (
        select application_id,
               bool_or(to_status in ('recruiter_contacted','online_assessment','interview_scheduled','interview_completed','offer')) as callback,
               bool_or(to_status in (${inList(INTERVIEWED)})) as interviewed,
               bool_or(to_status = 'offer') as offered
        from ${STAGE_EVENTS} group by application_id)
      -- Visits and "found" also count what happened through the portal, not only clicks on Open
      -- here: each day something was applied or logged on it is a visit, and every opening the
      -- watchlist checker found on its job board is a job found.
      , used as (
        select portal_id, count(distinct (occurred_at at time zone u.timezone)::date)::int as days,
               min((occurred_at at time zone u.timezone)::date) as first_day,
               max((occurred_at at time zone u.timezone)::date) as last_day
        from activities, users u where u.id = app_user_id() and portal_id is not null group by portal_id)
      , found as (select portal_id, count(*)::int as n from openings group by portal_id)
      select p.id, p.name, p.url, p.category,
             to_char(least(p.first_explored, u.first_day), 'YYYY-MM-DD') as first_explored,
             to_char(greatest(p.last_visited, u.last_day), 'YYYY-MM-DD') as last_visited,
             greatest(p.visits, coalesce(u.days, 0)) as visits,
             (p.jobs_discovered + coalesce(f.n, 0)) as jobs_discovered,
             p.is_favorite, p.is_preset, p.notes,
             p.login_email, p.login_username, p.sign_in_method, (p.password_ciphertext is not null) as has_password, p.login_origin,
             count(a.id) filter (where a.status in (${inList(SUBMITTED)}))::int as applications,
             count(a.id) filter (where e.callback)::int as callbacks,
             count(a.id) filter (where e.interviewed)::int as interviews,
             count(a.id) filter (where e.offered)::int as offers
      from portals p
      left join used u on u.portal_id = p.id
      left join found f on f.portal_id = p.id
      left join applications a on a.portal_id = p.id
      left join ever e on e.application_id = a.id
      group by p.id, u.days, u.first_day, u.last_day, f.n
      order by p.is_favorite desc, count(a.id) desc, greatest(p.visits, coalesce(u.days, 0)) desc, p.name`);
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
      select a.id, a.type, a.title, a.quantity, a.duration_minutes,
             -- ISO 8601 in UTC: the Android app's JS engine can't parse Postgres's "2026-12-05 22:56:52.342657+05:30".
             to_char(a.occurred_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as occurred_at, a.is_auto,
             to_char((a.occurred_at at time zone ${p.timezone})::date, 'YYYY-MM-DD') as day,
             p.name as portal_name, ap.company
      from activities a
      left join portals p on p.id = a.portal_id
      left join applications ap on ap.id = a.application_id
      order by a.occurred_at desc limit ${limit}`);
    return { items: rows.rows, today: p.today, timezone: p.timezone };
  });
}

export type Range = "30d" | "90d" | "6m" | "1y" | "all";
export type Granularity = "day" | "week" | "month";

const EVER_CTE = sql`
  ever as (
    select application_id,
      bool_or(to_status in ('saved','interested')) as saved,
      bool_or(to_status in (${inList(SUBMITTED)})) as applied,
      bool_or(to_status in ('recruiter_contacted','online_assessment','interview_scheduled','interview_completed','offer')) as callback,
      min(changed_at) filter (where to_status in ('recruiter_contacted','online_assessment','interview_scheduled','interview_completed','offer')) as called_back_at,
      bool_or(to_status in (${inList(RESPONDED)})) as responded,
      bool_or(to_status = 'online_assessment') as oa_status,
      bool_or(to_status in (${inList(INTERVIEWED)})) as interviewed,
      bool_or(to_status = 'offer') as offered
    from ${STAGE_EVENTS} group by application_id
  ), rounds as (
    select application_id,
      bool_or(round_type in ('online_assessment','take_home')) as had_oa,
      bool_or(round_type in (${inList(CORE_ROUNDS)})) as had_tech
    from interview_rounds where outcome <> 'cancelled' group by application_id
  )`;

async function weeklyReport(tx: Tx, today: string) {
  const dow = (new Date(today + "T00:00:00Z").getUTCDay() + 6) % 7;
  const start = addDays(today, -dow);
  const prevStart = addDays(start, -7);
  const q = async (from: string, to: string) =>
    (
      await tx.execute<Record<string, number>>(sql`
        with u as (select timezone tz from users where id = app_user_id()),
        a as (select act.*, (act.occurred_at at time zone u.tz)::date as d from activities act, u)
        select
          (select count(*) from applications where date_applied between ${from}::date and ${to}::date and status in (${inList(SUBMITTED)}))::int as applications,
          coalesce(sum(quantity) filter (where type = 'searched_jobs' and d between ${from}::date and ${to}::date), 0)::int as jobs_found,
          count(distinct portal_id) filter (where type = 'explored_portal' and d between ${from}::date and ${to}::date)::int as portals,
          count(*) filter (where type in ('followed_up','recruiter_outreach') and d between ${from}::date and ${to}::date)::int as recruiter,
          count(*) filter (where type = 'assessment' and d between ${from}::date and ${to}::date)::int as assessments,
          count(*) filter (where type = 'interview' and d between ${from}::date and ${to}::date)::int as interviews,
          count(*) filter (where type = 'interview_prep' and d between ${from}::date and ${to}::date)::int as prep,
          count(*) filter (where type in ('resume_update','profile_update') and d between ${from}::date and ${to}::date)::int as profile
        from a`)
    ).rows[0];
  return { start, current: await q(start, today), previous: await q(prevStart, addDays(start, -1)) };
}

export async function getWeeklyReport(userId: string) {
  return withUser(userId, async (tx) => {
    const p = await profile(tx, userId);
    return { ...(await weeklyReport(tx, p.today)), goals: {
      applications: p.weeklyApplicationGoal, portals: p.weeklyPortalGoal, recruiter: p.weeklyRecruiterGoal,
      assessments: p.weeklyAssessmentGoal, prep: p.weeklyPrepGoal, activity: p.weeklyActivityGoal,
    } };
  });
}

export async function getAnalytics(userId: string, range: Range = "6m", by: Granularity = "week") {
  return withUser(userId, async (tx) => {
    const p = await profile(tx, userId);
    const submitted = inList(SUBMITTED);
    const days = { "30d": 30, "90d": 90, "6m": 182, "1y": 365, all: 0 }[range];
    const firstDay = (
      await tx.execute<{ d: string }>(sql`select to_char(coalesce(min(date_applied), ${p.today}::date), 'YYYY-MM-DD') d from applications`)
    ).rows[0].d;
    const from = days ? addDays(p.today, -(days - 1)) : firstDay;
    const step = sql.raw(`'1 ${by}'`);
    const unit = sql.raw(`'${by}'`);

    const trend = (
      await tx.execute<{ bucket: string; applications: number; responses: number; interviews: number }>(sql`
        with ${EVER_CTE},
        b as (
          select generate_series(date_trunc(${unit}, ${from}::date), date_trunc(${unit}, ${p.today}::date), interval ${step})::date as bucket)
        select to_char(b.bucket, 'YYYY-MM-DD') as bucket,
               count(a.id) filter (where a.status in (${submitted}))::int as applications,
               count(a.id) filter (where e.responded)::int as responses,
               count(a.id) filter (where e.interviewed)::int as interviews
        from b left join applications a
          on date_trunc(${unit}, a.date_applied)::date = b.bucket and a.date_applied >= ${from}::date
        left join ever e on e.application_id = a.id
        group by b.bucket order by b.bucket`)
    ).rows;

    // All remaining metrics use applications submitted inside the range.
    const inRange = sql`a.status in (${submitted}) and a.date_applied >= ${from}::date`;

    const funnel = (
      await tx.execute<Record<string, number>>(sql`
        with ${EVER_CTE}
        select count(*) filter (where (e.saved or e.applied) and (a.date_applied is null or a.date_applied >= ${from}::date))::int as tracked,
               count(*) filter (where ${inRange})::int as applied,
               count(*) filter (where ${inRange} and e.callback)::int as contacted,
               count(*) filter (where ${inRange} and (e.oa_status or coalesce(r.had_oa, false)))::int as assessment,
               count(*) filter (where ${inRange} and e.interviewed)::int as interview,
               count(*) filter (where ${inRange} and (coalesce(r.had_tech, false) or e.interviewed))::int as technical,
               count(*) filter (where ${inRange} and e.offered)::int as offer,
               count(*) filter (where ${inRange} and e.responded and a.status <> 'withdrawn')::int as responded,
               count(*) filter (where ${inRange} and a.status <> 'withdrawn')::int as response_base
        from applications a left join ever e on e.application_id = a.id left join rounds r on r.application_id = a.id`)
    ).rows[0];

    const statuses = (
      await tx.execute<{ status: string; n: number }>(sql`
        select status, count(*)::int n from applications a
        where a.date_applied is null or a.date_applied >= ${from}::date group by status`)
    ).rows;

    // Per-application rows for role-family, salary-band and stack breakdowns.
    const apps = (
      await tx.execute<{
        company: string; title: string; role_category: string | null; salary_max_lpa: number | null;
        salary_min_lpa: number | null; tech_stack: string[]; callback: boolean; interviewed: boolean;
        responded: boolean; offered: boolean; portal: string | null;
      }>(sql`
        with ${EVER_CTE}
        select a.company, a.title, a.role_category, a.salary_max_lpa::float, a.salary_min_lpa::float, a.tech_stack,
               coalesce(e.callback,false) callback, coalesce(e.interviewed,false) interviewed,
               coalesce(e.responded,false) responded, coalesce(e.offered,false) offered, p.name as portal
        from applications a left join ever e on e.application_id = a.id left join portals p on p.id = a.portal_id
        where ${inRange}`)
    ).rows;

    const roundStats = (
      await tx.execute<{ round_type: string; total: number; passed: number; failed: number; pending: number; avg_difficulty: number | null }>(sql`
        select r.round_type, count(*)::int total,
               count(*) filter (where r.outcome = 'passed')::int passed,
               count(*) filter (where r.outcome = 'failed')::int failed,
               count(*) filter (where r.outcome in ('scheduled','completed'))::int pending,
               round(avg(r.difficulty)::numeric, 1)::float avg_difficulty
        from interview_rounds r join applications a on a.id = r.application_id
        where r.outcome <> 'cancelled' and (a.date_applied is null or a.date_applied >= ${from}::date)
        group by r.round_type`)
    ).rows;

    const topics = (
      await tx.execute<{ topic: string; n: number }>(sql`
        select t.topic, count(*)::int n from interview_rounds r cross join lateral unnest(r.topics) t(topic)
        join applications a on a.id = r.application_id
        where a.date_applied is null or a.date_applied >= ${from}::date
        group by t.topic order by n desc limit 12`)
    ).rows;

    return { range, by, from, today: p.today, track: p.track, trend, funnel, statuses, apps, roundStats, topics, week: await weeklyReport(tx, p.today) };
  });
}

/**
 * What brings callbacks, how the student's experiments are going, why applications aren't being shortlisted, what the
 * rejections have in common, and how LinkedIn, Naukri and the other platforms are affecting it.
 * Uses every application, not a date range: callbacks are rare.
 */
export async function getShortlistReport(userId: string) {
  return withUser(userId, async (tx) => {
    const p = await profile(tx, userId);
    const apps = (
      await tx.execute<RejectionApp>(sql`
        with ${EVER_CTE}
        select a.company, a.title, a.role_category as "roleCategory", a.location, a.work_mode as "workMode",
               to_char(a.date_applied, 'YYYY-MM-DD') as "dateApplied",
               coalesce(a.notes ~* '(apply|applied|application) date (is )?(unknown|not known)', false) as "dateEstimated",
               coalesce(e.callback, false) as callback, a.status = 'rejected' as rejected, a.status = 'withdrawn' as withdrawn,
               case when e.offered then 'offer' when e.interviewed then 'interview' when not coalesce(e.callback, false) then null
                    when e.oa_status or coalesce(r.had_oa, false) then 'assessment' else 'contacted' end as reached,
               to_char((e.called_back_at at time zone ${p.timezone})::date, 'YYYY-MM-DD') as "calledBackOn",
               pt.name as portal, a.job_url as "jobUrl",
               (select to_char((o.posted_at at time zone ${p.timezone})::date, 'YYYY-MM-DD') from openings o
                where o.posted_at is not null and (o.application_id = a.id or o.url = a.job_url)
                order by o.application_id = a.id desc nulls last limit 1) as "boardPosted",
               substring(a.notes from '(?i)posted:? (?:on )?(?:the )?(?:same day|[0-9]{4}-[0-9]{2}-[0-9]{2}|[0-9]{1,2} [a-z]{3})') as "postedNote",
               a.experience_min::float as "experienceMin", a.experience_max::float as "experienceMax",
               a.salary_max_lpa::float as "salaryMaxLpa", a.tech_stack as "techStack", v.name as resume, a.job_level as "jobLevel",
               (select x.arm_id from experiment_applications x where x.application_id = a.id) as "armId",
               (select ir.round_type from interview_rounds ir
                where ir.application_id = a.id and ir.outcome <> 'cancelled'
                order by ir.scheduled_at desc nulls last, ir.created_at desc limit 1) as "lastRound",
               exists(select 1 from referrals f where f.application_id = a.id and (f.status = 'referred' or f.referral_link is not null)) as referred,
               exists(select 1 from activities t where t.application_id = a.id and t.type = 'followed_up'
                      and t.occurred_at < coalesce(e.called_back_at, now())) as "followedUp"
        from applications a
        left join ever e on e.application_id = a.id
        left join rounds r on r.application_id = a.id
        left join portals pt on pt.id = a.portal_id
        left join resume_versions v on v.id = a.resume_version_id
        where a.status in (${inList(SUBMITTED)}) and a.date_applied is not null
          -- Withdrawn before any reply says nothing about shortlisting; withdrawn after one still counts as a callback.
          and (a.status <> 'withdrawn' or coalesce(e.callback, false))`)
    ).rows;
    const [me] = (
      await tx.execute<{ years: number | null; ctc: number | null; skills: string[]; location: string | null }>(sql`
        select experience_years::float as years, expected_ctc_lpa::float as ctc, skills, location from candidate_profiles where user_id = app_user_id()`)
    ).rows;
    const [latest] = (
      await tx.execute<{ tex: string | null; stored: number; distinct_texts: number }>(sql`
        select (array_agg(tex_source order by updated_at desc))[1] as tex, count(*)::int as stored, count(distinct md5(tex_source))::int as distinct_texts
        from resume_files where tex_source is not null and tex_source <> ''`)
    ).rows;
    const [people] = (
      await tx.execute<Pick<Outreach, "asked" | "saidYes" | "saidNo" | "toAsk">>(sql`
        select count(*) filter (where asked)::int as asked, count(*) filter (where yes)::int as "saidYes",
               count(*) filter (where no and not yes)::int as "saidNo", count(*) filter (where to_ask and not asked)::int as "toAsk"
        from (
          select c.referral_status = 'to_ask' as to_ask,
                 c.referral_status = 'referred' or coalesce(f.yes, false) as yes,
                 c.referral_status = 'declined' or coalesce(f.no, false) as no,
                 c.referral_status in ('asked','referred','declined') or c.asked_on is not null or f.contact_id is not null as asked
          from contacts c left join (
            select contact_id, bool_or(status = 'referred' or referral_link is not null) as yes, bool_or(status = 'declined') as no,
                   bool_or(channel = 'linkedin') as on_linkedin
            from referrals group by contact_id) f on f.contact_id = c.id
          -- Someone asked only by email or WhatsApp says nothing about LinkedIn.
          where f.on_linkedin is not false) x`)
    ).rows;
    const habits = (
      await tx.execute<Outreach["habits"][number]>(sql`
        select t.title, t.unit, to_char(l.day, 'YYYY-MM-DD') as day, l.done_count as done
        from daily_tasks t join daily_task_logs l on l.task_id = t.id
        where l.done_count > 0 and l.day between ${p.today}::date - 400 and ${p.today}::date and t.title ~* ${COUNTED_SITES.join("|")}
        order by t.position, l.day`)
    ).rows;
    const watched = (await tx.execute<{ name: string }>(sql`select name from portals where is_product`)).rows.map((x) => x.name);
    const candidate: ShortlistMe = {
      track: p.track, trackSkills: getTrack(p.track).skills, location: me?.location ?? null,
      experienceYears: me?.years ?? null, expectedCtcLpa: me?.ctc ?? null, skills: me?.skills ?? [],
      resumeText: latest.tex, resumesStored: latest.stored, resumesDistinct: latest.distinct_texts,
    };
    return {
      shortlist: analyseShortlisting(apps, candidate, p.today),
      rejections: analyseRejections(apps, candidate, p.today),
      conversion: analyseConversion(apps, p.track, p.today),
      experiments: analyseExperiments(await readExperiments(tx), apps, p.today),
      platforms: analysePlatforms(apps, { ...people, habits, readings: await listCounts(tx), watched }, p.today),
    };
  });
}

export async function getApplicationDetail(userId: string, applicationId: string) {
  return withUser(userId, async (tx) => {
    const p = await profile(tx, userId);
    const rounds = (
      await tx.execute<{
        id: string; round_type: string; title: string | null; scheduled_at: string | null; outcome: string;
        difficulty: number | null; topics: string[]; questions: string | null; performance_notes: string | null;
        feedback: string | null; next_steps: string | null; interviewer_name: string | null; interviewer_role: string | null;
        interviewer_linkedin: string | null; interviewer_notes: string | null; question_log: AskedQuestion[];
      }>(sql`
        select id, round_type, title, scheduled_at, outcome, difficulty, topics, questions,
               performance_notes, feedback, next_steps,
               interviewer_name, interviewer_role, interviewer_linkedin, interviewer_notes, question_log
        from interview_rounds where application_id = ${applicationId}
        order by coalesce(scheduled_at, created_at)`)
    ).rows;
    const events = (
      await tx.execute<{ from_status: string | null; to_status: string; changed_at: string }>(sql`
        select from_status, to_status, changed_at from status_events
        where application_id = ${applicationId} order by changed_at`)
    ).rows;
    const acts = (
      await tx.execute<{ id: string; type: string; title: string; occurred_at: string }>(sql`
        select id, type, title, occurred_at from activities
        where application_id = ${applicationId} order by occurred_at`)
    ).rows;
    return {
      rounds: rounds.map((r) => ({ ...r, question_log: syncQuestions(r.questions, r.question_log) })), events, activities: acts, timezone: p.timezone, today: p.today,
    };
  });
}
