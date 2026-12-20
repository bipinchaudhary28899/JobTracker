import { authed, json, readJson, toFormData } from "@/lib/api";
import { getProfile } from "@/lib/data";
import { saveNominee } from "@/lib/privacy-actions";
import { getPrivacyOverview } from "@/lib/privacy-server";

/** Consent record, nominee and the recent sign-in log. */
export async function GET(req: Request) {
  return authed(req, async (userId) => {
    const p = await getProfile(userId);
    const o = await getPrivacyOverview(userId, p.timezone);
    return json({ privacy: { email: o.email, consentAt: o.consentAt, nomineeName: o.nomineeName, nomineeEmail: o.nomineeEmail, recent: o.recent } });
  }, { withoutConsent: true });
}

/** Saves the nominee: `{ nomineeName, nomineeEmail }` (both empty removes it). */
export async function PUT(req: Request) {
  return authed(req, async () => {
    const r = await saveNominee(undefined, toFormData(await readJson(req)));
    if (r?.fieldErrors || r?.error) return json({ ok: false, error: r.error ?? "Please fix the highlighted fields.", fieldErrors: r.fieldErrors }, 422);
    return json({ ok: true });
  });
}
