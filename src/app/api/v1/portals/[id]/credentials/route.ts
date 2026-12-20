import { authed, fromAction, json, readJson, toFormData } from "@/lib/api";
import { revealPortalPassword, savePortalCredentials } from "@/lib/actions";

type Ctx = { params: Promise<{ id: string }> };

/** Reveals the saved password (decrypted on the server, sent only over this signed-in request). */
export async function GET(req: Request, { params }: Ctx) {
  const { id } = await params;
  return authed(req, async () => {
    const r = await revealPortalPassword(id);
    return r.ok ? json({ ok: true, password: r.password }) : json(r, 400);
  });
}

/** Saves login details: `{ loginEmail?, loginUsername?, signInMethod?, password?, clearPassword? }`. */
export async function PUT(req: Request, { params }: Ctx) {
  const { id } = await params;
  return authed(req, async () => fromAction(await savePortalCredentials(id, toFormData(await readJson(req)))));
}
