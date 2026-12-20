import "server-only";
import { sql } from "drizzle-orm";
import { withUser } from "@/db";
import { type AchievementFacts, type AchievementsView, buildAchievements } from "@/lib/achievements";
import { featureAccess } from "@/lib/billing";
import { INTERVIEWED, RESPONDED, SUBMITTED } from "@/lib/constants";
import type { FeatureAccess } from "@/lib/features";
import { ROUND_KEYS, ROUND_LIBRARY } from "@/lib/tracks";

const inList = (keys: readonly string[]) => sql.join(keys.map((k) => sql`${k}`), sql`, `);

/** Statuses that mean a recruiter shortlisted the application (same set as the dashboard's callbacks). */
const CALLBACK = ["recruiter_contacted", "online_assessment", "interview_scheduled", "interview_completed", "offer"];
const INTERVIEW_ROUNDS = ROUND_KEYS.filter((k) => ["core", "final"].includes(ROUND_LIBRARY[k].category));

/** Reads everything the badges need, scoped to one user by row-level security. */
export async function achievementFacts(userId: string): Promise<AchievementFacts> {
  return withUser(userId, async (tx) => {
    const [u] = (
      await tx.execute<{ tz: string; counted: string[]; today: string }>(sql`
        select timezone tz, counted_activity_types counted,
               to_char((now() at time zone timezone)::date, 'YYYY-MM-DD') today
        from users where id = app_user_id()`)
    ).rows;
    if (!u) throw new Error("User not found");
    const day = (col: ReturnType<typeof sql>) => sql`to_char((${col} at time zone ${u.tz})::date, 'YYYY-MM-DD')`;

    // One row per submitted application with the first day it reached each stage. A stage counts if a
    // status event says so, or (for assessments and interviews) if a round of that kind was logged.
    const apps = (
      await tx.execute<{
        applied: string; company: string; callback: string | null; viewed: string | null; assessment: string | null;
        interview: string | null; offer: string | null; responded: boolean; withdrawn: boolean;
      }>(sql`
        with ev as (
          select application_id,
            min(changed_at) filter (where to_status in (${inList(CALLBACK)})) cb,
            min(changed_at) filter (where to_status = 'resume_viewed') rv,
            min(changed_at) filter (where to_status = 'online_assessment') oa,
            min(changed_at) filter (where to_status in (${inList(INTERVIEWED)})) iv,
            min(changed_at) filter (where to_status = 'offer') off,
            bool_or(to_status in (${inList(RESPONDED)})) responded
          from status_events group by application_id
        ), rd as (
          select application_id,
            min(coalesce(scheduled_at, created_at)) any_round,
            min(coalesce(scheduled_at, created_at)) filter (where round_type in ('online_assessment', 'take_home')) oa,
            min(coalesce(scheduled_at, created_at)) filter (where round_type in (${inList(INTERVIEW_ROUNDS)})) iv
          from interview_rounds where outcome <> 'cancelled' group by application_id
        )
        select
          coalesce(to_char(a.date_applied, 'YYYY-MM-DD'), ${day(sql`a.created_at`)}) applied,
          lower(regexp_replace(trim(a.company), '\\s+', ' ', 'g')) company,
          ${day(sql`least(ev.cb, rd.any_round, case when a.status in (${inList(CALLBACK)}) then a.status_updated_at end)`)} callback,
          ${day(sql`ev.rv`)} viewed,
          ${day(sql`least(ev.oa, rd.oa)`)} assessment,
          ${day(sql`least(ev.iv, rd.iv, case when a.status in (${inList(INTERVIEWED)}) then a.status_updated_at end)`)} interview,
          ${day(sql`coalesce(ev.off, case when a.status = 'offer' then a.status_updated_at end)`)} offer,
          coalesce(ev.responded, false) or a.status in (${inList(RESPONDED)}) responded,
          a.status = 'withdrawn' withdrawn
        from applications a
        left join ev on ev.application_id = a.id
        left join rd on rd.application_id = a.id
        where a.status in (${inList(SUBMITTED)})`)
    ).rows;

    const cleared = (
      await tx.execute<{ d: string }>(sql`
        select ${day(sql`coalesce(scheduled_at, updated_at)`)} d from interview_rounds where outcome = 'passed'`)
    ).rows.map((x) => x.d);

    const acts = (
      await tx.execute<{ d: string; type: string }>(sql`
        select ${day(sql`occurred_at`)} d, type from activities
        where type in ('interview_prep', 'followed_up', 'recruiter_outreach')`)
    ).rows;

    const activeDays = u.counted.length
      ? (
          await tx.execute<{ d: string }>(sql`
            select distinct ${day(sql`occurred_at`)} d from activities where type in (${inList(u.counted)})`)
        ).rows.map((x) => x.d)
      : [];

    const portals = (
      await tx.execute<{ d: string }>(sql`
        select coalesce(to_char(first_explored, 'YYYY-MM-DD'), to_char(last_visited, 'YYYY-MM-DD'), ${day(sql`created_at`)}) d
        from portals where visits > 0 or first_explored is not null`)
    ).rows.map((x) => x.d);

    const firstByCompany = new Map<string, string>();
    for (const a of apps) {
      if (!a.company) continue;
      const seen = firstByCompany.get(a.company);
      if (!seen || a.applied < seen) firstByCompany.set(a.company, a.applied);
    }
    const dates = (k: "callback" | "viewed" | "assessment" | "interview" | "offer") =>
      apps.map((a) => a[k]).filter((d): d is string => !!d);

    return {
      today: u.today,
      applied: apps.map((a) => a.applied),
      companies: [...firstByCompany.values()],
      callbacks: dates("callback"),
      viewed: dates("viewed"),
      assessments: dates("assessment"),
      interviews: dates("interview"),
      offers: dates("offer"),
      roundsCleared: cleared,
      prep: acts.filter((a) => a.type === "interview_prep").map((a) => a.d),
      outreach: acts.filter((a) => a.type !== "interview_prep").map((a) => a.d),
      portals,
      activeDays,
      responded: apps.filter((a) => a.responded && !a.withdrawn).length,
      responseBase: apps.filter((a) => !a.withdrawn).length,
    };
  });
}

/**
 * Badges for the signed-in user. While Achievements is a locked Premium feature for them, nothing
 * of theirs is read: every badge comes back locked, with the access details for the upgrade prompt.
 */
export async function getAchievements(userId: string): Promise<{ access: FeatureAccess; view: AchievementsView }> {
  const access = await featureAccess(userId, "achievements");
  const view = buildAchievements(access.allowed ? await achievementFacts(userId) : null);
  return { access, view };
}
