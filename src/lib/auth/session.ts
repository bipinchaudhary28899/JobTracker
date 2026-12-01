import "server-only";
import { jwtVerify, SignJWT } from "jose";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { sql } from "drizzle-orm";
import { withUser } from "@/db";

const COOKIE = "cq_session";
const MAX_AGE_DAYS = 14;

function key() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");
  return new TextEncoder().encode(secret);
}

export type SessionPayload = { userId: string; name: string };

export async function encrypt(payload: SessionPayload) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE_DAYS}d`)
    .sign(key());
}

export async function decrypt(token: string | undefined): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    if (typeof payload.userId !== "string") return null;
    return { userId: payload.userId, name: String(payload.name ?? "") };
  } catch {
    return null;
  }
}

export async function createSession(userId: string, name: string) {
  const expires = new Date(Date.now() + MAX_AGE_DAYS * 24 * 60 * 60 * 1000);
  const token = await encrypt({ userId, name });
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires,
  });
}

export async function deleteSession() {
  (await cookies()).delete(COOKIE);
}

export const SESSION_COOKIE = COOKIE;

/** Data-access gate: returns the signed-in student or redirects to /login. */
export const requireUser = cache(async (): Promise<SessionPayload> => {
  // Web uses the session cookie; the mobile app sends the same token as a Bearer header.
  const bearer = (await headers()).get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const session = await decrypt(bearer ?? (await cookies()).get(COOKIE)?.value);
  if (!session) redirect("/login");
  // A valid token for a deleted account: clear the cookie via the logout route.
  const exists = await withUser(session.userId, (tx) =>
    tx.execute(sql`select 1 from users where id = app_user_id()`),
  );
  if (!exists.rows.length) redirect("/api/auth/logout");
  return session;
});

export const getSession = cache(async () => decrypt((await cookies()).get(COOKIE)?.value));

/**
 * Where to go after signing in: a page the proxy saved before sending the visitor to /login
 * (only the OAuth consent page today), else the dashboard. Only same-site paths are honoured.
 */
export async function afterSignInPath() {
  const jar = await cookies();
  const next = jar.get("cq_next")?.value;
  if (next) jar.delete("cq_next");
  return next && next.startsWith("/oauth/authorize?") && !next.startsWith("//") ? next : "/";
}

/** Token for API clients (mobile). Same signing and lifetime as the web session. */
export async function issueToken(userId: string, name: string) {
  return encrypt({ userId, name });
}

/** Verifies a Bearer header without redirecting (for API route handlers). */
export async function bearerUser(req: Request) {
  const token = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  return decrypt(token);
}
