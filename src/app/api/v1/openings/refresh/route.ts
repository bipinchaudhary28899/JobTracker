import { authed, json, readJson } from "@/lib/api";
import { runCheck } from "@/lib/openings-check";

// Reading ~100 career sites takes a while; give the function room.
export const maxDuration = 300;

/** Checks every watched company's site. While `left` isn't 0, call again with `{ since: startedAt }` to finish. */
export async function POST(req: Request) {
  return authed(req, async (userId) => {
    const r = await runCheck(userId, await readJson(req));
    return json(r.data, r.status);
  });
}
