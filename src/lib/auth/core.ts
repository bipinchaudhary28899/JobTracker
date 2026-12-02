import "server-only";
import bcrypt from "bcryptjs";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { logAccess, recordConsent } from "@/lib/privacy-server";
import { TRACK_KEYS } from "@/lib/tracks";

// Credential checks shared by the web forms and the mobile API.

const DUMMY_HASH = bcrypt.hashSync("careerquest-timing-guard", 12);

export const SignupSchema = z.object({
  name: z.string().trim().min(2, "Enter your name (at least 2 characters)."),
  email: z.email("Enter a valid email.").trim().toLowerCase(),
  track: z.enum(TRACK_KEYS).default("general"),
  password: z
    .string()
    .min(8, "At least 8 characters.")
    .regex(/[a-zA-Z]/, "Include a letter.")
    .regex(/[0-9]/, "Include a number."),
  // Optional so API clients can skip it; the web form always sends it.
  confirmPassword: z.string().optional(),
  // Ticked "I'm 18 or older and agree to the privacy notice" (web form "on", mobile app true).
  consent: z.preprocess(
    (v) => v === true || v === "true" || v === "on",
    z.literal(true, "Confirm you're 18 or older and agree to the privacy notice."),
  ),
}).refine((v) => v.confirmPassword === undefined || v.confirmPassword === v.password, {
  message: "Passwords don't match.",
  path: ["confirmPassword"],
});

export const LoginSchema = z.object({
  email: z.email("Enter a valid email.").trim().toLowerCase(),
  password: z.string().min(1, "Enter your password."),
});

export async function checkCredentials(email: string, password: string) {
  const res = await db.execute<{ id: string; name: string; password_hash: string | null }>(
    sql`select id, name, password_hash from auth_find_user_by_email(${email})`,
  );
  const user = res.rows[0];
  // Compare against a dummy hash when the user is missing to keep timing even.
  const ok = await bcrypt.compare(password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !user.password_hash || !ok) {
    return {
      ok: false as const,
      error: user && !user.password_hash ? "This account uses Google sign-in." : "Incorrect email or password.",
    };
  }
  return { ok: true as const, id: user.id, name: user.name };
}

export async function createAccount(v: z.infer<typeof SignupSchema>) {
  const existing = await db.execute(sql`select id from auth_find_user_by_email(${v.email})`);
  if (existing.rows.length) return { ok: false as const, error: "An account with this email already exists. Sign in instead." };
  const hash = await bcrypt.hash(v.password, 12);
  const res = await db.execute<{ id: string }>(sql`select auth_create_user(${v.email}, ${v.name}, ${hash}, ${v.track}) as id`);
  const id = res.rows[0].id;
  await logAccess(id, "sign_up");
  await recordConsent(id);
  return { ok: true as const, id, name: v.name };
}
