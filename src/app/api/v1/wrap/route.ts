import { authed, json, noStoreJson } from "@/lib/api";
import { getProfile } from "@/lib/data";
import { wrapYear } from "@/lib/wrap";
import { wrapLinkToken } from "@/lib/wrap-link";

/** A short-lived link to the student's own year wrap, for the app to open in the phone's browser: `{ year, path }`. */
export async function POST(req: Request) {
  return authed(req, async (userId) => {
    const year = wrapYear((await getProfile(userId)).today);
    if (!year) return json({ error: "The year wrap is up from 25 to 31 December." }, 404);
    return noStoreJson({ year, path: `/w/${await wrapLinkToken(userId)}` });
  });
}
