import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { connection, NextResponse } from "next/server";

// Starts the Google OAuth (authorization code) flow.
export async function GET() {
  // A fresh state per request: never prerender this route.
  await connection();
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const appUrl = process.env.APP_URL ?? "http://localhost:3000";
  if (!clientId) {
    return NextResponse.redirect(new URL("/login?error=google_not_configured", appUrl));
  }
  const state = randomBytes(16).toString("hex");
  (await cookies()).set("cq_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${appUrl}/api/auth/google/callback`,
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  });
  return NextResponse.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
}
