import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { db, withUser } from "@/db";
import { agentEvents, agentKeys } from "@/db/schema";
import { featureAccess } from "@/lib/billing";
import { hasCurrentConsent } from "@/lib/privacy";

// Keys for AI agents (the MCP connector at /api/mcp).
// - A key is 256 random bits ("jt_" + base64url). Only sha256(key) is stored.
// - Scopes: "read" (always) and optionally "write". No scope can delete data, manage keys,
//   or read saved portal passwords: the connector simply has no tools for those.
// - Keys made in Settings ("manual") last 30-365 days. Keys Claude gets through OAuth last a
//   day and are renewed with a refresh token (90 days), so a leaked access token dies quickly.
// Session tokens (web cookie / mobile app) and agent keys are different formats and never
// accepted in each other's place.

export type Scope = "read" | "write";
export type AgentAuth = { keyId: string; userId: string; name: string; scopes: Scope[] };

export const KEY_PREFIX = "jt_";
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const secret = () => KEY_PREFIX + randomBytes(32).toString("base64url");

export const ACCESS_TOKEN_TTL_S = 24 * 60 * 60;
export const REFRESH_TOKEN_TTL_S = 90 * 24 * 60 * 60;

/** Creates a key and returns it once. Only its hash is kept. */
export async function createAgentKey(
  userId: string,
  opts: { name: string; scopes: Scope[]; expiresInSeconds: number; source?: "manual" | "oauth"; clientId?: string; withRefresh?: boolean },
) {
  const key = secret();
  const refresh = opts.withRefresh ? secret() : null;
  const scopes = [...new Set<Scope>(["read", ...opts.scopes])];
  const [row] = await withUser(userId, (tx) =>
    tx.insert(agentKeys).values({
      name: opts.name.slice(0, 80),
      prefix: key.slice(0, 10),
      keyHash: sha256(key),
      scopes,
      source: opts.source ?? "manual",
      clientId: opts.clientId ?? null,
      refreshHash: refresh ? sha256(refresh) : null,
      refreshExpiresAt: refresh ? new Date(Date.now() + REFRESH_TOKEN_TTL_S * 1000) : null,
      expiresAt: new Date(Date.now() + opts.expiresInSeconds * 1000),
    }).returning({ id: agentKeys.id, expiresAt: agentKeys.expiresAt }),
  );
  return { id: row.id, key, refreshToken: refresh, scopes, expiresAt: row.expiresAt };
}

/** Swaps a refresh token for a fresh access token (and a new refresh token). One use each. */
export async function refreshAgentKey(refreshToken: string, clientId: string) {
  if (!refreshToken.startsWith(KEY_PREFIX)) return null;
  const found = await db.execute<{ id: string; user_id: string; client_id: string | null; scopes: Scope[]; refresh_expires_at: Date | null; revoked_at: Date | null }>(
    sql`select * from agent_key_by_refresh(${sha256(refreshToken)})`,
  );
  const k = found.rows[0];
  if (!k || k.revoked_at || k.client_id !== clientId || !k.refresh_expires_at || new Date(k.refresh_expires_at) < new Date()) return null;
  const key = secret();
  const refresh = secret();
  const expiresAt = new Date(Date.now() + ACCESS_TOKEN_TTL_S * 1000);
  const updated = await withUser(k.user_id, (tx) =>
    tx.update(agentKeys)
      .set({
        keyHash: sha256(key), prefix: key.slice(0, 10), refreshHash: sha256(refresh), expiresAt,
        refreshExpiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_S * 1000),
      })
      // Matching the old hash makes the swap single-use even if two refreshes race.
      .where(and(eq(agentKeys.id, k.id), eq(agentKeys.refreshHash, sha256(refreshToken)), isNull(agentKeys.revokedAt)))
      .returning({ id: agentKeys.id }),
  );
  if (!updated.length) return null;
  return { key, refreshToken: refresh, scopes: k.scopes, expiresAt };
}

/** The agent behind a Bearer key, or null (unknown, revoked or expired). */
/**
 * The key's owner, or null for a missing / expired / revoked key, "consent_required" while the
 * owner hasn't agreed to the current privacy notice (agents get nothing until they do), or
 * "premium_required" when an admin has made AI connections a Premium feature and the owner is on Free.
 */
export async function verifyAgentKey(req: Request): Promise<AgentAuth | null | "consent_required" | "premium_required"> {
  const token = req.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token?.startsWith(KEY_PREFIX) || token.length > 200) return null;
  const found = await db.execute<{ id: string; user_id: string; name: string; scopes: Scope[]; expires_at: Date; revoked_at: Date | null; last_used_at: Date | null }>(
    sql`select * from agent_key_lookup(${sha256(token)})`,
  );
  const k = found.rows[0];
  if (!k || k.revoked_at || new Date(k.expires_at) < new Date()) return null;
  // The account may have been deleted since (keys cascade, but be strict anyway).
  const exists = await withUser(k.user_id, (tx) =>
    tx.execute<{ v: string | null }>(sql`select privacy_notice_version as v from users where id = app_user_id()`),
  );
  if (!exists.rows.length) return null;
  if (!hasCurrentConsent(exists.rows[0].v)) return "consent_required";
  if (!(await featureAccess(k.user_id, "ai_connections")).allowed) return "premium_required";
  // "Last used" to the minute is plenty; don't write on every call.
  if (!k.last_used_at || Date.now() - new Date(k.last_used_at).getTime() > 60_000) {
    await withUser(k.user_id, (tx) => tx.update(agentKeys).set({ lastUsedAt: new Date() }).where(eq(agentKeys.id, k.id)));
  }
  return { keyId: k.id, userId: k.user_id, name: k.name, scopes: k.scopes };
}

export async function listAgentKeys(userId: string) {
  return withUser(userId, (tx) =>
    tx.select({
      id: agentKeys.id, name: agentKeys.name, prefix: agentKeys.prefix, scopes: agentKeys.scopes, source: agentKeys.source,
      createdAt: agentKeys.createdAt, expiresAt: agentKeys.expiresAt, refreshExpiresAt: agentKeys.refreshExpiresAt,
      lastUsedAt: agentKeys.lastUsedAt, revokedAt: agentKeys.revokedAt,
    }).from(agentKeys).orderBy(desc(agentKeys.createdAt)),
  );
}

export async function revokeAgentKey(userId: string, id: string) {
  const r = await withUser(userId, (tx) =>
    tx.update(agentKeys).set({ revokedAt: new Date(), refreshHash: null })
      .where(and(eq(agentKeys.id, id), isNull(agentKeys.revokedAt))).returning({ id: agentKeys.id }),
  );
  return r.length > 0;
}

export async function logAgentEvent(agent: AgentAuth, tool: string, summary: string) {
  await withUser(agent.userId, (tx) =>
    tx.insert(agentEvents).values({ keyId: agent.keyId, agent: agent.name, tool, summary: summary.slice(0, 300) }),
  );
}

export async function listAgentEvents(userId: string, limit = 30) {
  return withUser(userId, (tx) =>
    tx.select({ id: agentEvents.id, agent: agentEvents.agent, tool: agentEvents.tool, summary: agentEvents.summary, createdAt: agentEvents.createdAt })
      .from(agentEvents).orderBy(desc(agentEvents.createdAt)).limit(limit),
  );
}

/** Writes by one key in the last minute (a simple brake on a runaway agent). */
export async function recentWrites(agent: AgentAuth) {
  const r = await withUser(agent.userId, (tx) =>
    tx.execute<{ n: number }>(sql`select count(*)::int as n from agent_events where key_id = ${agent.keyId} and created_at > now() - interval '1 minute'`),
  );
  return r.rows[0]?.n ?? 0;
}

/** Public base URL (APP_URL in production, else the request's own origin). */
export function baseUrl(req: Request) {
  return (process.env.APP_URL || new URL(req.url).origin).replace(/\/+$/, "");
}
