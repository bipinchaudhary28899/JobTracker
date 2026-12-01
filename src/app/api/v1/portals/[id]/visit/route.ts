import { authed, fromAction } from "@/lib/api";
import { recordPortalVisit } from "@/lib/actions";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return authed(req, async () => fromAction(await recordPortalVisit(id)));
}
