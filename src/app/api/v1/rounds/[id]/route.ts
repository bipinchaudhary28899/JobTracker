import { authed, fromAction, json, readJson, toFormData } from "@/lib/api";
import { deleteInterviewRound, saveInterviewRound } from "@/lib/actions";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  return authed(req, async () => {
    const body = await readJson(req);
    if (typeof body.applicationId !== "string") return json({ error: "applicationId is required" }, 422);
    return fromAction(await saveInterviewRound(id, body.applicationId, toFormData(body)));
  });
}

export async function DELETE(req: Request, { params }: Ctx) {
  const { id } = await params;
  return authed(req, async () => fromAction(await deleteInterviewRound(id)));
}
