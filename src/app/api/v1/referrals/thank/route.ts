import { authed, json, readJson } from "@/lib/api";
import { markThanked } from "@/lib/referrals";

/** `{ ids: [...] }`: you thanked these people (someone else referred you for the job). */
export async function POST(req: Request) {
  return authed(req, async (userId) => {
    const body = await readJson(req);
    const ids = Array.isArray(body.ids) ? body.ids.filter((x: unknown): x is string => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x)) : [];
    if (!ids.length) return json({ error: "Send { ids: [...] }." }, 422);
    await markThanked(userId, ids.slice(0, 50));
    return json({ ok: true });
  });
}
