import { authed, json } from "@/lib/api";
import { revokeShares } from "@/lib/share";

/** Ends every share link this student has made so far. */
export async function POST(req: Request) {
  return authed(req, async (userId) => {
    await revokeShares(userId);
    return json({ ok: true });
  });
}
