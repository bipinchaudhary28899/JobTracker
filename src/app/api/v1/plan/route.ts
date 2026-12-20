import { authed, json, readJson } from "@/lib/api";
import { requestUpgrade } from "@/lib/billing-actions";
import { planOverview } from "@/lib/billing";

/** The student's plan and which features are Premium. */
export async function GET(req: Request) {
  return authed(req, async (userId) => json({ plan: await planOverview(userId) }));
}

/** Request Premium: `{ feature?: string, note?: string }`. */
export async function POST(req: Request) {
  return authed(req, async () => {
    const body = await readJson(req);
    const r = await requestUpgrade(typeof body.feature === "string" ? body.feature : null, typeof body.note === "string" ? body.note : "");
    return json(r ?? { ok: true }, r?.error ? 400 : 200);
  });
}
