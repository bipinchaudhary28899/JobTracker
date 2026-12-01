import { sql } from "drizzle-orm";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/db";
import { afterSignInPath, createSession } from "@/lib/auth/session";

const GOOGLE_JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

export async function GET(req: NextRequest) {
  const appUrl = process.env.APP_URL ?? "http://localhost:3000";
  const fail = (reason: string) => NextResponse.redirect(new URL(`/login?error=${reason}`, appUrl));

  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const jar = await cookies();
  const expected = jar.get("cq_oauth_state")?.value;
  jar.delete("cq_oauth_state");
  if (!code || !state || !expected || state !== expected) return fail("google_state");

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID ?? "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      redirect_uri: `${appUrl}/api/auth/google/callback`,
      grant_type: "authorization_code",
    }),
  });
  if (!tokenRes.ok) return fail("google_token");
  const { id_token } = (await tokenRes.json()) as { id_token?: string };
  if (!id_token) return fail("google_token");

  try {
    const { payload } = await jwtVerify(id_token, GOOGLE_JWKS, {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    if (!payload.email || payload.email_verified !== true) return fail("google_email");
    const name = String(payload.name ?? String(payload.email).split("@")[0]);
    const res = await db.execute<{ id: string }>(
      sql`select auth_upsert_google_user(${String(payload.email)}, ${name}, ${payload.sub!}, ${String(payload.picture ?? "")}) as id`,
    );
    await createSession(res.rows[0].id, name);
  } catch {
    return fail("google_verify");
  }
  return NextResponse.redirect(new URL(await afterSignInPath(), appUrl));
}
