"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { featureAccess } from "@/lib/billing";
import { createAuthorizationCode, getClient } from "@/lib/oauth";
import type { Scope } from "@/lib/agent-auth";

// The two buttons on the "Allow <client>?" page. Everything is re-validated here: the page's
// hidden fields are just a convenience. Server actions also reject cross-site posts.

async function checked(formData: FormData) {
  const get = (k: string) => String(formData.get(k) ?? "");
  const client = await getClient(get("client_id"));
  const redirectUri = get("redirect_uri");
  if (!client || !client.redirect_uris.includes(redirectUri)) throw new Error("Invalid authorization request");
  const challenge = get("code_challenge");
  if (!/^[A-Za-z0-9_-]{43,128}$/.test(challenge)) throw new Error("Invalid authorization request");
  return { client, redirectUri, challenge, state: get("state"), write: get("write") === "on" && get("allow_write") === "1" };
}

function back(redirectUri: string, params: Record<string, string>) {
  const url = new URL(redirectUri);
  for (const [k, v] of Object.entries(params)) if (v) url.searchParams.set(k, v);
  return url.toString();
}

export async function approveAuthorization(formData: FormData) {
  const { userId } = await requireUser();
  const r = await checked(formData);
  if (!(await featureAccess(userId, "ai_connections")).allowed)
    redirect(back(r.redirectUri, { error: "access_denied", error_description: "AI connections need JobTracker Premium", state: r.state }));
  const scopes: Scope[] = r.write ? ["read", "write"] : ["read"];
  const code = await createAuthorizationCode(userId, { clientId: r.client.client_id, redirectUri: r.redirectUri, codeChallenge: r.challenge, scopes });
  redirect(back(r.redirectUri, { code, state: r.state }));
}

export async function denyAuthorization(formData: FormData) {
  await requireUser();
  const r = await checked(formData);
  redirect(back(r.redirectUri, { error: "access_denied", error_description: "The user declined", state: r.state }));
}
