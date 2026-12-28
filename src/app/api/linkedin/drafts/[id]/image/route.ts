import type { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth/session";
import { draftImageResponse, isId, setDraftImage } from "@/lib/linkedin-server";
import { MAX_IMAGE_BYTES } from "@/lib/linkedin-store";
import { sameOrigin } from "@/lib/same-origin";

type Ctx = { params: Promise<{ id: string }> };

/** A draft's picture (signed-in owner only; row-level security enforces it too). */
export async function GET(_req: Request, { params }: Ctx) {
  const { userId } = await requireUser();
  return draftImageResponse(userId, (await params).id);
}

/** Sets the picture: the request's body is the file. */
export async function PUT(req: NextRequest, { params }: Ctx) {
  const { userId } = await requireUser();
  if (!sameOrigin(req)) return Response.json({ ok: false, error: "Cross-site request blocked." }, { status: 403 });
  const { id } = await params;
  if (!isId(id)) return Response.json({ ok: false, error: "Not found." }, { status: 404 });
  if (Number(req.headers.get("content-length")) > MAX_IMAGE_BYTES) return Response.json({ ok: false, error: "The picture is larger than 3 MB." }, { status: 413 });
  const r = await setDraftImage(userId, id, Buffer.from(await req.arrayBuffer()));
  return Response.json(r, { status: r.ok ? 200 : 422 });
}
