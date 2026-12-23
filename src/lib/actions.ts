"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withUser } from "@/db";
import { activities, applications, portals, resumeVersions, users } from "@/db/schema";
import { requireUser } from "@/lib/auth/session";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { ACTIVITY_KEYS, PORTAL_CATEGORIES } from "@/lib/constants";
import { getApplicationDetail, getDayActivities } from "@/lib/data";
import { blank, logActivityFor, optText, optUrl, saveApplicationFor, saveRoundFor, setApplicationStatusFor } from "@/lib/mutations";
import { ProfilePatchSchema } from "@/lib/candidate-profile";
import { updateCandidateProfile } from "@/lib/profile";
import { TRACK_KEYS } from "@/lib/tracks";
import { findSamePortal } from "@/lib/import-map";
import { pageSite } from "@/lib/portal-autofill";

export type ActionResult = { ok: true; id?: string } | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

const refresh = () => revalidatePath("/", "layout");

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
    const picked = z.uuid().safeParse(formData.get("newId"));
    const savedId = await saveApplicationFor(userId, id, Object.fromEntries(formData), { newId: picked.data });
    refresh();
    return { ok: true, id: savedId };
  } catch (err) {
    return fail(err);
  }
}

export async function updateApplicationStatus(id: string, status: string): Promise<ActionResult> {
  const { userId } = await requireUser();
  try {
    await setApplicationStatusFor(userId, id, status);
    refresh();
    return { ok: true };
  } catch (err) {
    if (err instanceof Error && err.message === "Invalid status.") return { ok: false, error: "Invalid status." };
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

export async function logActivity(formData: FormData): Promise<ActionResult> {
  const { userId } = await requireUser();
  try {
    await logActivityFor(userId, Object.fromEntries(formData));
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
    const dup = await withUser(userId, async (tx) => {
      const others = (await tx.select({ id: portals.id, name: portals.name, url: portals.url, ats: portals.ats }).from(portals)).filter((p) => p.id !== id);
      const same = findSamePortal(others, v.name, v.url ?? null);
      if (same) return same.name;
      const row = { name: v.name, url: v.url ?? null, category: v.category, notes: v.notes ?? null };
      if (id) await tx.update(portals).set(row).where(eq(portals.id, id));
      else await tx.insert(portals).values(row);
      return null;
    });
    if (dup) return { ok: false, error: `You already have “${dup}” for this company. Edit that one instead.` };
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

export async function saveInterviewRound(
  id: string | null, applicationId: string, formData: FormData,
): Promise<ActionResult> {
  const { userId } = await requireUser();
  if (!z.uuid().safeParse(applicationId).success) return { ok: false, error: "Invalid application." };
  try {
    await saveRoundFor(userId, id, applicationId, Object.fromEntries(formData));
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
    await withUser(userId, async (tx) => {
      const presets = (await tx.execute<{ name: string; url: string | null; category: string }>(sql`
        select distinct on (t.name) t.name, t.url, t.category
        from users u cross join lateral track_portal_presets(u.track) t where u.id = app_user_id()`)).rows;
      const existing = await tx.select({ name: portals.name, url: portals.url, ats: portals.ats }).from(portals);
      // Skip suggestions the student already has, even under another name ("Netflix" vs "Netflix Jobs")
      // or with the same company job board link.
      const fresh = presets.filter((p) => !findSamePortal(existing, p.name, p.url));
      for (const p of fresh) {
        await tx.execute(sql`insert into portals (name, url, category, is_preset) values (${p.name}, ${p.url}, ${p.category}, true)
                             on conflict (user_id, name) do nothing`);
        existing.push({ name: p.name, url: p.url, ats: null });
      }
    });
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
  /** Sign-in page, when the account lives on another site than the portal link (Workday, iCIMS…). */
  loginUrl: z.preprocess(blank, z.string().trim().max(2000).optional()),
  clearPassword: z.preprocess((v) => v === "on" || v === "true", z.boolean()).default(false),
});

export async function savePortalCredentials(portalId: string, formData: FormData): Promise<ActionResult> {
  const { userId } = await requireUser();
  if (!z.uuid().safeParse(portalId).success) return { ok: false, error: "Invalid portal." };
  try {
    const v = CredentialSchema.parse(Object.fromEntries(formData));
    // Older clients (the Android app) don't send loginUrl: leave the saved sign-in page alone.
    const loginOrigin = v.loginUrl ? pageSite(v.loginUrl)?.origin : null;
    if (v.loginUrl && !loginOrigin)
      return { ok: false, error: "Enter the sign-in page's full https:// address.", fieldErrors: { loginUrl: ["Enter the sign-in page's full https:// address."] } };
    const originSql = formData.has("loginUrl") ? sql`${loginOrigin}` : sql`login_origin`;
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
          login_origin = ${originSql}, credentials_updated_at = now()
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

// ---------------------------------------------------------------- candidate profile

/** Saves any subset of the profile (and the account name). Fields left out stay as they are. */
export async function saveCandidateProfile(input: unknown): Promise<ActionResult> {
  const { userId } = await requireUser();
  try {
    await updateCandidateProfile(userId, ProfilePatchSchema.parse(input));
    refresh();
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}
