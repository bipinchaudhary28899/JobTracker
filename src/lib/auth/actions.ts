"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { checkCredentials, createAccount, LoginSchema, SignupSchema } from "./core";
import { logAccess } from "@/lib/privacy-server";
import { signInAllowed, signUpAllowed, TOO_MANY } from "@/lib/rate-limit";
import { afterSignInPath, createSession, deleteSession, forgetAccount, signInRemembered } from "./session";

export type AuthState = { error?: string; fieldErrors?: Record<string, string[]> } | undefined;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function signup(_: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = SignupSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  if (!(await signUpAllowed())) return { error: TOO_MANY };
  const res = await createAccount(parsed.data);
  if (!res.ok) return { error: res.error };
  await createSession(res.id, res.name, { email: parsed.data.email });
  redirect(await afterSignInPath());
}

export async function login(_: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = LoginSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  if (!(await signInAllowed(parsed.data.email))) return { error: TOO_MANY };
  const res = await checkCredentials(parsed.data.email, parsed.data.password);
  if (!res.ok) return { error: res.error };
  await logAccess(res.id, "sign_in");
  await createSession(res.id, res.name, { remember: formData.get("remember") === "on", email: parsed.data.email });
  redirect(await afterSignInPath());
}

/** Signs this browser out; accounts saved with "Remember me" stay listed on the login page. */
export async function logout() {
  await deleteSession();
  redirect("/login");
}

/** "Continue as …" on the login page: an account saved on this device with "Remember me". */
export async function continueAs(formData: FormData) {
  const userId = String(formData.get("userId") ?? "");
  if (!UUID.test(userId) || !(await signInRemembered(userId))) {
    // Still signed in when switching, so plain /login would bounce to the dashboard and hide the message.
    redirect(formData.get("switching") === "1" ? "/login?switch=1&error=remembered_ended" : "/login?error=remembered_ended");
  }
  await logAccess(userId, "sign_in");
  redirect(await afterSignInPath());
}

/** "Remove" next to a saved account: this device forgets it (the account itself is untouched). */
export async function forgetSavedAccount(formData: FormData) {
  const userId = String(formData.get("userId") ?? "");
  if (UUID.test(userId)) await forgetAccount(userId);
  redirect(formData.get("switching") === "1" ? "/login?switch=1" : "/login");
}
