import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { getResumePdf } from "@/lib/resumes";

/** Downloads a resume's PDF (signed-in owner only; row-level security enforces it too). */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { userId } = await requireUser();
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return new Response("Not found", { status: 404 });
  const file = await getResumePdf(userId, id);
  if (!file) return new Response("Not found", { status: 404 });
  const inline = new URL(req.url).searchParams.get("view") === "1";
  return new Response(new Uint8Array(file.pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${file.name}.pdf"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
