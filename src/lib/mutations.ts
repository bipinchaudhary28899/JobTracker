import "server-only";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { withUser, type Tx } from "@/db";
import { applications, portals } from "@/db/schema";
import { ACTIVITY_KEYS, EMPLOYMENT_TYPES, JOB_LEVELS, STATUS_KEYS, SUBMITTED, WORK_MODES, type StatusKey } from "@/lib/constants";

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

/** Creates (id null) or replaces an application. Throws ZodError on invalid input. */
export async function saveApplicationFor(
  userId: string, id: string | null, input: Record<string, unknown>, opts: { via?: string } = {},
): Promise<string> {
  const v = ApplicationSchema.parse(input);
  const newId = await withUser(userId, async (tx) => {
    const t = await today(tx);
    const row = toRow(v);
    if (SUBMITTED.includes(v.status) && !row.dateApplied) row.dateApplied = t.d;

    if (!id) {
      const [created] = await tx.insert(applications).values({ ...row, createdVia: opts.via ?? null }).returning({ id: applications.id });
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
