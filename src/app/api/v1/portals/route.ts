import { authed, json } from "@/lib/api";
import { listPortals } from "@/lib/data";

// Passwords are never sent to the mobile app; only whether one is saved.
export async function GET(req: Request) {
  return authed(req, async (userId) => json({ portals: await listPortals(userId) }));
}
