"use server";

import { eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, withUser } from "@/db";
import { privacyRequests, users } from "@/db/schema";
import { checkCredentials } from "@/lib/auth/core";
import {
  afterSignInPath, clearPendingGoogle, createSession, deleteSession, getPendingGoogle, getSession, requireSignedIn, requireUser,
} from "@/lib/auth/session";
import { logAccess, recordConsent } from "@/lib/privacy-server";
import { clientIp, rateLimit, TOO_MANY } from "@/lib/rate-limit";

export type PrivacyState = { ok?: boolean; error?: string; fieldErrors?: Record<string, string[]> } | undefined;

/** "Agree and continue" on /consent: a signed-in student, or a first Google sign-in waiting to be created. */
export async function acceptPrivacy(_: PrivacyState, fd: FormData): Promise<PrivacyState> {
  if (fd.get("agree") !== "on") return { error: "Tick the box to agree, or pick one of the other options." };
  if (await getSession()) {
    const { userId } = await requireSignedIn();
    await recordConsent(userId);
    // Back to the "Allow <AI app>?" page if that's where they came from; nowhere else off-list.
    const next = String(fd.get("next") ?? "");
    redirect(next.startsWith("/oauth/authorize?") ? next : await afterSignInPath());
  }
  const pending = await getPendingGoogle();
  if (!pending) redirect("/login?error=google_state");
  const res = await db.execute<{ id: string }>(
    sql`select auth_upsert_google_user(${pending.email}, ${pending.name}, ${pending.sub}, ${pending.picture}) as id`,
  );
  const id = res.rows[0].id;
  await logAccess(id, "sign_up");
  await recordConsent(id);
  await clearPendingGoogle();
  await createSession(id, pending.name);
  redirect(await afterSignInPath());
}

/** "Cancel" on /consent for a first Google sign-in: forget the Google profile, create nothing. */
export async function cancelGoogleSignup() {
  await clearPendingGoogle();
  redirect("/login");
}

/**
 * Deletes the account and everything in it (DPDP Act s.6(4) withdrawal and s.12 erasure).
 * Password accounts re-enter their password; Google-only accounts type their email.
 */
export async function deleteMyAccount(_: PrivacyState, fd: FormData): Promise<PrivacyState> {
  const { userId } = await requireSignedIn();
  const [u] = await withUser(userId, (tx) => tx.select({ email: users.email }).from(users).where(eq(users.id, userId)));
  const found = await db.execute<{ has_password: boolean }>(
    sql`select password_hash is not null as has_password from auth_find_user_by_email(${u.email})`,
  );
  if (found.rows[0]?.has_password ?? true) {
    const password = String(fd.get("password") ?? "");
    if (!password) return { fieldErrors: { password: ["Enter your password to confirm."] } };
    if (!(await rateLimit("delete-account", userId, 10, 15 * 60))) return { error: TOO_MANY };
    const check = await checkCredentials(u.email, password);
    if (!check.ok || check.id !== userId) return { fieldErrors: { password: ["That password isn't right."] } };
  } else if (String(fd.get("confirm") ?? "").trim().toLowerCase() !== u.email) {
    return { fieldErrors: { confirm: ["Type your email exactly as shown."] } };
  }
  await withUser(userId, (tx) => tx.execute(sql`select delete_my_account()`));
  await logAccess(userId, "account_deleted");
  await deleteSession();
  redirect("/login?deleted=1");
}

const NomineeSchema = z.object({
  nomineeName: z.string().trim().max(120, "Keep it under 120 characters."),
  nomineeEmail: z.union([z.literal(""), z.email("Enter a valid email.").trim().toLowerCase()]),
}).refine((v) => !v.nomineeName === !v.nomineeEmail, {
  message: "Give both a name and an email, or clear both to remove your nominee.",
  path: ["nomineeEmail"],
});

/** Nominee (DPDP Act s.14): who may exercise these rights if the student dies or can't act. */
export async function saveNominee(_: PrivacyState, fd: FormData): Promise<PrivacyState> {
  const { userId } = await requireUser();
  const parsed = NomineeSchema.safeParse({
    nomineeName: String(fd.get("nomineeName") ?? ""),
    nomineeEmail: String(fd.get("nomineeEmail") ?? "").trim(),
  });
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  const { nomineeName, nomineeEmail } = parsed.data;
  await withUser(userId, (tx) =>
    tx.update(users).set({ nomineeName: nomineeName || null, nomineeEmail: nomineeEmail || null }).where(eq(users.id, userId)),
  );
  await logAccess(userId, "nominee_changed");
  revalidatePath("/settings");
  return { ok: true };
}

/** Ends every session on every device (web and app), including this one. AI keys are separate. */
export async function signOutEverywhere() {
  const { userId } = await requireSignedIn();
  await withUser(userId, (tx) => tx.update(users).set({ sessionsValidAfter: new Date() }).where(eq(users.id, userId)));
  await deleteSession();
  redirect("/login?signedout=all");
}

/** The contact form on /privacy: open to anyone, signed in or not. */
const RequestSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(120, "Keep it under 120 characters."),
  email: z.email("Enter an email we can reply to.").trim().toLowerCase(),
  kind: z.enum(["question", "access", "correction", "erasure", "nomination", "grievance", "other"], "Pick what this is about."),
  message: z.string().trim().min(10, "Tell us a little more (at least 10 characters).").max(4000, "Keep it under 4,000 characters."),
});

export async function sendPrivacyRequest(_: PrivacyState, fd: FormData): Promise<PrivacyState> {
  // Bots fill every field; people never see this one.
  if (String(fd.get("website") ?? "")) return { ok: true };
  const parsed = RequestSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  if (!(await rateLimit("privacy-request", await clientIp(), 5, 60 * 60))) return { error: TOO_MANY };
  const session = await getSession();
  const v = parsed.data;
  try {
    if (session) {
      await withUser(session.userId, (tx) => tx.insert(privacyRequests).values({ ...v, userId: session.userId }));
    } else {
      await db.insert(privacyRequests).values({ ...v, userId: null });
    }
  } catch (err) {
    console.error("privacy request failed", err);
    return { error: "We couldn't send that. Try again in a moment." };
  }
  return { ok: true };
}
