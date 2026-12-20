import { authed, json, readJson, toFormData } from "@/lib/api";
import { sendPrivacyRequest } from "@/lib/privacy-actions";

/** A privacy question, request or grievance: `{ name, email, kind, message }` (same as /privacy). */
export async function POST(req: Request) {
  return authed(req, async () => {
    const r = await sendPrivacyRequest(undefined, toFormData(await readJson(req)));
    if (r?.fieldErrors || r?.error) return json({ ok: false, error: r.error ?? "Please fix the highlighted fields.", fieldErrors: r.fieldErrors }, 422);
    return json({ ok: true, ...(r ?? {}) });
  }, { withoutConsent: true });
}
