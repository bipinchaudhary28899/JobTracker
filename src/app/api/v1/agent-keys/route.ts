import { authed, json } from "@/lib/api";
import { agentConnectionsView } from "@/lib/agent-view";
import { getProfile } from "@/lib/data";

// AI connections for the mobile app (session token only; agent keys are never accepted here).
// Keys are created on the web, where the new key can be copied safely; the app lists and revokes.
export async function GET(req: Request) {
  return authed(req, async (userId) => {
    const p = await getProfile(userId);
    const site = process.env.APP_URL || new URL(req.url).origin;
    return json(await agentConnectionsView(userId, p.timezone, site));
  });
}
