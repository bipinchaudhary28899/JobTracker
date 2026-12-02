import { revalidatePath } from "next/cache";
import type { NextRequest } from "next/server";
import { requireSignedIn, requireUser } from "@/lib/auth/session";
import { buildBackup, restoreBackup } from "@/lib/backup";
import { backupIssues, BackupSchema } from "@/lib/backup-schema";
import { getProfile } from "@/lib/data";
import { logAccess } from "@/lib/privacy-server";

const MAX_BYTES = 25 * 1024 * 1024;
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

/** Downloads everything the student has as JSON (no portal passwords). */
export async function GET() {
  // Always available, even before agreeing to a new privacy notice: it's the student's own data.
  const { userId } = await requireSignedIn();
  const [backup, { today }] = await Promise.all([buildBackup(userId), getProfile(userId)]);
  await logAccess(userId, "data_exported");
  return new Response(JSON.stringify(backup, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="jobtracker-backup-${today}.json"`,
      "Cache-Control": "no-store",
    },
  });
}

/** Restores a backup, replacing all of the student's data in one transaction. */
export async function POST(req: NextRequest) {
  const { userId } = await requireUser();
  // Cookie-authenticated write: only accept same-origin JSON requests.
  if (!sameOrigin(req)) return json({ ok: false, error: "Cross-site request blocked." }, 403);
  if (!req.headers.get("content-type")?.includes("application/json")) return json({ ok: false, error: "Send the backup as JSON." }, 415);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES) return json({ ok: false, error: "The backup is larger than 25 MB." }, 413);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, error: "That file isn't valid JSON." }, 400);
  }
  const parsed = BackupSchema.safeParse(body);
  if (!parsed.success) return json({ ok: false, error: "That isn't a valid JobTracker backup.", issues: backupIssues(parsed.error) }, 422);
  try {
    const restored = await restoreBackup(userId, parsed.data);
    revalidatePath("/", "layout");
    return json({ ok: true, restored });
  } catch (err) {
    console.error(err);
    return json({ ok: false, error: "The restore failed, so nothing was changed." }, 500);
  }
}
