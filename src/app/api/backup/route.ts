import { gunzipSync } from "node:zlib";
import { revalidatePath } from "next/cache";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireSignedIn, requireUser } from "@/lib/auth/session";
import { addBackupPdfs, backupText, buildBackup, restoreBackup } from "@/lib/backup";
import { backupIssues, BackupSchema, PdfPartSchema } from "@/lib/backup-schema";
import { getProfile } from "@/lib/data";
import { logAccess } from "@/lib/privacy-server";

// Vercel takes at most 4.5 MB per request, and a backup with its PDFs is bigger. So a restore comes in
// pieces: POST has the data (compressed by the website), then PUT the PDFs, a few at a time.
export const maxDuration = 300;
const MAX_BYTES = 50 * 1024 * 1024;
const json = (data: unknown, status = 200) => Response.json(data, { status });

/** Like Next's Server Action check: the Origin's host must be the host the request was sent to. */
function sameOrigin(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (!origin) return req.headers.get("sec-fetch-site") !== "cross-site";
  let host: string;
  try { host = new URL(origin).host; } catch { return false; }
  const allowed = [req.headers.get("x-forwarded-host"), req.headers.get("host")];
  try { if (process.env.APP_URL) allowed.push(new URL(process.env.APP_URL).host); } catch {}
  return allowed.includes(host);
}

/** The JSON that was sent, or the answer to a request that can't be used. */
async function readBody(req: NextRequest): Promise<{ body: unknown } | { refused: Response }> {
  // Cookie-authenticated write: only accept same-origin requests of a type that no plain web form can send.
  if (!sameOrigin(req)) return { refused: json({ ok: false, error: "Cross-site request blocked." }, 403) };
  const type = req.headers.get("content-type") ?? "";
  const zipped = type.startsWith("application/gzip");
  if (!zipped && !type.includes("application/json")) return { refused: json({ ok: false, error: "Send the backup as JSON." }, 415) };
  const tooBig = { refused: json({ ok: false, error: "The backup is too big to restore." }, 413) };
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES) return tooBig;
  try {
    const sent = Buffer.from(await req.arrayBuffer());
    return { body: JSON.parse((zipped ? gunzipSync(sent, { maxOutputLength: MAX_BYTES }) : sent).toString("utf8")) };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ERR_BUFFER_TOO_LARGE") return tooBig;
    return { refused: json({ ok: false, error: "That file isn't valid JSON." }, 400) };
  }
}

/** Downloads everything the student has as JSON (no portal passwords). Sent as it's read: a complete response could be 4.5 MB at most. */
export async function GET() {
  // Always available, even before agreeing to a new privacy notice: it's the student's own data.
  const { userId } = await requireSignedIn();
  const [backup, { today }] = await Promise.all([buildBackup(userId), getProfile(userId)]);
  await logAccess(userId, "data_exported");
  const pieces = backupText(userId, backup), encoder = new TextEncoder();
  const file = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { value, done } = await pieces.next();
      if (done) controller.close();
      else controller.enqueue(encoder.encode(value));
    },
    async cancel() {
      await pieces.return();
    },
  });
  return new Response(file, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="jobtracker-backup-${today}.json"`,
      "Cache-Control": "no-store",
    },
  });
}

/** Restores a backup, replacing the student's data in one transaction. Answers with the resumes whose PDF is still to come. */
export async function POST(req: NextRequest) {
  const { userId } = await requireUser();
  const sent = await readBody(req);
  if ("refused" in sent) return sent.refused;
  const parsed = BackupSchema.safeParse(sent.body);
  if (!parsed.success) return json({ ok: false, error: "That isn't a valid JobTracker backup.", issues: backupIssues(parsed.error) }, 422);
  try {
    const result = await restoreBackup(userId, parsed.data);
    revalidatePath("/", "layout");
    return json({ ok: true, ...result });
  } catch (err) {
    console.error(err);
    return json({ ok: false, error: "The restore failed, so nothing was changed." }, 500);
  }
}

const Pdfs = z.object({ pdfs: z.array(PdfPartSchema).max(1000) });

/** Some of the PDFs a restore is waiting for. Safe to send twice: only resumes without a PDF get one. */
export async function PUT(req: NextRequest) {
  const { userId } = await requireUser();
  const sent = await readBody(req);
  if ("refused" in sent) return sent.refused;
  const parsed = Pdfs.safeParse(sent.body);
  if (!parsed.success) return json({ ok: false, error: "Those aren't PDFs from a backup." }, 422);
  try {
    const missing = await addBackupPdfs(userId, parsed.data.pdfs);
    revalidatePath("/", "layout");
    return json({ ok: true, missing });
  } catch (err) {
    console.error(err);
    return json({ ok: false, error: "Couldn't save those PDFs." }, 500);
  }
}
