import { authed, json, readJson } from "@/lib/api";
import { createReferPage, revokeReferPages } from "@/lib/referrals";

const site = (req: Request) => (process.env.APP_URL || new URL(req.url).origin).replace(/\/+$/, "");

/** Makes a public "Refer me" page: `{ applicationIds? }` (default: all open applications) → `{ url }`. */
export async function POST(req: Request) {
  return authed(req, async (userId) => {
    const b = await readJson(req);
    const ids = Array.isArray(b.applicationIds) ? b.applicationIds.filter((x: unknown): x is string => typeof x === "string").slice(0, 60) : undefined;
    const id = await createReferPage(userId, ids);
    return json({ ok: true, id, url: `${site(req)}/r/${id}` });
  });
}

/** Turns off every "Refer me" page. */
export async function DELETE(req: Request) {
  return authed(req, async (userId) => {
    await revokeReferPages(userId);
    return json({ ok: true });
  });
}
