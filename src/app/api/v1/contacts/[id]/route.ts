import { authed, json, readJson } from "@/lib/api";
import { deleteContact, saveContact } from "@/lib/contacts";

type Ctx = { params: Promise<{ id: string }> };
const UUID = /^[0-9a-f-]{36}$/i;

/** Changes the fields given (same fields as POST /contacts). */
export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  if (!UUID.test(id)) return json({ error: "Invalid contact." }, 404);
  return authed(req, async (userId) => {
    try {
      await saveContact(userId, id, await readJson(req));
      return json({ ok: true });
    } catch (err) {
      return json({ error: err instanceof Error ? err.message : "Couldn't save the contact." }, 422);
    }
  });
}

export async function DELETE(req: Request, { params }: Ctx) {
  const { id } = await params;
  if (!UUID.test(id)) return json({ error: "Invalid contact." }, 404);
  return authed(req, async (userId) => {
    await deleteContact(userId, id);
    return json({ ok: true });
  });
}
