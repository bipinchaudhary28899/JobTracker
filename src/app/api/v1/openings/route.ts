import { authed, json } from "@/lib/api";
import { listScoredOpenings } from "@/lib/opening-scores";
import { openingCounts } from "@/lib/openings";
import { watchSummary } from "@/lib/watchlist";

/** Roles found on watched company boards, best to act on first, each with its match score and advice. `?status=new|saved|applied|dismissed` (default new). */
export async function GET(req: Request) {
  return authed(req, async (userId) => {
    const status = new URL(req.url).searchParams.get("status") ?? "new";
    const [openings, counts, watching] = await Promise.all([listScoredOpenings(userId, { status }), openingCounts(userId), watchSummary(userId)]);
    return json({ openings: openings.map((o) => ({ ...o, facts: undefined })), counts, watching });
  });
}
