import "server-only";
import { eq, sql } from "drizzle-orm";
import { withUser, type Tx } from "@/db";
import { candidateProfiles, users } from "@/db/schema";
import { CandidateProfileSchema, EMPTY_PROFILE, type CandidateProfile, type ProfilePatch } from "@/lib/candidate-profile";
import { INTERVIEWED, RESPONDED, SUBMITTED } from "@/lib/constants";
import { computeStreaks } from "@/lib/data";
import { STAGE_EVENTS } from "@/lib/stage-events";

// Candidate profile reads and writes. Every query runs inside withUser(), so
// row-level security keeps each student to their own row.

const inList = (keys: readonly string[]) => sql.join(keys.map((k) => sql`${k}`), sql`, `);

/** The profile fields of a stored row (no user id or timestamp). */
export function profileFromRow(row: typeof candidateProfiles.$inferSelect): CandidateProfile {
  const fields = Object.fromEntries(Object.keys(EMPTY_PROFILE).map((k) => [k, row[k as keyof typeof row]]));
  // Stored rows already passed validation; parsing again normalises types.
  const parsed = CandidateProfileSchema.safeParse(fields);
  return parsed.success ? parsed.data : { ...EMPTY_PROFILE, ...fields, searchStatus: "active" } as CandidateProfile;
}

async function readProfile(tx: Tx): Promise<CandidateProfile> {
  const [row] = await tx.select().from(candidateProfiles);
  return row ? profileFromRow(row) : { ...EMPTY_PROFILE };
}

export async function getCandidateProfile(userId: string) {
  return withUser(userId, readProfile);
}

/** Everything the profile page shows: account, candidate profile and search stats. */
export async function getProfileOverview(userId: string) {
  return withUser(userId, async (tx) => {
    const [u] = await tx.select().from(users).where(eq(users.id, userId));
    if (!u) throw new Error("User not found");
    const profile = await readProfile(tx);
    const tz = u.timezone;

    const [m] = (
      await tx.execute<{
        applications: number; companies: number; responded: number; interviews: number; offers: number;
        response_base: number; first_applied: string | null; updated: string | null; today: string;
      }>(sql`
        with ever as (
          select application_id,
                 bool_or(to_status in (${inList(RESPONDED)})) as responded,
                 bool_or(to_status in (${inList(INTERVIEWED)})) as interviewed,
                 bool_or(to_status = 'offer') as offered
          from ${STAGE_EVENTS} group by application_id
        )
        select count(*)::int as applications,
               count(distinct lower(a.company))::int as companies,
               count(*) filter (where e.responded)::int as responded,
               count(*) filter (where e.interviewed)::int as interviews,
               count(*) filter (where e.offered or a.status = 'offer')::int as offers,
               count(*) filter (where a.status <> 'withdrawn')::int as response_base,
               to_char(min(a.date_applied), 'YYYY-MM-DD') as first_applied,
               (select to_char(updated_at at time zone ${tz}, 'YYYY-MM-DD') from candidate_profiles) as updated,
               to_char((now() at time zone ${tz})::date, 'YYYY-MM-DD') as today
        from applications a left join ever e on e.application_id = a.id
        where a.status in (${inList(SUBMITTED)})`)
    ).rows;

    const counted = u.countedActivityTypes.length ? u.countedActivityTypes : ["__none__"];
    const activeDays = (
      await tx.execute<{ day: string }>(sql`
        select distinct to_char((occurred_at at time zone ${tz})::date, 'YYYY-MM-DD') as day
        from activities where type in (${inList(counted)})`)
    ).rows.map((r) => r.day);
    const streaks = computeStreaks(activeDays, m.today);

    const platforms = (
      await tx.execute<{ name: string; n: number }>(sql`
        select p.name, count(*)::int as n from applications a join portals p on p.id = a.portal_id
        where a.status in (${inList(SUBMITTED)}) group by p.name order by n desc, p.name limit 5`)
    ).rows;

    return {
      user: {
        name: u.name, email: u.email, avatarUrl: u.avatarUrl, plan: u.plan, track: u.track, timezone: tz,
        memberSince: u.createdAt.toISOString().slice(0, 10),
      },
      profile,
      updatedAt: m.updated,
      stats: {
        applications: m.applications,
        companies: m.companies,
        responded: m.responded,
        responseRate: m.response_base ? Math.round((m.responded / m.response_base) * 100) : 0,
        interviews: m.interviews,
        offers: m.offers,
        firstApplied: m.first_applied,
        currentStreak: streaks.current,
        longestStreak: streaks.longest,
        activeDays: streaks.totalActiveDays,
      },
      platforms,
    };
  });
}

export type ProfileOverview = Awaited<ReturnType<typeof getProfileOverview>>;

/** Merges a validated patch into the saved profile (creating it on first save). */
export async function updateCandidateProfile(userId: string, patch: ProfilePatch) {
  const { name, ...fields } = patch;
  return withUser(userId, async (tx) => {
    if (name !== undefined) await tx.update(users).set({ name }).where(eq(users.id, userId));
    if (!Object.keys(fields).length) return readProfile(tx);
    const next = { ...(await readProfile(tx)), ...fields };
    await tx.insert(candidateProfiles)
      .values({ userId, ...next, updatedAt: new Date() })
      .onConflictDoUpdate({ target: candidateProfiles.userId, set: { ...next, updatedAt: new Date() } });
    if ("linkedinUrl" in fields || "resumeUrl" in fields) await syncReferPageLinks(tx);
    return next;
  });
}

/**
 * Public "Refer me" pages carry a copy of the profile's LinkedIn and resume links. Run this in the same
 * transaction as a profile change, so pages that are still open never send people to an old resume.
 * (max() gives one row even when there is no profile, which clears the links.)
 */
export async function syncReferPageLinks(tx: Tx) {
  await tx.execute(sql`
    with profile as (
      select jsonb_build_object('linkedin', max(linkedin_url), 'resume', max(resume_url)) as links
      from candidate_profiles where user_id = app_user_id()
    )
    update refer_pages p set snapshot = jsonb_set(p.snapshot, '{links}', profile.links)
    from profile
    where p.user_id = app_user_id() and p.revoked_at is null
      and p.snapshot->'links' is distinct from profile.links`);
}
