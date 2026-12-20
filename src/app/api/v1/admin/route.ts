import { authed, json, readJson } from "@/lib/api";
import { resolveUpgradeRequest, setUserPlan, updateBillingSettings, updatePrivacyRequest } from "@/lib/admin-actions";
import { getAdminData, isAdmin } from "@/lib/admin";
import { getProfile } from "@/lib/data";
import { PREMIUM_CANDIDATES } from "@/lib/features";

/** The admin console's data (404 for anyone who isn't an admin). `?q=` searches accounts. */
export async function GET(req: Request) {
  return authed(req, async (userId) => {
    if (!(await isAdmin(userId))) return json({ error: "Not found" }, 404);
    const p = await getProfile(userId);
    const data = await getAdminData(userId, p.timezone, new URL(req.url).searchParams.get("q") ?? "");
    return json({ ...data, features: PREMIUM_CANDIDATES });
  });
}

/**
 * `{ action: "set_plan", userId, plan }` · `{ action: "resolve_upgrade", id, grant }` ·
 * `{ action: "billing", paymentsEnabled, premiumFeatures }` · `{ action: "privacy_request", id, status, response }`
 */
export async function POST(req: Request) {
  return authed(req, async (userId) => {
    if (!(await isAdmin(userId))) return json({ error: "Not found" }, 404);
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
