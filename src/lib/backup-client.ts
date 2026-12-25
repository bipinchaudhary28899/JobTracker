// Sends a backup file to the server from the browser: first the data, in one all-or-nothing step, then
// the PDFs of the resumes that don't have theirs yet. The app does the same (mobile/src/backup.ts).
import type { MissingPdf, PdfPart } from "./backup-schema";

type Pdfs = Record<string, string>;
type Answer = { ok?: boolean; error?: string; issues?: string[]; missingPdfs?: MissingPdf[]; missing?: string[] };

/** Splits the PDFs over requests of about 3 MB. Resumes with the same PDF share it. Ones the file doesn't have are left out. */
export function pdfParts(missing: MissingPdf[], pdfs: Pdfs, max = 3_000_000): PdfPart[][] {
  const ids = new Map<string, string[]>();
  for (const m of missing) if (Object.hasOwn(pdfs, m.pdf)) ids.set(m.pdf, [...(ids.get(m.pdf) ?? []), m.id]);
  const parts: PdfPart[][] = [];
  let size = Infinity;
  for (const [pdf, own] of ids) {
    const data = pdfs[pdf];
    if (size + data.length > max) { parts.push([]); size = 0; }
    parts[parts.length - 1].push({ ids: own, data });
    size += data.length;
  }
  return parts;
}

async function send(method: "POST" | "PUT", data: unknown): Promise<Answer> {
  let body = new Blob([JSON.stringify(data)]), type = "application/json";
  if (typeof CompressionStream !== "undefined") {
    body = await new Response(body.stream().pipeThrough(new CompressionStream("gzip"))).blob();
    type = "application/gzip";
  }
  const res = await fetch("/api/backup", { method, headers: { "Content-Type": type }, body });
  const answer = (await res.json().catch(() => ({}))) as Answer;
  return { ...answer, ok: res.ok && !!answer.ok };
}

/** Restores everything but the PDFs, and says which ones will follow. Rejects when the server can't be reached. */
export const sendBackup = ({ resumePdfs = {}, ...rest }: Record<string, unknown> & { resumePdfs?: Pdfs }) =>
  send("POST", { ...rest, pdfNames: Object.keys(resumePdfs) });

/** Sends the PDFs, until one request can't reach the server. Returns the resumes that still don't have theirs, to try again. */
export async function sendPdfs(
  missing: MissingPdf[], pdfs: Pdfs, onProgress: (done: number) => void, put = (part: PdfPart[]) => send("PUT", { pdfs: part }),
) {
  const waiting = new Set(missing.map((m) => m.id));
  for (const part of pdfParts(missing, pdfs)) {
    const answer = await put(part).catch(() => null);
    if (!answer) break;
    if (!answer.ok) continue;
    for (const id of part.flatMap((p) => p.ids)) if (!answer.missing?.includes(id)) waiting.delete(id);
    onProgress(missing.length - waiting.size);
  }
  return missing.filter((m) => waiting.has(m.id));
}
