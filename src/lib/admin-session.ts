import "server-only";
import bcrypt from "bcryptjs";
import { sql } from "drizzle-orm";
import { jwtVerify, SignJWT } from "jose";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db, withUser } from "@/db";
import { clientIp, rateLimit, TOO_MANY } from "@/lib/rate-limit";

// The admin panel's own sign-in, apart from the normal one: being signed in to JobTracker as an admin
// doesn't open it. The username and password hash live in admin_logins (migration 032), which only the
// owner connection can write (npm run admin). The session is a separate cookie that only /admin receives;
// the Android app gets the same token from /api/v1/admin/login and sends it as a header.

const COOKIE = "cq_admin";
export const ADMIN_TOKEN_HEADER = "x-jt-admin";
const HOURS = 8;
const DUMMY_HASH = bcrypt.hashSync("jobtracker-admin-timing-guard", 12);

function key() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");
  return new TextEncoder().encode(secret);
}

/**
 * Checks the panel's username and password: 10 tries per connection and per username in 15 minutes.
 * The answer never says which of the two was wrong.
 */
export async function checkAdminLogin(username: string, password: string): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  const name = username.trim().toLowerCase().slice(0, 60);
  const [byIp, byName] = await Promise.all([
    rateLimit("admin-signin-ip", await clientIp(), 10, 15 * 60),
    rateLimit("admin-signin-name", name, 10, 15 * 60),
  ]);
  if (!byIp || !byName) return { ok: false, error: TOO_MANY };
  const found = (await db.execute<{ user_id: string; password_hash: string }>(sql`select * from admin_find_login(${name})`)).rows[0];
  const right = await bcrypt.compare(password, found?.password_hash ?? DUMMY_HASH);
  if (!found || !right) return { ok: false, error: "Incorrect username or password." };
  await withUser(found.user_id, (tx) => tx.execute(sql`select admin_log_sign_in()`));
  // The claim is adminId, never userId: a panel token must not work as a normal session (decrypt() needs
  // userId), and a normal session has no `purpose`, so it doesn't work here.
  const token = await new SignJWT({ purpose: "admin_panel", adminId: found.user_id })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${HOURS}h`)
    .sign(key());
  return { ok: true, token };
}

const cookieBase = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict" as const, path: "/admin" };

export async function setAdminCookie(token: string) {
  (await cookies()).set(COOKIE, token, { ...cookieBase, maxAge: HOURS * 60 * 60 });
}

export async function clearAdminCookie() {
  (await cookies()).set(COOKIE, "", { ...cookieBase, maxAge: 0 });
}

/** The admin signed in to the panel, or null. Checked against the database every time. */
export const getAdminSession = cache(async (): Promise<{ userId: string } | null> => {
  const token = (await headers()).get(ADMIN_TOKEN_HEADER) ?? (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  let adminId: string, issued: number;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    if (payload.purpose !== "admin_panel" || typeof payload.adminId !== "string" || !payload.iat) return null;
    adminId = payload.adminId;
    issued = payload.iat;
  } catch {
    return null;
  }
  const r = await withUser(adminId, (tx) => tx.execute<{ ok: boolean }>(sql`select admin_session_ok(${issued}::bigint) as ok`));
  return r.rows[0]?.ok === true ? { userId: adminId } : null;
});

/** The signed-in admin, or the panel's sign-in page. Every panel page calls it: layouts don't re-run on navigation. */
export async function requireAdmin() {
  return (await getAdminSession()) ?? redirect("/admin/login");
}
