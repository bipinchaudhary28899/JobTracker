import { authed, json, readJson } from "@/lib/api";
import { recordConsent } from "@/lib/privacy-server";

/** The app's "I agree" on its privacy screen: body { agree: true }. */
export async function POST(req: Request) {
  return authed(req, async (userId) => {
    const body = await readJson(req);
    if (body.agree !== true) return json({ error: "Tick the box to agree to the privacy notice." }, 422);
    await recordConsent(userId);
    return json({ ok: true });
  }, { withoutConsent: true });
}
