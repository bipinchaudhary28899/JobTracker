import { authed, json } from "@/lib/api";
import { refreshOpenings } from "@/lib/openings";

/** Checks every watched company board now. */
export async function POST(req: Request) {
  return authed(req, async (userId) => json({ ok: true, ...(await refreshOpenings(userId)) }));
}
