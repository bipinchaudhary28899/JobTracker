import { authed, json } from "@/lib/api";
import { getLinkedin } from "@/lib/linkedin-server";

/**
 * Everything on the LinkedIn analysis page: `{ today, posts, report }` (types in src/lib/linkedin.ts).
 * `drafts` is always empty: post drafts are no longer shown, but Android 1.12.0 can't open its page without the list.
 */
export async function GET(req: Request) {
  return authed(req, async (userId) => json({ ...(await getLinkedin(userId)), drafts: [] }));
}
