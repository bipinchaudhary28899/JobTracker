import { authed, fromAction, readJson, toFormData } from "@/lib/api";
import { deletePortal, savePortal } from "@/lib/actions";

type Ctx = { params: Promise<{ id: string }> };

/** Edits a portal: `{ name, url?, category, notes? }`. */
export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  return authed(req, async () => fromAction(await savePortal(id, toFormData(await readJson(req)))));
}

export async function DELETE(req: Request, { params }: Ctx) {
  const { id } = await params;
  return authed(req, async () => fromAction(await deletePortal(id)));
}
