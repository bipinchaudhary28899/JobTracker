import "server-only";
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { headers } from "next/headers";
import { db } from "@/db";

// Fixed-window rate limits kept in Postgres (rate_limit_hit, migration 012), so they hold across
// serverless instances. Keys are hashed: no raw emails or IPs are stored in the counters.

export const TOO_MANY = "Too many attempts. Wait a few minutes and try again.";

/** The caller's IP (Vercel overwrites x-forwarded-for with the real client address). */
export async function clientIp() {
  try {
    const h = await headers();
    return (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "").trim() || "unknown";
  } catch {
    return "unknown";
  }
}

/**
 * Counts one attempt and returns false once `limit` is passed within `windowSeconds`.
 * If the database can't answer, it lets the request through (and logs it) rather than lock
 * everyone out.
 */
export async function rateLimit(bucket: string, id: string, limit: number, windowSeconds: number) {
  const key = `${bucket}:${createHash("sha256").update(id.toLowerCase()).digest("base64url").slice(0, 32)}`;
  try {
    const r = await db.execute<{ ok: boolean }>(sql`select rate_limit_hit(${key}, ${limit}, ${windowSeconds}) as ok`);
    return r.rows[0]?.ok ?? true;
  } catch (err) {
    console.error(`rate limit ${bucket} unavailable`, err);
    return true;
  }
}

/** Sign-in attempts: 30 per IP and 10 per email in 15 minutes. */
export async function signInAllowed(email: string) {
  const ip = await clientIp();
  const [byIp, byEmail] = await Promise.all([
    rateLimit("signin-ip", ip, 30, 15 * 60),
    rateLimit("signin-email", email, 10, 15 * 60),
  ]);
  return byIp && byEmail;
}

/** New accounts: 10 per IP per hour. */
export async function signUpAllowed() {
  return rateLimit("signup-ip", await clientIp(), 10, 60 * 60);
}
