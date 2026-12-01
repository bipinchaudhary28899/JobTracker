import "server-only";
import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { withUser } from "@/db";
import { bearerUser } from "@/lib/auth/session";
import type { ActionResult } from "@/lib/actions";

export const json = (data: unknown, status = 200) => NextResponse.json(data, { status });

export const unauthorized = () => json({ error: "Not signed in" }, 401);

/** Runs `fn` for the token's user, or returns 401. */
export async function authed(req: Request, fn: (userId: string) => Promise<Response>) {
  const user = await bearerUser(req);
  if (!user) return unauthorized();
  try {
    // A valid token can outlive its account (deleted); treat that as signed out.
    const exists = await withUser(user.userId, (tx) => tx.execute(sql`select 1 from users where id = app_user_id()`));
    if (!exists.rows.length) return unauthorized();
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
