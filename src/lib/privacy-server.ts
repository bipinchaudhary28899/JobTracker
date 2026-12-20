import "server-only";
import { desc, eq, sql } from "drizzle-orm";
import { headers } from "next/headers";
import { db, withUser } from "@/db";
import { accessLog, users } from "@/db/schema";
import { ACCESS_EVENT_LABELS, PRIVACY_NOTICE_VERSION } from "@/lib/privacy";

export type AccessEvent =
  | "sign_up" | "sign_in" | "google_sign_in" | "app_sign_in"
  | "consent_given" | "nominee_changed" | "data_exported" | "account_deleted"
  | "portal_login_filled" | "portal_password_saved";

async function requestMeta() {
  try {
    const h = await headers();
    // Vercel sets x-forwarded-for to the client address (it overwrites what the client sent).
    const ip = (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "").trim() || null;
    return { ip: ip?.slice(0, 64) ?? null, userAgent: h.get("user-agent")?.slice(0, 300) ?? null };
  } catch {
    return { ip: null, userAgent: null };
  }
}

/**
 * Adds a row to the security log (kept one year, see migration 011). A logging failure never
 * blocks the sign-in or request it belongs to; it is reported in the server logs instead.
 */
export async function logAccess(userId: string, event: AccessEvent) {
  try {
    const meta = await requestMeta();
    await withUser(userId, (tx) => tx.insert(accessLog).values({ userId, event, ...meta }));
    if (event === "sign_up" || event.endsWith("sign_in")) await db.execute(sql`select purge_access_log()`);
  } catch (err) {
    console.error(`access_log ${event} failed`, err);
  }
}

/** Records that the student agreed to the current privacy notice. */
export async function recordConsent(userId: string) {
  await withUser(userId, (tx) =>
    tx.update(users).set({ privacyNoticeVersion: PRIVACY_NOTICE_VERSION, privacyConsentAt: new Date() }).where(eq(users.id, userId)),
  );
  await logAccess(userId, "consent_given");
}

/** Short device description from a user agent, for the account activity list. */
export function deviceLabel(ua: string | null) {
  if (!ua) return "Unknown device";
  if (/okhttp|Expo|ReactNative|Dalvik/i.test(ua)) return "Android app";
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox"
    : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iPhone/iPad" : /Mac OS X/.test(ua) ? "macOS"
    : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
}

export async function getPrivacyOverview(userId: string, timezone: string) {
  const fmt = new Intl.DateTimeFormat("en-IN", { timeZone: timezone, day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
  const [row, recent] = await withUser(userId, async (tx) => {
    const [u] = await tx.select({
      email: users.email, version: users.privacyNoticeVersion, consentAt: users.privacyConsentAt,
      nomineeName: users.nomineeName, nomineeEmail: users.nomineeEmail,
    }).from(users).where(eq(users.id, userId));
    const log = await tx.select().from(accessLog).orderBy(desc(accessLog.createdAt)).limit(8);
    return [u, log] as const;
  });
  const found = await db.execute<{ has_password: boolean }>(
    sql`select password_hash is not null as has_password from auth_find_user_by_email(${row.email})`,
  );
  return {
    email: row.email,
    hasPassword: found.rows[0]?.has_password ?? true,
    consentAt: row.consentAt ? fmt.format(row.consentAt) : null,
    nomineeName: row.nomineeName ?? "",
    nomineeEmail: row.nomineeEmail ?? "",
    recent: recent.map((r) => ({
      id: r.id,
      label: ACCESS_EVENT_LABELS[r.event] ?? r.event,
      when: fmt.format(r.createdAt),
      device: deviceLabel(r.userAgent),
      ip: r.ip,
    })),
  };
}
export type PrivacyOverview = Awaited<ReturnType<typeof getPrivacyOverview>>;
