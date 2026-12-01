import "server-only";
import { listAgentEvents, listAgentKeys } from "@/lib/agent-auth";

/**
 * The "AI connections" view for one student: connector URL, keys (with state and labels worked
 * out here, in the student's time zone, so web and mobile show the same text) and recent agent
 * changes. Used by Settings and GET /api/v1/agent-keys.
 */
export async function agentConnectionsView(userId: string, timezone: string, site: string) {
  const [keys, events] = await Promise.all([listAgentKeys(userId), listAgentEvents(userId, 20)]);
  const now = new Date();
  const date = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: timezone });
  const ago = (d: Date | null) => {
    if (!d) return "never";
    const mins = Math.round((now.getTime() - d.getTime()) / 60000);
    return mins < 1 ? "just now" : mins < 60 ? `${mins} min ago` : mins < 1440 ? `${Math.round(mins / 60)} h ago` : date(d);
  };
  return {
    connectorUrl: `${site.replace(/\/+$/, "")}/api/mcp`,
    keys: keys.map((k) => {
      // A connected app's access token renews itself; it ends when its refresh token does.
      const end = k.source === "oauth" ? (k.refreshExpiresAt ?? k.expiresAt) : k.expiresAt;
      return {
        id: k.id, name: k.name, prefix: k.prefix, scopes: k.scopes, source: k.source,
        state: (k.revokedAt ? "revoked" : end < now ? "expired" : "active") as "active" | "expired" | "revoked",
        lastUsed: ago(k.lastUsedAt),
        validity: k.source === "oauth" ? `connected until ${date(end)} if unused` : `expires ${date(end)}`,
      };
    }),
    events: events.map((e) => ({ id: e.id, agent: e.agent, summary: e.summary, when: ago(e.createdAt) })),
  };
}
