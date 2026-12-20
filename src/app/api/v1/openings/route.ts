import { authed, json } from "@/lib/api";
import { listOpenings, openingCounts } from "@/lib/openings";

/** Roles found on watched company boards. `?status=new|saved|applied|dismissed` (default new). */
export async function GET(req: Request) {
  return authed(req, async (userId) => {
    const status = new URL(req.url).searchParams.get("status") ?? "new";
    const [openings, counts] = await Promise.all([listOpenings(userId, { status, limit: 300 }), openingCounts(userId)]);
    return json({ openings, counts });
  });
}
