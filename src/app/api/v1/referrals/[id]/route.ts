import { authed, json, readJson } from "@/lib/api";
import { deleteReferral, updateReferral } from "@/lib/referrals";

type Ctx = { params: Promise<{ id: string }> };
const UUID = /^[0-9a-f-]{36}$/i;

/** `{ status?: asked | referred | declined | no_reply | thanked, referralLink?, notes? }` */
export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  if (!UUID.test(id)) return json({ error: "Invalid referral." }, 404);
  return authed(req, async (userId) => {
    try {
      await updateReferral(userId, id, await readJson(req));
      return json({ ok: true });
    } catch (err) {
      return json({ error: err instanceof Error ? err.message : "Couldn't update the referral." }, 422);
    }
  });
}

export async function DELETE(req: Request, { params }: Ctx) {
  const { id } = await params;
  if (!UUID.test(id)) return json({ error: "Invalid referral." }, 404);
  return authed(req, async (userId) => {
    await deleteReferral(userId, id);
    return json({ ok: true });
  });
}
