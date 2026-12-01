"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withUser, type Tx } from "@/db";
import { activities, applications, portals, resumeVersions, users } from "@/db/schema";
import { requireUser } from "@/lib/auth/session";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import {
  ACTIVITY_KEYS, EMPLOYMENT_TYPES, JOB_LEVELS, OUTCOME_KEYS, PORTAL_CATEGORIES, ROUND_KEYS, roundMeta,
  STATUS_KEYS, SUBMITTED, WORK_MODES, type StatusKey,
} from "@/lib/constants";
import { getApplicationDetail, getDayActivities } from "@/lib/data";
import { TRACK_KEYS } from "@/lib/tracks";

export type ActionResult = { ok: true; id?: string } | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

const refresh = () => revalidatePath("/", "layout");

/** Postgres text[] literal (drizzle expands JS arrays into tuples otherwise). */
const textArray = (items: string[]) =>
  items.length ? sql`array[${sql.join(items.map((t) => sql`${t}`), sql`, `)}]::text[]` : sql`'{}'::text[]`;

const blank = (v: unknown) => (v === "" || v === null || v === undefined ? undefined : v);
const optText = z.preprocess(blank, z.string().trim().max(5000).optional());
const optUrl = z.preprocess(blank, z.url("Enter a full URL (https://...)").max(2000).optional());
const optDate = z.preprocess(blank, z.iso.date().optional());
const optNum = (max: number) => z.preprocess(blank, z.coerce.number().min(0).max(max).optional());
const optUuid = z.preprocess(blank, z.uuid().optional());

const ApplicationSchema = z
  .object({
    company: z.string().trim().min(1, "Company is required.").max(200),
    title: z.string().trim().min(1, "Job title is required.").max(200),
    roleCategory: optText,
    jobLevel: z.preprocess(blank, z.enum(JOB_LEVELS).optional()),
    status: z.enum(STATUS_KEYS),
    dateApplied: optDate,
    portalId: optUuid,
    resumeVersionId: optUuid,
    location: optText,
    workMode: z.preprocess(blank, z.enum(WORK_MODES).optional()),
    employmentType: z.preprocess(blank, z.enum(EMPLOYMENT_TYPES).optional()),
    jobUrl: optUrl,
    companyWebsite: optUrl,
    salaryMinLpa: optNum(1000),
    salaryMaxLpa: optNum(1000),
    experienceMin: optNum(50),
    experienceMax: optNum(50),
    techStack: z.preprocess(
      (v) => (typeof v === "string" ? v.split(",").map((s) => s.trim()).filter(Boolean) : v),
      z.array(z.string().max(40)).max(30).default([]),
    ),
    recruiterName: optText,
    recruiterEmail: z.preprocess(blank, z.email("Enter a valid email.").optional()),
    recruiterLinkedin: optUrl,
    nextFollowUp: optDate,
    notes: optText,
    description: optText,
  })
  .refine((v) => !(v.salaryMinLpa && v.salaryMaxLpa && v.salaryMaxLpa < v.salaryMinLpa), {
    message: "Max salary must be at least the min.",
    path: ["salaryMaxLpa"],
  });

type AppInput = z.infer<typeof ApplicationSchema>;

function toRow(v: AppInput) {
  return {
    company: v.company,
    title: v.title,
    roleCategory: v.roleCategory ?? null,
    jobLevel: v.jobLevel ?? null,
    status: v.status,
    dateApplied: v.dateApplied ?? (SUBMITTED.includes(v.status) ? undefined : null),
    portalId: v.portalId ?? null,
    resumeVersionId: v.resumeVersionId ?? null,
    location: v.location ?? null,
    workMode: v.workMode ?? null,
    employmentType: v.employmentType ?? null,
    jobUrl: v.jobUrl ?? null,
    companyWebsite: v.companyWebsite ?? null,
    salaryMinLpa: v.salaryMinLpa ?? null,
    salaryMaxLpa: v.salaryMaxLpa ?? null,
    experienceMin: v.experienceMin ?? null,
    experienceMax: v.experienceMax ?? null,
    techStack: v.techStack,
    recruiterName: v.recruiterName ?? null,
    recruiterEmail: v.recruiterEmail ?? null,
    recruiterLinkedin: v.recruiterLinkedin ?? null,
    nextFollowUp: v.nextFollowUp ?? null,
    notes: v.notes ?? null,
    description: v.description ?? null,
  };
}

async function today(tx: Tx) {
  const r = await tx.execute<{ d: string; tz: string }>(sql`
    select to_char((now() at time zone u.timezone)::date, 'YYYY-MM-DD') as d, u.timezone as tz
    from users u where u.id = app_user_id()`);
  return r.rows[0];
}

/** Timestamp for an activity on `day` (now if it is today, else midday local). */
async function stampFor(tx: Tx, day: string | null | undefined) {
  const t = await today(tx);
  if (!day || day >= t.d) return sql`now()`;
  return sql`((${day}::date + time '12:00') at time zone ${t.tz})`;
}

async function autoActivity(
  tx: Tx,
  type: string,
  title: string,
  opts: { applicationId?: string; portalId?: string | null; day?: string | null } = {},
) {
  const at = await stampFor(tx, opts.day);
  await tx.execute(sql`
    insert into activities (type, title, quantity, occurred_at, application_id, portal_id, is_auto)
    values (${type}, ${title}, 1, ${at}, ${opts.applicationId ?? null}, ${opts.portalId ?? null}, true)`);
}

function fail(err: unknown): ActionResult {
  if (err instanceof z.ZodError) {
    return { ok: false, error: "Please fix the highlighted fields.", fieldErrors: z.flattenError(err).fieldErrors as Record<string, string[]> };
  }
  console.error(err);
  return { ok: false, error: "Something went wrong. Please try again." };
}

// ---------------------------------------------------------------- applications

export async function saveApplication(id: string | null, formData: FormData): Promise<ActionResult> {
  const { userId } = await requireUser();
  try {
    const v = ApplicationSchema.parse(Object.fromEntries(formData));
    const newId = await withUser(userId, async (tx) => {
      const t = await today(tx);
      const row = toRow(v);
      if (SUBMITTED.includes(v.status) && !row.dateApplied) row.dateApplied = t.d;

      if (!id) {
        const [created] = await tx.insert(applications).values(row).returning({ id: applications.id });
        if (SUBMITTED.includes(v.status)) {
          await autoActivity(tx, "applied", `Applied to ${v.company} — ${v.title}`, {
            applicationId: created.id, portalId: row.portalId, day: row.dateApplied,
          });
          await applyDefaultFollowUp(tx, created.id);
        } else if (v.status === "saved") {
          await autoActivity(tx, "saved_job", `Saved ${v.company} — ${v.title}`, {
            applicationId: created.id, portalId: row.portalId,
          });
        }
        return created.id;
      }

      const [before] = await tx.select({ status: applications.status }).from(applications).where(eq(applications.id, id));
      if (!before) throw new Error("Not found");
      await tx.update(applications).set(row).where(eq(applications.id, id));
      await statusSideEffects(tx, id, before.status as StatusKey, v.status, v.company, v.title, row.portalId);
      if (before.status !== "applied") await applyDefaultFollowUp(tx, id);
      return id;
    });
    refresh();
    return { ok: true, id: newId };
  } catch (err) {
    return fail(err);
  }
}

async function statusSideEffects(
  tx: Tx, id: string, from: StatusKey, to: StatusKey, company: string, title: string, portalId: string | null,
) {
  if (from === to) return;
  if (!SUBMITTED.includes(from) && SUBMITTED.includes(to)) {
    const t = await today(tx);
    await tx.update(applications).set({ dateApplied: sql`coalesce(${applications.dateApplied}, ${t.d}::date)` }).where(eq(applications.id, id));
    await autoActivity(tx, "applied", `Applied to ${company} — ${title}`, { applicationId: id, portalId });
  }
  if (to === "interview_completed") {
    await autoActivity(tx, "interview", `Interview completed at ${company}`, { applicationId: id, portalId });
  }
}

/**
 * Reminder setting "default follow-up": when an application becomes Applied without a
 * follow-up date, follow up `default_follow_up_days` after the date applied (0 turns it off).
 */
async function applyDefaultFollowUp(tx: Tx, id: string) {
  await tx.execute(sql`
    update applications a set next_follow_up = a.date_applied + u.default_follow_up_days
    from users u
    where a.id = ${id} and u.id = app_user_id() and a.status = 'applied' and a.next_follow_up is null
      and a.date_applied is not null and u.default_follow_up_days > 0`);
}

export async function updateApplicationStatus(id: string, status: string): Promise<ActionResult> {
  const { userId } = await requireUser();
  const parsed = z.object({ id: z.uuid(), status: z.enum(STATUS_KEYS) }).safeParse({ id, status });
  if (!parsed.success) return { ok: false, error: "Invalid status." };
  try {
    await withUser(userId, async (tx) => {
      const [a] = await tx
        .select({ status: applications.status, company: applications.company, title: applications.title, portalId: applications.portalId })
        .from(applications).where(eq(applications.id, id));
      if (!a) throw new Error("Not found");
      await tx.update(applications).set({ status: parsed.data.status }).where(eq(applications.id, id));
      await statusSideEffects(tx, id, a.status as StatusKey, parsed.data.status, a.company, a.title, a.portalId);
      if (a.status !== "applied") await applyDefaultFollowUp(tx, id);
    });
    refresh();
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function deleteApplication(id: string): Promise<ActionResult> {
  const { userId } = await requireUser();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Invalid id." };
  try {
    await withUser(userId, (tx) => tx.delete(applications).where(eq(applications.id, id)));
    refresh();
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

// ---------------------------------------------------------------- activities

const ActivitySchema = z.object({
  type: z.enum(ACTIVITY_KEYS),
  title: z.string().trim().min(1, "Describe what you did.").max(300),
  quantity: z.preprocess(blank, z.coerce.number().int().min(1).max(500).default(1)),
  durationMinutes: z.preprocess(blank, z.coerce.number().int().min(1).max(1440).optional()),
  day: optDate,
  portalId: optUuid,
});

export async function logActivity(formData: FormData): Promise<ActionResult> {
  const { userId } = await requireUser();
  try {
    const v = ActivitySchema.parse(Object.fromEntries(formData));
    await withUser(userId, async (tx) => {
      const at = await stampFor(tx, v.day);
      await tx.execute(sql`
        insert into activities (type, title, quantity, duration_minutes, occurred_at, portal_id)
        values (${v.type}, ${v.title}, ${v.quantity}, ${v.durationMinutes ?? null}, ${at}, ${v.portalId ?? null})`);
      if (v.portalId && v.type === "explored_portal") {
        const d = v.day ?? (await today(tx)).d;
        await tx.execute(sql`
          update portals set visits = visits + 1,
                 first_explored = coalesce(least(first_explored, ${d}::date), ${d}::date),
                 last_visited = greatest(coalesce(last_visited, ${d}::date), ${d}::date)
          where id = ${v.portalId}`);
      }
      if (v.portalId && v.type === "searched_jobs") {
        await tx.update(portals).set({ jobsDiscovered: sql`${portals.jobsDiscovered} + ${v.quantity}` }).where(eq(portals.id, v.portalId));
      }
    });
    refresh();
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function deleteActivity(id: string): Promise<ActionResult> {
  const { userId } = await requireUser();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Invalid id." };
  try {
    await withUser(userId, (tx) => tx.delete(activities).where(eq(activities.id, id)));
    refresh();
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function fetchDay(day: string) {
  const { userId } = await requireUser();
  if (!z.iso.date().safeParse(day).success) return [];
  return getDayActivities(userId, day);
}

// ---------------------------------------------------------------- portals

const PortalSchema = z.object({
  name: z.string().trim().min(1, "Name is required.").max(120),
  url: optUrl,
  category: z.enum(PORTAL_CATEGORIES),
  notes: optText,
});

export async function savePortal(id: string | null, formData: FormData): Promise<ActionResult> {
  const { userId } = await requireUser();
  try {
    const v = PortalSchema.parse(Object.fromEntries(formData));
    await withUser(userId, async (tx) => {
      const row = { name: v.name, url: v.url ?? null, category: v.category, notes: v.notes ?? null };
      if (id) await tx.update(portals).set(row).where(eq(portals.id, id));
      else await tx.insert(portals).values(row);
    });
    refresh();
    return { ok: true };
  } catch (err) {
    if (String((err as { cause?: { code?: string } })?.cause?.code) === "23505")
      return { ok: false, error: "You already track a portal with this name." };
    return fail(err);
  }
}

export async function recordPortalVisit(id: string): Promise<ActionResult> {
  const fd = new FormData();
  fd.set("type", "explored_portal");
  fd.set("portalId", id);
  const { userId } = await requireUser();
  const name = await withUser(userId, async (tx) => {
    const [p] = await tx.select({ name: portals.name }).from(portals).where(eq(portals.id, id));
    return p?.name;
  });
  if (!name) return { ok: false, error: "Portal not found." };
  fd.set("title", `Explored ${name}`);
  return logActivity(fd);
}

export async function togglePortalFavorite(id: string): Promise<ActionResult> {
  const { userId } = await requireUser();
  try {
    await withUser(userId, (tx) =>
      tx.update(portals).set({ isFavorite: sql`not ${portals.isFavorite}` }).where(eq(portals.id, id)),
    );
    refresh();
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function deletePortal(id: string): Promise<ActionResult> {
  const { userId } = await requireUser();
  try {
    await withUser(userId, (tx) => tx.delete(portals).where(eq(portals.id, id)));
    refresh();
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

// ---------------------------------------------------------------- settings

const SettingsSchema = z.object({
  name: z.string().trim().min(2).max(100),
  timezone: z.string().trim().min(1).max(64).refine((tz) => {
    try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true; } catch { return false; }
  }, "Unknown time zone."),
  weeklyActivityGoal: z.coerce.number().int().min(1).max(1000),
  monthlyActivityGoal: z.coerce.number().int().min(1).max(5000),
  weeklyApplicationGoal: z.coerce.number().int().min(1).max(500),
  weeklyPortalGoal: z.coerce.number().int().min(1).max(100),
  weeklyRecruiterGoal: z.coerce.number().int().min(1).max(200),
  weeklyAssessmentGoal: z.coerce.number().int().min(1).max(50),
  weeklyPrepGoal: z.coerce.number().int().min(1).max(100),
  counted: z.array(z.enum(ACTIVITY_KEYS)),
  track: z.enum(TRACK_KEYS),
});

export async function saveSettings(formData: FormData): Promise<ActionResult> {
  const { userId } = await requireUser();
  try {
    const v = SettingsSchema.parse({ ...Object.fromEntries(formData), counted: formData.getAll("counted") });
    await withUser(userId, (tx) =>
      tx.update(users).set({
        name: v.name, timezone: v.timezone, weeklyActivityGoal: v.weeklyActivityGoal,
        monthlyActivityGoal: v.monthlyActivityGoal, weeklyApplicationGoal: v.weeklyApplicationGoal,
        weeklyPortalGoal: v.weeklyPortalGoal, weeklyRecruiterGoal: v.weeklyRecruiterGoal,
        weeklyAssessmentGoal: v.weeklyAssessmentGoal, weeklyPrepGoal: v.weeklyPrepGoal,
        countedActivityTypes: v.counted, track: v.track,
      }).where(eq(users.id, userId)),
    );
    refresh();
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function addResumeVersion(formData: FormData): Promise<ActionResult> {
  const { userId } = await requireUser();
  try {
    const v = z.object({ name: z.string().trim().min(1).max(100), focus: optText }).parse(Object.fromEntries(formData));
    await withUser(userId, (tx) => tx.insert(resumeVersions).values({ name: v.name, focus: v.focus ?? null }));
    refresh();
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function deleteResumeVersion(id: string): Promise<ActionResult> {
  const { userId } = await requireUser();
  try {
    await withUser(userId, (tx) => tx.delete(resumeVersions).where(and(eq(resumeVersions.id, id))));
    refresh();
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

// ---------------------------------------------------------------- interview rounds

const PIPELINE: StatusKey[] = [
  "applied", "resume_viewed", "recruiter_contacted", "online_assessment",
  "interview_scheduled", "interview_completed",
];

/** Move an application forward (never backward, never out of a closed state). */
async function advanceStatus(tx: Tx, applicationId: string, to: StatusKey) {
  const [a] = await tx.select({ status: applications.status }).from(applications).where(eq(applications.id, applicationId));
  if (!a) return;
  const from = a.status as StatusKey;
  const fromIdx = PIPELINE.indexOf(from);
  const toIdx = PIPELINE.indexOf(to);
  const preApply = from === "interested" || from === "saved";
  if (toIdx < 0 || (!preApply && (fromIdx < 0 || fromIdx >= toIdx))) return;
  await tx.update(applications).set({ status: to, dateApplied: sql`coalesce(${applications.dateApplied}, current_date)` })
    .where(eq(applications.id, applicationId));
}

const RoundSchema = z.object({
  roundType: z.enum(ROUND_KEYS),
  title: optText,
  scheduledAt: z.preprocess(blank, z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Pick a date and time.").optional()),
  outcome: z.enum(OUTCOME_KEYS),
  difficulty: z.preprocess(blank, z.coerce.number().int().min(1).max(5).optional()),
  topics: z.preprocess(
    (v) => (typeof v === "string" ? v.split(",").map((s) => s.trim()).filter(Boolean) : v),
    z.array(z.string().max(60)).max(30).default([]),
  ),
  questions: optText,
  performanceNotes: optText,
  feedback: optText,
  nextSteps: optText,
});

export async function saveInterviewRound(
  id: string | null, applicationId: string, formData: FormData,
): Promise<ActionResult> {
  const { userId } = await requireUser();
  if (!z.uuid().safeParse(applicationId).success) return { ok: false, error: "Invalid application." };
  try {
    const v = RoundSchema.parse(Object.fromEntries(formData));
    await withUser(userId, async (tx) => {
      const [app] = await tx.select({ company: applications.company }).from(applications).where(eq(applications.id, applicationId));
      if (!app) throw new Error("Not found");
      const tz = (await today(tx)).tz;
      const at = v.scheduledAt ? sql`(${v.scheduledAt}::timestamp at time zone ${tz})` : sql`null`;
      const values = sql`
        round_type = ${v.roundType}, title = ${v.title ?? null}, scheduled_at = ${at}, outcome = ${v.outcome},
        difficulty = ${v.difficulty ?? null}, topics = ${textArray(v.topics)}, questions = ${v.questions ?? null},
        performance_notes = ${v.performanceNotes ?? null}, feedback = ${v.feedback ?? null}, next_steps = ${v.nextSteps ?? null}`;

      let roundId = id;
      let wasDone = false;
      if (id) {
        const prev = await tx.execute<{ outcome: string }>(sql`select outcome from interview_rounds where id = ${id} and application_id = ${applicationId}`);
        if (!prev.rows[0]) throw new Error("Not found");
        wasDone = ["completed", "passed", "failed"].includes(prev.rows[0].outcome);
        await tx.execute(sql`update interview_rounds set ${values} where id = ${id}`);
      } else {
        const r = await tx.execute<{ id: string }>(sql`
          insert into interview_rounds (application_id, round_type) values (${applicationId}, ${v.roundType}) returning id`);
        roundId = r.rows[0].id;
        await tx.execute(sql`update interview_rounds set ${values} where id = ${roundId}`);
      }

      // Pipeline: the round implies how far the application has progressed.
      const cat = roundMeta(v.roundType).category;
      const stage: StatusKey =
        cat === "screen" ? "recruiter_contacted" : cat === "assessment" ? "online_assessment" : "interview_scheduled";
      if (v.outcome !== "cancelled") await advanceStatus(tx, applicationId, stage);

      const done = ["completed", "passed", "failed"].includes(v.outcome);
      if (done && (cat === "core" || cat === "final"))
        await advanceStatus(tx, applicationId, "interview_completed");

      // Completing a round counts on the heatmap (once per round).
      if (done && !wasDone) {
        const exists = await tx.execute(sql`select 1 from activities where interview_round_id = ${roundId}`);
        if (!exists.rows.length) {
          const isOa = roundMeta(v.roundType).category === "assessment";
          const label = roundMeta(v.roundType).label;
          const when = v.scheduledAt
            ? sql`least(now(), (${v.scheduledAt}::timestamp at time zone ${tz}))`
            : sql`now()`;
          await tx.execute(sql`
            insert into activities (type, title, occurred_at, application_id, interview_round_id, is_auto)
            values (${isOa ? "assessment" : "interview"}, ${`${isOa ? "Completed" : "Attended"} ${label} at ${app.company}`},
                    ${when}, ${applicationId}, ${roundId}, true)`);
        }
      }
    });
    refresh();
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function deleteInterviewRound(id: string): Promise<ActionResult> {
  const { userId } = await requireUser();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Invalid id." };
  try {
    await withUser(userId, (tx) => tx.execute(sql`delete from interview_rounds where id = ${id}`));
    refresh();
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function fetchApplicationDetail(applicationId: string) {
  const { userId } = await requireUser();
  if (!z.uuid().safeParse(applicationId).success) return null;
  return getApplicationDetail(userId, applicationId);
}

/** Adds the preset portals for the student's current track (skips ones they already have). */
export async function addTrackPortals(): Promise<ActionResult> {
  const { userId } = await requireUser();
  try {
    await withUser(userId, (tx) =>
      tx.execute(sql`
        insert into portals (name, url, category, is_preset)
        select distinct on (t.name) t.name, t.url, t.category, true
        from users u cross join lateral track_portal_presets(u.track) t
        where u.id = app_user_id()
        on conflict (user_id, name) do nothing`),
    );
    refresh();
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

// ---------------------------------------------------------------- portal credentials

const CredentialSchema = z.object({
  loginEmail: z.preprocess(blank, z.string().trim().max(200).optional()),
  loginUsername: z.preprocess(blank, z.string().trim().max(200).optional()),
  signInMethod: z.preprocess(blank, z.string().trim().max(60).optional()),
  password: z.preprocess(blank, z.string().max(500).optional()),
  clearPassword: z.preprocess((v) => v === "on" || v === "true", z.boolean()).default(false),
});

export async function savePortalCredentials(portalId: string, formData: FormData): Promise<ActionResult> {
  const { userId } = await requireUser();
  if (!z.uuid().safeParse(portalId).success) return { ok: false, error: "Invalid portal." };
  try {
    const v = CredentialSchema.parse(Object.fromEntries(formData));
    await withUser(userId, async (tx) => {
      const [p] = await tx.select({ id: portals.id }).from(portals).where(eq(portals.id, portalId));
      if (!p) throw new Error("Not found");
      const passwordSql = v.clearPassword
        ? sql`null`
        : v.password
          ? sql`${encryptSecret(v.password, `${userId}:${portalId}`)}`
          : sql`password_ciphertext`;
      await tx.execute(sql`
        update portals set login_email = ${v.loginEmail ?? null}, login_username = ${v.loginUsername ?? null},
          sign_in_method = ${v.signInMethod ?? null}, password_ciphertext = ${passwordSql},
          credentials_updated_at = now()
        where id = ${portalId}`);
    });
    refresh();
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/** Decrypts one saved password for its owner (row-level security scopes the read). */
export async function revealPortalPassword(portalId: string): Promise<{ ok: true; password: string } | { ok: false; error: string }> {
  const { userId } = await requireUser();
  if (!z.uuid().safeParse(portalId).success) return { ok: false, error: "Invalid portal." };
  const row = await withUser(userId, async (tx) =>
    (await tx.execute<{ c: string | null }>(sql`select password_ciphertext c from portals where id = ${portalId}`)).rows[0],
  );
  if (!row?.c) return { ok: false, error: "No password saved." };
  try {
    return { ok: true, password: decryptSecret(row.c, `${userId}:${portalId}`) };
  } catch {
    return { ok: false, error: "Couldn't decrypt. Was CREDENTIALS_KEY changed?" };
  }
}
