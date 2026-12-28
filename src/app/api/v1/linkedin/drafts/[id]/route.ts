import { authed, json, readJson } from "@/lib/api";
import { isId, removeDraft, updateDraft } from "@/lib/linkedin-server";

type Ctx = { params: Promise<{ id: string }> };

/** Where a draft stands: `{ status?, postUrl? }`. */
export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  if (!isId(id)) return json({ error: "Not found." }, 404);
  return authed(req, async (userId) => {
    const r = await updateDraft(userId, id, await readJson(req));
    return json(r, r.ok ? 200 : 422);
  });
}
export async function DELETE(req: Request, { params }: Ctx) {
  const { id } = await params;
  if (!isId(id)) return json({ error: "Not found." }, 404);
  return authed(req, async (userId) => {
    const r = await removeDraft(userId, id);
    return json(r, r.ok ? 200 : 422);
  });
}
