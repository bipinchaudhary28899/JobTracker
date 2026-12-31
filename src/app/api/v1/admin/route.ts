import { authed, json, readJson } from "@/lib/api";
import { resolveUpgradeRequest, setUserPlan, updateBillingSettings, updatePrivacyRequest } from "@/lib/admin-actions";
import { getAdminData } from "@/lib/admin";
import { getAdminSession } from "@/lib/admin-session";
import { getProfile } from "@/lib/data";
import { PREMIUM_CANDIDATES } from "@/lib/features";

// Besides the app's normal sign-in, these need the admin panel's own one: the token from /admin/login, sent as
// X-JT-Admin. 403 and not 401, which would sign the app out of the account.
const signInFirst = () =>
  json({ error: "The admin panel has its own sign-in now. Use the website, or update the app.", code: "admin_login_required" }, 403);

/** The admin console's data. `?q=` searches accounts. */
export async function GET(req: Request) {
  return authed(req, async () => {
    const admin = await getAdminSession();
    if (!admin) return signInFirst();
    const p = await getProfile(admin.userId);
    const data = await getAdminData(admin.userId, p.timezone, new URL(req.url).searchParams.get("q") ?? "");
    return json({ ...data, features: PREMIUM_CANDIDATES });
  });
}

/**
 * `{ action: "set_plan", userId, plan }` · `{ action: "resolve_upgrade", id, grant }` ·
 * `{ action: "billing", paymentsEnabled, premiumFeatures }` · `{ action: "privacy_request", id, status, response }`
 */
export async function POST(req: Request) {
  return authed(req, async () => {
    if (!(await getAdminSession())) return signInFirst();
    const b = await readJson(req);
    let r: unknown;
    switch (b.action) {
      case "set_plan": r = await setUserPlan(String(b.userId ?? ""), String(b.plan ?? "")); break;
      case "resolve_upgrade": r = await resolveUpgradeRequest(String(b.id ?? ""), b.grant === true); break;
      case "billing": r = await updateBillingSettings({ paymentsEnabled: b.paymentsEnabled === true, premiumFeatures: Array.isArray(b.premiumFeatures) ? b.premiumFeatures.map(String) : [] }); break;
      case "privacy_request": r = await updatePrivacyRequest({ id: String(b.id ?? ""), status: String(b.status ?? ""), response: String(b.response ?? "") }); break;
      default: return json({ ok: false, error: "Unknown action." }, 400);
    }
    const res = (r ?? { ok: true }) as { ok?: boolean; error?: string };
    return json(res, res.error ? 400 : 200);
  });
}
