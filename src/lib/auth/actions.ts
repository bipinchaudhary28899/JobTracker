"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { checkCredentials, createAccount, LoginSchema, SignupSchema } from "./core";
import { afterSignInPath, createSession, deleteSession } from "./session";

export type AuthState = { error?: string; fieldErrors?: Record<string, string[]> } | undefined;

export async function signup(_: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = SignupSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  const res = await createAccount(parsed.data);
  if (!res.ok) return { error: res.error };
  await createSession(res.id, res.name);
  redirect(await afterSignInPath());
}

export async function login(_: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = LoginSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  const res = await checkCredentials(parsed.data.email, parsed.data.password);
  if (!res.ok) return { error: res.error };
  await createSession(res.id, res.name);
  redirect(await afterSignInPath());
}

export async function logout() {
  await deleteSession();
  redirect("/login");
}
