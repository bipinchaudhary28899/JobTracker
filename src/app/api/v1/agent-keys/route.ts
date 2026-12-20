import { authed, json, readJson, toFormData } from "@/lib/api";
import { createAgentKeyAction } from "@/lib/agent-actions";
import { agentConnectionsView } from "@/lib/agent-view";
import { getProfile } from "@/lib/data";

// AI connections for the mobile app (session token only; agent keys are never accepted here).
// The app lists, creates and revokes keys. A new key is returned once, for the app to show and copy.
export async function GET(req: Request) {
  return authed(req, async (userId) => {
    const p = await getProfile(userId);
    const site = process.env.APP_URL || new URL(req.url).origin;
    return json(await agentConnectionsView(userId, p.timezone, site));
  });
}

/** Creates a key: `{ name, access: "read" | "write", days: 30 | 90 | 365 }` → `{ ok, key, name, expiresAt }`. */
export async function POST(req: Request) {
  return authed(req, async () => {
    const r = await createAgentKeyAction(toFormData(await readJson(req)));
    return json(r, r.ok ? 200 : 400);
  });
}
