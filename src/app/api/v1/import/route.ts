import { authed, json, readJson } from "@/lib/api";
import { parseCsvRows } from "@/lib/csv";
import { importApplicationsCsv } from "@/lib/inbox-actions";
import { autoMap } from "@/lib/import-map";

/**
 * Imports applications from CSV text: `{ csv, mapping? }`. Without a mapping, columns are matched
 * by their headers the same way the web import dialog suggests.
 */
export async function POST(req: Request) {
  return authed(req, async () => {
    const body = await readJson(req);
    const csv = typeof body.csv === "string" ? body.csv : "";
    if (!csv.trim()) return json({ ok: false, error: "The file is empty." }, 400);
    const headers = parseCsvRows(csv)[0] ?? [];
    const mapping = body.mapping && typeof body.mapping === "object" ? (body.mapping as Record<string, string>) : autoMap(headers);
    const r = await importApplicationsCsv(csv, mapping);
    return json(r, r.ok ? 200 : 400);
  });
}
