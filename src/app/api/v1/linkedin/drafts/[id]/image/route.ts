import { authed } from "@/lib/api";
import { draftImageResponse } from "@/lib/linkedin-server";

/** A draft's picture. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return authed(req, (userId) => draftImageResponse(userId, id));
}
