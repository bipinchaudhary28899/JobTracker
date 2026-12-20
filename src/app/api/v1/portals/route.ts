import { authed, fromAction, json, readJson, toFormData } from "@/lib/api";
import { savePortal } from "@/lib/actions";
import { listPortals } from "@/lib/data";

// Passwords are never sent to the mobile app; only whether one is saved.
export async function GET(req: Request) {
  return authed(req, async (userId) => json({ portals: await listPortals(userId) }));
}

/** Adds a portal: `{ name, url?, category, notes? }` (same rules as the web form). */
export async function POST(req: Request) {
  return authed(req, async () => fromAction(await savePortal(null, toFormData(await readJson(req)))));
}
