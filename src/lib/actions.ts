"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withUser, type Tx } from "@/db";
import { activities, applications, portals, resumeVersions, users } from "@/db/schema";
import { requireUser } from "@/lib/auth/session";
import {
  ACTIVITY_KEYS, EMPLOYMENT_TYPES, JOB_LEVELS, PORTAL_CATEGORIES, STATUS_KEYS, SUBMITTED,
  WORK_MODES, type StatusKey,
} from "@/lib/constants";
import { getDayActivities } from "@/lib/data";

export type ActionResult = { ok: true; id?: string } | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

const refresh = () => revalidatePath("/", "layout");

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
  counted: z.array(z.enum(ACTIVITY_KEYS)),
});

export async function saveSettings(formData: FormData): Promise<ActionResult> {
  const { userId } = await requireUser();
  try {
    const v = SettingsSchema.parse({ ...Object.fromEntries(formData), counted: formData.getAll("counted") });
    await withUser(userId, (tx) =>
      tx.update(users).set({
        name: v.name, timezone: v.timezone, weeklyActivityGoal: v.weeklyActivityGoal,
        monthlyActivityGoal: v.monthlyActivityGoal, weeklyApplicationGoal: v.weeklyApplicationGoal,
        countedActivityTypes: v.counted,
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
