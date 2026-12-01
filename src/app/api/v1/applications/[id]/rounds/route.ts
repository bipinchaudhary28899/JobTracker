import { authed, fromAction, readJson, toFormData } from "@/lib/api";
import { saveInterviewRound } from "@/lib/actions";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return authed(req, async () => fromAction(await saveInterviewRound(null, id, toFormData(await readJson(req)))));
}
