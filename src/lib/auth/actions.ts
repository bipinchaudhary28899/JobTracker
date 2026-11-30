"use server";

import bcrypt from "bcryptjs";
import { sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { createSession, deleteSession } from "./session";

const DUMMY_HASH = bcrypt.hashSync("careerquest-timing-guard", 12);

export type AuthState = { error?: string; fieldErrors?: Record<string, string[]> } | undefined;

const SignupSchema = z.object({
  name: z.string().trim().min(2, "Enter your name (at least 2 characters)."),
  email: z.email("Enter a valid email.").trim().toLowerCase(),
  password: z
    .string()
    .min(8, "At least 8 characters.")
    .regex(/[a-zA-Z]/, "Include a letter.")
    .regex(/[0-9]/, "Include a number."),
});

const LoginSchema = z.object({
  email: z.email("Enter a valid email.").trim().toLowerCase(),
  password: z.string().min(1, "Enter your password."),
});

export async function signup(_: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = SignupSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  const { name, email, password } = parsed.data;

  const existing = await db.execute(sql`select id from auth_find_user_by_email(${email})`);
  if (existing.rows.length) return { error: "An account with this email already exists. Sign in instead." };

  const hash = await bcrypt.hash(password, 12);
  const res = await db.execute<{ id: string }>(
    sql`select auth_create_user(${email}, ${name}, ${hash}) as id`,
  );
  await createSession(res.rows[0].id, name);
  redirect("/");
}

export async function login(_: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = LoginSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  const { email, password } = parsed.data;

  const res = await db.execute<{ id: string; name: string; password_hash: string | null }>(
    sql`select id, name, password_hash from auth_find_user_by_email(${email})`,
  );
  const user = res.rows[0];
  // Compare against a dummy hash when the user is missing to keep timing even.
  const ok = await bcrypt.compare(password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !user.password_hash || !ok) {
    return {
      error: user && !user.password_hash
        ? "This account uses Google sign-in."
        : "Incorrect email or password.",
    };
  }
  await createSession(user.id, user.name);
  redirect("/");
}

export async function logout() {
  await deleteSession();
  redirect("/login");
}
