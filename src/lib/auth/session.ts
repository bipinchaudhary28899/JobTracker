import "server-only";
import { jwtVerify, SignJWT } from "jose";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { sql } from "drizzle-orm";
import { withUser } from "@/db";
import { hasCurrentConsent } from "@/lib/privacy";

const COOKIE = "cq_session";
/** Lifetime of a mobile app token (issueToken). */
const MAX_AGE_DAYS = 14;
/** "Remember me": the web sign-in lasts this long, and the account is listed on this device for one-click sign-in. */
export const REMEMBER_DAYS = 30;
/** Without "Remember me" the cookie ends with the browser; the token itself never outlives this. */
const SHORT_SESSION = "12h";
const DAY_MS = 24 * 60 * 60 * 1000;

function key() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");
  return new TextEncoder().encode(secret);
}

export type SessionPayload = { userId: string; name: string; /** Issued at, seconds since epoch. */ iat?: number };

export async function encrypt(payload: SessionPayload, expiresAt: string | Date = `${MAX_AGE_DAYS}d`) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(expiresAt)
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

type SessionOptions = {
  /** Keep the sign-in for REMEMBER_DAYS and list the account on this device. Default true. */
  remember?: boolean;
  /** Shown in the device's account list; the account is only listed when it is given. */
  email?: string;
  /** For a one-click sign-in from the list: the session ends when that saved sign-in does. */
  until?: Date;
};

/**
 * Signs the browser in. With remember (the default) the cookie lasts REMEMBER_DAYS and the account
 * joins this device's list, so switching back to it later needs no password. Without it the cookie
 * ends with the browser and the account is taken off the list.
 */
export async function createSession(userId: string, name: string, opts: SessionOptions = {}) {
  const remember = opts.remember ?? true;
  const jar = await cookies();
  const base = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/" };
  if (!remember) {
    jar.set(COOKIE, await encrypt({ userId, name }, SHORT_SESSION), base);
    await forgetAccount(userId);
    return;
  }
  const expires = opts.until ?? new Date(Date.now() + REMEMBER_DAYS * DAY_MS);
  jar.set(COOKIE, await encrypt({ userId, name }, expires), { ...base, expires });
  if (opts.email) await rememberAccount({ userId, name, email: opts.email });
}

/** Signs this browser out. Accounts saved with "Remember me" stay on the device's list. */
export async function deleteSession() {
  (await cookies()).delete(COOKIE);
}

// ---------------------------------------------------------------- accounts remembered on this device

// Every account signed in with "Remember me" on this browser, newest first, so the login page can
// offer "Continue as …" and the account menu can switch without a password. No password is ever
// stored: the list is one signed, httpOnly cookie holding who signed in and when. An entry ends
// REMEMBER_DAYS after its password (or Google) sign-in, and switching to it doesn't extend it, so
// the password is still needed at least that often. "Sign out everywhere" and deleting the account
// end it too (checked against the database at switch time).
const ACCOUNTS = "cq_accounts";
const MAX_REMEMBERED = 5;

export type RememberedAccount = { userId: string; name: string; email: string; /** Seconds since epoch. */ since: number };

const entryExpiry = (a: RememberedAccount) => new Date(a.since * 1000 + REMEMBER_DAYS * DAY_MS);

async function readRemembered(): Promise<RememberedAccount[]> {
  const token = (await cookies()).get(ACCOUNTS)?.value;
  if (!token) return [];
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    if (payload.purpose !== "remembered_accounts" || !Array.isArray(payload.accounts)) return [];
    const now = Date.now();
    return (payload.accounts as RememberedAccount[]).filter(
      (a) => typeof a?.userId === "string" && typeof a.since === "number" && entryExpiry(a).getTime() > now,
    );
  } catch {
    return [];
  }
}

async function writeRemembered(list: RememberedAccount[]) {
  const jar = await cookies();
  if (!list.length) {
    jar.delete(ACCOUNTS);
    return;
  }
  const expires = new Date(Math.max(...list.map((a) => entryExpiry(a).getTime())));
  const token = await new SignJWT({ purpose: "remembered_accounts", accounts: list })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(expires)
    .sign(key());
  jar.set(ACCOUNTS, token, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", expires,
  });
}

/** Accounts on this device's list (read-only, safe in Server Components). */
export async function listRemembered() {
  return readRemembered();
}

async function rememberAccount(a: Omit<RememberedAccount, "since">) {
  const rest = (await readRemembered()).filter((x) => x.userId !== a.userId);
  await writeRemembered([{ ...a, since: Math.floor(Date.now() / 1000) }, ...rest].slice(0, MAX_REMEMBERED));
}

/** Takes an account off this device's list (Server Functions and Route Handlers only). */
export async function forgetAccount(userId: string) {
  const list = await readRemembered();
  if (list.some((a) => a.userId === userId)) await writeRemembered(list.filter((a) => a.userId !== userId));
}

/**
 * One-click sign-in to an account on this device's list. Returns false, and drops the entry, when
 * it has ended: the account was deleted, or "Sign out everywhere" ran after it was saved.
 */
export async function signInRemembered(userId: string): Promise<boolean> {
  const entry = (await readRemembered()).find((a) => a.userId === userId);
  if (!entry) return false;
  const found = await withUser(entry.userId, (tx) =>
    tx.execute<{ name: string; after: Date | null }>(
      sql`select name, sessions_valid_after as after from users where id = app_user_id()`,
    ),
  );
  if (!found.rows.length || !sessionStillValid({ userId, name: entry.name, iat: entry.since }, found.rows[0].after)) {
    await forgetAccount(userId);
    return false;
  }
  await createSession(userId, found.rows[0].name || entry.name, { until: entryExpiry(entry) });
  return true;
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
