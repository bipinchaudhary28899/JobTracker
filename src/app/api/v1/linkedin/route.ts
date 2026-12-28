import { authed, json } from "@/lib/api";
import { getLinkedin } from "@/lib/linkedin-server";

/** Everything on the LinkedIn posts page: `{ today, posts, drafts, report }` (types in src/lib/linkedin.ts). */
export async function GET(req: Request) {
  return authed(req, async (userId) => json(await getLinkedin(userId)));
}
