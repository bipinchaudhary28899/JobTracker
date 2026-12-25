import "server-only";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { withUser, type Tx } from "@/db";
import { applications, portals } from "@/db/schema";
import { assignGroup } from "@/lib/experiments-server";
import { ACTIVITY_KEYS, EMPLOYMENT_TYPES, JOB_LEVELS, OUTCOME_KEYS, ROUND_KEYS, STATUS_KEYS, SUBMITTED, WORK_MODES, roundMeta, type StatusKey } from "@/lib/constants";
import { type AskedQuestion, MAX_TEXT, questionsText, QuestionLogSchema, syncQuestions } from "@/lib/interview-questions";

// Writes that both the signed-in app (server actions in actions.ts) and the AI connector
// (/api/mcp) perform. Every function takes the student's id explicitly and runs inside
// withUser(), so row-level security scopes it. This module is server-only and is NOT a
// "use server" file: nothing here can be called from the browser.

/** Postgres text[] literal (drizzle expands JS arrays into tuples otherwise). */
export const textArray = (items: string[]) =>
  items.length ? sql`array[${sql.join(items.map((t) => sql`${t}`), sql`, `)}]::text[]` : sql`'{}'::text[]`;

export const blank = (v: unknown) => (v === "" || v === null || v === undefined ? undefined : v);
export const optText = z.preprocess(blank, z.string().trim().max(5000).optional());
export const optUrl = z.preprocess(blank, z.url("Enter a full URL (https://...)").max(2000).optional());
export const optDate = z.preprocess(blank, z.iso.date().optional());
export const optNum = (max: number) => z.preprocess(blank, z.coerce.number().min(0).max(max).optional());
export const optUuid = z.preprocess(blank, z.uuid().optional());

export const ApplicationSchema = z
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
  })
  .refine((v) => !(v.experienceMin && v.experienceMax !== undefined && v.experienceMax < v.experienceMin), {
    message: "Max experience must be at least the min.",
    path: ["experienceMax"],
  })
  // A day's grace: "today" in India can be tomorrow on the server.
  .refine((v) => !v.dateApplied || Date.parse(v.dateApplied) <= Date.now() + 86400_000, {
    message: "The date applied can't be in the future.",
    path: ["dateApplied"],
  });

type AppInput = z.infer<typeof ApplicationSchema>;

export function toRow(v: AppInput) {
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

export async function today(tx: Tx) {
  const r = await tx.execute<{ d: string; tz: string }>(sql`
    select to_char((now() at time zone u.timezone)::date, 'YYYY-MM-DD') as d, u.timezone as tz
    from users u where u.id = app_user_id()`);
  return r.rows[0];
}

/** Timestamp for an activity on `day` (now if it is today, else midday local). */
export async function stampFor(tx: Tx, day: string | null | undefined) {
  const t = await today(tx);
  if (!day || day >= t.d) return sql`now()`;
  return sql`((${day}::date + time '12:00') at time zone ${t.tz})`;
}

export async function autoActivity(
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

// ---------------------------------------------------------------- applications

/**
 * Creates (id null) or replaces an application. Throws ZodError on invalid input.
 * experimentGroupId puts it in an experiment group ("" takes it out). Unlike the other fields, leaving it out
 * changes nothing, so an app from before experiments can't clear it.
 * newId is the id the Add form picked for a new application: when the connection drops after the
 * save but before the reply, trying again finds that id and updates it instead of adding a second one.
 */
export async function saveApplicationFor(
  userId: string, existingId: string | null, input: Record<string, unknown>, opts: { via?: string; newId?: string } = {},
): Promise<string> {
  let id = existingId;
  const v = ApplicationSchema.parse(input);
  const armId = "experimentGroupId" in input ? optUuid.parse(input.experimentGroupId) ?? null : undefined;
  const newId = await withUser(userId, async (tx) => {
    const t = await today(tx);
    const row = toRow(v);
    if (SUBMITTED.includes(v.status) && !row.dateApplied) row.dateApplied = t.d;

    if (!id) {
      const [created] = await tx
        .insert(applications)
        .values({ ...row, ...(opts.newId ? { id: opts.newId } : {}), createdVia: opts.via ?? null })
        .onConflictDoNothing({ target: applications.id })
        .returning({ id: applications.id });
      if (!created) id = opts.newId ?? null; // already saved by the first try: update it below
      else if (SUBMITTED.includes(v.status)) {
        await autoActivity(tx, "applied", `Applied to ${v.company} — ${v.title}`, {
          applicationId: created.id, portalId: row.portalId, day: row.dateApplied,
        });
        await applyDefaultFollowUp(tx, created.id);
      } else if (v.status === "saved") {
        await autoActivity(tx, "saved_job", `Saved ${v.company} — ${v.title}`, {
          applicationId: created.id, portalId: row.portalId,
        });
      }
      if (created) {
        if (armId) await assignGroup(tx, created.id, armId);
        return created.id;
      }
    }
    if (!id) throw new Error("Not found");

    const [before] = await tx.select({ status: applications.status }).from(applications).where(eq(applications.id, id));
    if (!before) throw new Error("Not found");
    await tx.update(applications).set(row).where(eq(applications.id, id));
    if (armId !== undefined) await assignGroup(tx, id, armId);
    await statusSideEffects(tx, id, before.status as StatusKey, v.status, v.company, v.title, row.portalId);
    if (before.status !== "applied") await applyDefaultFollowUp(tx, id);
    return id;
  });
  return newId;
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

/** The quick status change, with the same side effects as the board. Throws on bad input. */
export async function setApplicationStatusFor(userId: string, id: string, status: string): Promise<void> {
  const parsed = z.object({ id: z.uuid(), status: z.enum(STATUS_KEYS) }).safeParse({ id, status });
  if (!parsed.success) throw new Error("Invalid status.");
  await withUser(userId, async (tx) => {
    const [a] = await tx
      .select({ status: applications.status, company: applications.company, title: applications.title, portalId: applications.portalId })
      .from(applications).where(eq(applications.id, id));
    if (!a) throw new Error("Not found");
    await tx.update(applications).set({ status: parsed.data.status }).where(eq(applications.id, id));
    await statusSideEffects(tx, id, a.status as StatusKey, parsed.data.status, a.company, a.title, a.portalId);
    if (a.status !== "applied") await applyDefaultFollowUp(tx, id);
  });
}

// ---------------------------------------------------------------- activities

export const ActivitySchema = z.object({
  type: z.enum(ACTIVITY_KEYS),
  title: z.string().trim().min(1, "Describe what you did.").max(300),
  quantity: z.preprocess(blank, z.coerce.number().int().min(1).max(500).default(1)),
  durationMinutes: z.preprocess(blank, z.coerce.number().int().min(1).max(1440).optional()),
  day: optDate,
  portalId: optUuid,
});

export async function logActivityFor(userId: string, input: Record<string, unknown>): Promise<void> {
  const v = ActivitySchema.parse(input);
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

export const RoundSchema = z.object({
  roundType: z.enum(ROUND_KEYS),
  title: optText,
  scheduledAt: z.preprocess(blank, z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Pick a date and time.").optional()),
  outcome: z.enum(OUTCOME_KEYS),
  difficulty: z.preprocess(blank, z.coerce.number().int().min(1).max(5).optional()),
  topics: z.preprocess(
    (v) => (typeof v === "string" ? v.split(",").map((s) => s.trim()).filter(Boolean) : v),
    z.array(z.string().max(60)).max(30).default([]),
  ),
  questions: z.preprocess(blank, z.string().trim().max(MAX_TEXT).optional()),
  performanceNotes: optText,
  feedback: optText,
  nextSteps: optText,
  interviewerName: z.preprocess(blank, z.string().trim().max(200).optional()),
  interviewerRole: z.preprocess(blank, z.string().trim().max(200).optional()),
  interviewerLinkedin: z.preprocess(blank, z.url({ protocol: /^https?$/, error: "Enter a full URL (https://...)" }).max(2000).optional()),
  interviewerNotes: optText,
  /** Questions with topic and result. Sent as JSON text by forms. When present it replaces `questions`. */
  questionLog: z.preprocess((v) => {
    if (typeof v !== "string") return v ?? undefined;
    try { return v ? JSON.parse(v) : undefined; } catch { return v; }
  }, QuestionLogSchema.optional()),
});

// Added after the first phone app shipped: a client that doesn't send one of these leaves it as it is.
const INTERVIEWER_COLUMNS = {
  interviewerName: sql`interviewer_name`, interviewerRole: sql`interviewer_role`,
  interviewerLinkedin: sql`interviewer_linkedin`, interviewerNotes: sql`interviewer_notes`,
} as const;

/**
 * Adds (id null) or updates an interview round of one of the student's applications. Moves the
 * application along the pipeline (an OA round → Online Assessment, an interview → Interview
 * Scheduled, a finished interview → Interview Completed) and counts a finished round on the heatmap.
 * Returns the round id. Used by the app, the API and the AI connector.
 */
export async function saveRoundFor(userId: string, id: string | null, applicationId: string, input: Record<string, unknown>): Promise<string> {
  const v = RoundSchema.parse(input);
  return withUser(userId, async (tx) => {
    const [app] = await tx.select({ company: applications.company }).from(applications).where(eq(applications.id, applicationId));
    if (!app) throw new Error("Not found");
    const tz = (await today(tx)).tz;
    const at = v.scheduledAt ? sql`(${v.scheduledAt}::timestamp at time zone ${tz})` : sql`null`;
    const prev = id
      ? (await tx.execute<{ outcome: string; question_log: AskedQuestion[] }>(sql`
          select outcome, question_log from interview_rounds where id = ${id} and application_id = ${applicationId} for update`)).rows[0]
      : undefined;
    if (id && !prev) throw new Error("Not found");
    const log = v.questionLog ?? syncQuestions(v.questions, prev?.question_log);
    const questions = v.questionLog ? questionsText(v.questionLog) : v.questions ?? null;
    const interviewer = (Object.keys(INTERVIEWER_COLUMNS) as (keyof typeof INTERVIEWER_COLUMNS)[])
      .filter((k) => k in input).map((k) => sql`, ${INTERVIEWER_COLUMNS[k]} = ${v[k] ?? null}`);
    const values = sql`
      round_type = ${v.roundType}, title = ${v.title ?? null}, scheduled_at = ${at}, outcome = ${v.outcome},
      difficulty = ${v.difficulty ?? null}, topics = ${textArray(v.topics)}, questions = ${questions},
      question_log = ${JSON.stringify(log)}::jsonb,
      performance_notes = ${v.performanceNotes ?? null}, feedback = ${v.feedback ?? null}, next_steps = ${v.nextSteps ?? null}
      ${sql.join(interviewer, sql``)}`;

    let roundId = id;
    const wasDone = !!prev && ["completed", "passed", "failed"].includes(prev.outcome);
    if (id) {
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
    return roundId!;
  });
}
