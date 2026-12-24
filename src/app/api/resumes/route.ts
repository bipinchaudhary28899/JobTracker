import { revalidatePath } from "next/cache";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { MAX_PDF_BYTES, saveResume } from "@/lib/resumes";

const json = (data: unknown, status = 200) => Response.json(data, { status });

function sameOrigin(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (!origin) return req.headers.get("sec-fetch-site") !== "cross-site";
  try {
    const host = new URL(origin).host;
    const allowed = [req.headers.get("x-forwarded-host"), req.headers.get("host")];
    if (process.env.APP_URL) allowed.push(new URL(process.env.APP_URL).host);
    return allowed.includes(host);
  } catch {
    return false;
  }
}

/** Uploads a resume from the web (multipart: name, company?, role?, overleafUrl?, pdf file, tex file?). */
export async function POST(req: NextRequest) {
  const { userId } = await requireUser();
  if (!sameOrigin(req)) return json({ ok: false, error: "Cross-site request blocked." }, 403);
  let fd: FormData;
  try {
    fd = await req.formData();
  } catch {
    return json({ ok: false, error: "Send the resume as a form upload." }, 400);
  }
  const file = fd.get("pdf");
  const tex = fd.get("tex");
  if (file instanceof File && file.size > MAX_PDF_BYTES) return json({ ok: false, error: "The PDF is larger than 5 MB." }, 413);
  const text = (k: string) => {
    const v = fd.get(k);
    return typeof v === "string" && v.trim() ? v.trim() : undefined;
  };
  try {
    const id = await saveResume(userId, {
      name: text("name") ?? "",
      company: text("company"),
      role: text("role"),
      overleafUrl: text("overleafUrl"),
      reason: text("reason"),
      texSource: tex instanceof File && tex.size ? await tex.text() : undefined,
    }, file instanceof File && file.size ? Buffer.from(await file.arrayBuffer()) : null);
    revalidatePath("/profile");
    revalidatePath("/resumes");
    return json({ ok: true, id });
  } catch (err) {
    if (err instanceof z.ZodError) return json({ ok: false, error: err.issues[0]?.message ?? "Check the form." }, 422);
    return json({ ok: false, error: err instanceof Error ? err.message : "Upload failed." }, 400);
  }
}
