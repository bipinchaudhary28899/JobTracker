import { authed, fromAction } from "@/lib/api";
import { deleteActivity } from "@/lib/actions";

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return authed(req, async () => fromAction(await deleteActivity(id)));
}
