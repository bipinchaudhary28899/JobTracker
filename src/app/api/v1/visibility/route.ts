import { authed, fromAction, readJson } from "@/lib/api";
import { saveCountsAction } from "@/lib/visibility-actions";

/**
 * Saves how often people found the student on LinkedIn or Naukri, as read on one day.
 * Body: `{ day: "2026-01-31", values: { linkedin_profile_viewers: 120 } }`. The keys come with the
 * platform cards of GET /analytics, and null removes that day's number.
 */
export async function PUT(req: Request) {
  return authed(req, async () => {
    const body = (await readJson(req)) ?? {}; // `null` is valid JSON
    return fromAction(await saveCountsAction(body.day as string, body.values as Record<string, string | number | null>));
  });
}
