import "server-only";
import { jwtVerify, SignJWT } from "jose";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { sql } from "drizzle-orm";
import { withUser } from "@/db";
import { hasCurrentConsent } from "@/lib/privacy";

const COOKIE = "cq_session";
const MAX_AGE_DAYS = 14;

function key() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");
  return new TextEncoder().encode(secret);
}

export type SessionPayload = { userId: string; name: string; /** Issued at, seconds since epoch. */ iat?: number };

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
    return { userId: payload.userId, name: String(payload.name ?? ""), iat: payload.iat };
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

/**
 * Signed in, whether or not they have agreed to the current privacy notice. Only for the consent
 * step and for what a student can always do: download their data, delete their account.
 */
export const requireSignedIn = cache(async (): Promise<SessionPayload & { consentVersion: string | null }> => {
  // Web uses the session cookie; the mobile app sends the same token as a Bearer header.
  const bearer = (await headers()).get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const session = await decrypt(bearer ?? (await cookies()).get(COOKIE)?.value);
  if (!session) redirect("/login");
  // A valid token for a deleted account: clear the cookie via the logout route.
  const found = await withUser(session.userId, (tx) =>
    tx.execute<{ v: string | null; after: Date | null }>(
      sql`select privacy_notice_version as v, sessions_valid_after as after from users where id = app_user_id()`,
    ),
  );
  // A deleted account, or a session ended by "Sign out everywhere": clear the cookie via the logout route.
  if (!found.rows.length || !sessionStillValid(session, found.rows[0].after)) redirect("/api/auth/logout");
  return { ...session, consentVersion: found.rows[0].v };
});

/** False for tokens issued before the account's "Sign out everywhere" (same-second tokens count as new). */
export function sessionStillValid(session: SessionPayload, validAfter: Date | string | null) {
  if (!validAfter) return true;
  return (session.iat ?? 0) >= Math.floor(new Date(validAfter).getTime() / 1000);
}

/**
 * Data-access gate: returns the signed-in student, or redirects to /login, or to /consent when
 * they haven't agreed to the current privacy notice (DPDP Act s.5 and s.6).
 */
export const requireUser = cache(async (): Promise<SessionPayload> => {
  const { userId, name, consentVersion } = await requireSignedIn();
  if (!hasCurrentConsent(consentVersion)) redirect("/consent");
  return { userId, name };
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

// ---------------------------------------------------------------- Google sign-up awaiting consent

// A first Google sign-in creates nothing until the person agrees to the privacy notice: the
// verified Google profile waits in this short-lived signed cookie, read by /consent.
const PENDING_GOOGLE = "cq_pending_google";
export type PendingGoogle = { email: string; name: string; sub: string; picture: string };

export async function setPendingGoogle(p: PendingGoogle) {
  const token = await new SignJWT({ ...p, purpose: "google_signup" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("15m")
    .sign(key());
  (await cookies()).set(PENDING_GOOGLE, token, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 15 * 60,
  });
}

export async function getPendingGoogle(): Promise<PendingGoogle | null> {
  const token = (await cookies()).get(PENDING_GOOGLE)?.value;
  if (!token) return null;
  try {
    const { payload: p } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    if (p.purpose !== "google_signup" || typeof p.email !== "string" || typeof p.sub !== "string") return null;
    return { email: p.email, name: String(p.name ?? ""), sub: p.sub, picture: String(p.picture ?? "") };
  } catch {
    return null;
  }
}

export async function clearPendingGoogle() {
  (await cookies()).delete(PENDING_GOOGLE);
}
