import "server-only";
import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { withUser } from "@/db";
import { ACCOUNT_HEADER, fromAnotherAccount, REFUSED_CODE, REFUSED_MESSAGE } from "@/lib/account-guard";
import { bearerUser, sessionStillValid } from "@/lib/auth/session";
import type { ActionResult } from "@/lib/actions";
import { hasCurrentConsent } from "@/lib/privacy";

export const json = (data: unknown, status = 200) => NextResponse.json(data, { status });

/** JSON that no browser, proxy or CDN may keep (for responses carrying a secret). */
export const noStoreJson = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "no-store, max-age=0", Pragma: "no-cache" } });

export const unauthorized = () => json({ error: "Not signed in" }, 401);

export const CONSENT_REQUIRED = "Review and agree to JobTracker's privacy notice to keep using the app. Update the app, or sign in on the website.";

/**
 * Runs `fn` for the token's user, or returns 401. Until they agree to the current privacy notice
 * it returns 403 `consent_required`, except for routes that pass `withoutConsent` (reading /me,
 * giving consent, deleting the account).
 */
export async function authed(req: Request, fn: (userId: string) => Promise<Response>, opts: { withoutConsent?: boolean } = {}) {
  const user = await bearerUser(req);
  if (!user) return unauthorized();
  // The app's screens belong to another account than its sign-in: refuse the change, as the proxy does for the website.
  if (fromAnotherAccount(req.method, req.headers.get(ACCOUNT_HEADER), user.userId))
    return json({ error: REFUSED_MESSAGE, code: REFUSED_CODE }, 409);
  try {
    // A valid token can outlive its account (deleted); treat that as signed out.
    const found = await withUser(user.userId, (tx) =>
      tx.execute<{ v: string | null; after: Date | null }>(
        sql`select privacy_notice_version as v, sessions_valid_after as after from users where id = app_user_id()`,
      ),
    );
    if (!found.rows.length || !sessionStillValid(user, found.rows[0].after)) return unauthorized();
    if (!opts.withoutConsent && !hasCurrentConsent(found.rows[0].v))
      return json({ error: CONSENT_REQUIRED, code: "consent_required" }, 403);
    return await fn(user.userId);
  } catch (err) {
    console.error(err);
    return json({ error: "Something went wrong" }, 500);
  }
}

/** JSON body → FormData, so API routes reuse the validated server actions. */
export function toFormData(body: Record<string, unknown>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(body ?? {})) {
    if (v === undefined || v === null) continue;
    if (Array.isArray(v)) {
      if (k === "counted") v.forEach((x) => fd.append(k, String(x)));
      else if (k === "questionLog") fd.set(k, JSON.stringify(v));
      else fd.set(k, v.join(","));
    } else fd.set(k, String(v));
  }
  return fd;
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    return (await req.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export const fromAction = (r: ActionResult) =>
  r.ok ? json(r) : json(r, r.fieldErrors ? 422 : 400);
