import { authed, json } from "@/lib/api";
import { resumesPage } from "@/lib/resume-lab";

/**
 * The Resumes page's data: every resume with a text, the jobs to match one to, and which text got callbacks.
 * `?versions=1` adds the versions of one resume (`&resume=<id>`, or the one most worth looking at).
 */
export async function GET(req: Request) {
  return authed(req, async (userId) => {
    const sp = new URL(req.url).searchParams;
    return json(await resumesPage(userId, { resume: sp.get("resume"), versions: sp.get("versions") === "1" }));
  });
}
