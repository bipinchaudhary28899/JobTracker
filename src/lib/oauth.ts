import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { db, withUser } from "@/db";
import type { Scope } from "@/lib/agent-auth";

// OAuth 2.1 for the MCP connector, the way Claude connects to remote servers:
// dynamic client registration (public clients), authorization code + PKCE (S256 only),
// one-time codes that expire in 5 minutes, exact redirect-URI matching. Codes and tokens
// are stored only as SHA-256 hashes.

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const b64urlSha256 = (s: string) => createHash("sha256").update(s).digest("base64url");

export type OAuthClient = { client_id: string; client_name: string; redirect_uris: string[] };

/** https anywhere, or http on the loopback interface (desktop apps' local callback). No fragments. */
export function isAllowedRedirect(uri: string) {
  try {
    const u = new URL(uri);
    if (u.hash) return false;
    if (u.protocol === "https:") return true;
    return u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  } catch {
    return false;
  }
}

export async function registerClient(input: { client_name?: unknown; redirect_uris?: unknown }) {
  const name = (typeof input.client_name === "string" ? input.client_name.trim() : "") || "AI agent";
  const uris = Array.isArray(input.redirect_uris) ? input.redirect_uris.filter((u): u is string => typeof u === "string") : [];
  if (!uris.length || uris.length > 10) return { error: "redirect_uris must list 1-10 URIs" } as const;
  const bad = uris.find((u) => u.length > 2000 || !isAllowedRedirect(u));
  if (bad) return { error: `redirect_uri not allowed: ${bad.slice(0, 200)}` } as const;
  const client: OAuthClient = { client_id: "jtc_" + randomBytes(16).toString("base64url"), client_name: name.slice(0, 100), redirect_uris: uris };
  await db.execute(sql`
    insert into oauth_clients (client_id, client_name, redirect_uris)
    values (${client.client_id}, ${client.client_name}, ${sql`array[${sql.join(uris.map((u) => sql`${u}`), sql`, `)}]::text[]`})`);
  return { client } as const;
}

export async function getClient(clientId: string | null | undefined): Promise<OAuthClient | null> {
  if (!clientId || clientId.length > 100) return null;
  const r = await db.execute<OAuthClient>(sql`select client_id, client_name, redirect_uris from oauth_clients where client_id = ${clientId}`);
  return r.rows[0] ?? null;
}

/** Scopes from a space-separated request; read is always included. No scope asked → both. */
export function parseScopes(scope: string | null | undefined): Scope[] {
  const asked = (scope ?? "").split(/\s+/).filter(Boolean);
  if (!asked.length) return ["read", "write"];
  return asked.includes("write") ? ["read", "write"] : ["read"];
}

export async function createAuthorizationCode(
  userId: string,
  opts: { clientId: string; redirectUri: string; codeChallenge: string; scopes: Scope[] },
) {
  const code = randomBytes(32).toString("base64url");
  await withUser(userId, (tx) =>
    tx.execute(sql`
      insert into oauth_codes (code_hash, client_id, redirect_uri, code_challenge, scopes, expires_at)
      values (${sha256(code)}, ${opts.clientId}, ${opts.redirectUri}, ${opts.codeChallenge},
              ${sql`array[${sql.join(opts.scopes.map((s) => sql`${s}`), sql`, `)}]::text[]`}, now() + interval '5 minutes')`),
  );
  return code;
}

/** Redeems a code once and checks PKCE. Returns the student and granted scopes, or null. */
export async function redeemAuthorizationCode(code: string, clientId: string, redirectUri: string, verifier: string) {
  if (!code || !verifier || verifier.length < 43 || verifier.length > 128) return null;
  const r = await db.execute<{ user_id: string; scopes: Scope[]; code_challenge: string }>(
    sql`select * from oauth_redeem_code(${sha256(code)}, ${clientId}, ${redirectUri})`,
  );
  const row = r.rows[0];
  if (!row || b64urlSha256(verifier) !== row.code_challenge) return null;
  return { userId: row.user_id, scopes: row.scopes };
}
