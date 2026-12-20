import { authed, fromAction } from "@/lib/api";
import { addTrackPortals } from "@/lib/actions";

/** Adds the suggested portals for the student's career track (skips ones they already have). */
export async function POST(req: Request) {
  return authed(req, async () => fromAction(await addTrackPortals()));
}
