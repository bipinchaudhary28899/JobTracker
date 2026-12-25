import { authed, json, readJson } from "@/lib/api";
import { changeWatchlistAction } from "@/lib/openings-actions";
import { getWatchlist } from "@/lib/watchlist";

/** The companies on offer and which of them the student watches. */
export async function GET(req: Request) {
  return authed(req, async (userId) => json({ companies: await getWatchlist(userId) }));
}

/** `{ add: string[], remove: string[] }`, by company name. */
export async function PATCH(req: Request) {
  return authed(req, async () => {
    const body = await readJson(req);
    const r = await changeWatchlistAction({ add: (body.add ?? []) as string[], remove: (body.remove ?? []) as string[] });
    return json(r, r.ok ? 200 : 400);
  });
}
