"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Loader2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { BrandIcon } from "@/components/brand-icons";
import { NativeSelect } from "@/components/native-select";
import { useQuickActions } from "@/components/quick-actions";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { parseCsvRows } from "@/lib/csv";
import {
  autoMap, IMPORT_FIELDS, MAX_IMPORT_ROWS, normalizeRow, type ColumnMapping, type ImportField,
} from "@/lib/import-map";
import { importApplicationsCsv } from "@/lib/inbox-actions";
import type { ImportResult } from "@/lib/importer";
import { cn } from "@/lib/utils";
import { safe } from "@/lib/safe-call";

const MAX_BYTES = 1_000_000;
/** Always listed in the column picker; the rest show when auto-detected or on "Show all fields". */
const COMMON: ImportField[] = ["company", "title", "status", "dateApplied", "platform", "jobUrl", "location", "nextFollowUp", "notes"];

type Parsed = { name: string; text: string; headers: string[]; rows: Record<string, string>[] };

export function ImportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { track } = useQuickActions();
  const [file, setFile] = useState<Parsed | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping>({});
  const [listed, setListed] = useState<Set<ImportField>>(new Set(COMMON));
  const [result, setResult] = useState<Extract<ImportResult, { ok: true }> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  const reset = () => { setFile(null); setMapping({}); setListed(new Set(COMMON)); setResult(null); setError(null); };

  async function load(f: File) {
    setError(null);
    if (f.size > MAX_BYTES) return setError("That file is larger than 1 MB. Split it and import it in parts.");
    if (!/\.(csv|txt)$/i.test(f.name) && !f.type.includes("csv") && !f.type.startsWith("text/"))
      return setError("Choose a .csv file. In Excel, Numbers or Google Sheets use File → Export / Download → CSV.");
    const text = await f.text();
    const [header, ...body] = parseCsvRows(text);
    if (!header || !body.length) return setError("The file needs a header row and at least one row of data.");
    if (body.length > MAX_IMPORT_ROWS) return setError(`That's ${body.length} rows. Import at most ${MAX_IMPORT_ROWS} at a time.`);
    const headers = header.map((h, i) => h.trim() || `Column ${i + 1}`);
    const rows = body.map((r) => Object.fromEntries(headers.map((h, i) => [h, (r[i] ?? "").trim()])));
    setFile({ name: f.name, text: [headers, ...body].map((r) => r.map(csvField).join(",")).join("\n"), headers, rows });
    const auto = autoMap(headers);
    setMapping(auto);
    setListed(new Set([...COMMON, ...(Object.keys(auto) as ImportField[])]));
  }

  const checked = useMemo(
    () => (file ? file.rows.map((r, i) => normalizeRow(r, mapping, i + 2, { track: track.key })) : []),
    [file, mapping, track.key],
  );
  const ready = checked.filter((c) => c.row).length;
  const failed = checked.filter((c) => !c.row);
  const warned = checked.filter((c) => c.row && c.warnings.length);
  const missingRequired = IMPORT_FIELDS.filter((f) => "required" in f && f.required && !mapping[f.key]);

  const submit = () =>
    start(async () => {
      if (!file) return;
      const res = await safe(importApplicationsCsv(file.text, mapping));
      if (!res.ok) { toast.error(res.error); setError(res.error); return; }
      setResult(res);
      toast.success(`Imported ${res.imported} ${res.imported === 1 ? "application" : "applications"}`);
    });

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) reset(); onOpenChange(o); }}>
      <DialogContent className="max-h-[92dvh] gap-0 overflow-y-auto p-0 sm:max-w-3xl">
        <DialogHeader className="border-b border-border p-5">
          <DialogTitle>Import applications from CSV</DialogTitle>
          <DialogDescription>
            Bring in a spreadsheet tracker. Rows that match an application you already have (same company, title,
            date applied and job URL) are skipped, so importing twice is safe.
          </DialogDescription>
        </DialogHeader>

        {result ? (
          <div className="space-y-4 p-5">
            <div className="flex items-start gap-3 rounded-lg border border-primary/30 bg-primary/5 p-4">
              <CheckCircle2 className="mt-0.5 size-5 text-primary" />
              <div className="text-sm">
                <p className="font-medium">Imported {result.imported} {result.imported === 1 ? "application" : "applications"}.</p>
                <p className="text-muted-foreground">
                  {result.duplicates} duplicate{result.duplicates === 1 ? "" : "s"} skipped · {result.failed.length} row{result.failed.length === 1 ? "" : "s"} with errors
                  {result.portalsCreated ? ` · ${result.portalsCreated} new portal${result.portalsCreated === 1 ? "" : "s"} added` : ""}.
                  Status history and your heatmap use each row&apos;s real dates.
                </p>
              </div>
            </div>
            {result.failed.length > 0 && <Problems title="Rows not imported" items={result.failed.map((f) => ({ line: f.line, text: f.errors.join(" ") }))} tone="error" />}
            <DialogFooter>
              <Button variant="outline" onClick={reset}>Import another file</Button>
              <Button onClick={() => { reset(); onOpenChange(false); }}>Done</Button>
            </DialogFooter>
          </div>
        ) : !file ? (
          <div className="space-y-4 p-5">
            <div
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => { e.preventDefault(); setDragging(false); const f = e.dataTransfer.files[0]; if (f) void load(f); }}
              className={cn(
                "flex flex-col items-center rounded-xl border border-dashed border-border px-6 py-12 text-center transition-colors",
                dragging && "border-primary/60 bg-primary/5",
              )}
            >
              <span className="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/25">
                <BrandIcon name="upload" className="size-6" dot={false} />
              </span>
              <p className="mt-3 font-medium">Drop a CSV file here</p>
              <p className="mt-1 text-sm text-muted-foreground">Up to {MAX_IMPORT_ROWS} rows and 1 MB. Columns are matched automatically; you can change them next.</p>
              <Button className="mt-4" variant="outline" onClick={() => input.current?.click()}>
                <FileSpreadsheet /> Choose file
              </Button>
              <input
                ref={input}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                aria-label="CSV file"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) void load(f); e.target.value = ""; }}
              />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <p className="text-xs text-muted-foreground">
              Not sure about the format?{" "}
              <a href="/api/export/template" download className="text-primary hover:underline">Download the CSV template</a>. Only
              Company and Job title are required. Dates work as YYYY-MM-DD, DD/MM/YYYY or &ldquo;3 Nov 2026&rdquo;.
            </p>
          </div>
        ) : (
          <div className="space-y-5 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <p className="flex items-center gap-2">
                <FileSpreadsheet className="size-4 text-muted-foreground" />
                <span className="font-medium">{file.name}</span>
                <span className="text-muted-foreground">· {file.rows.length} rows · {file.headers.length} columns</span>
              </p>
              <Button variant="ghost" size="sm" onClick={reset}>Choose another file</Button>
            </div>

            <section>
              <h3 className="text-sm font-semibold">Columns</h3>
              <p className="text-xs text-muted-foreground">Which column in your file holds each field. Leave a field on &ldquo;Not in file&rdquo; to skip it.</p>
              <div className="mt-3 grid gap-x-4 gap-y-2.5 sm:grid-cols-2">
                {IMPORT_FIELDS.filter((f) => listed.has(f.key)).map((f) => (
                  <label key={f.key} className="flex items-center gap-2 text-sm">
                    <span className="w-36 shrink-0 text-muted-foreground">
                      {f.label}{"required" in f && f.required && <span className="text-primary"> *</span>}
                    </span>
                    <NativeSelect
                      value={mapping[f.key] ?? ""}
                      onChange={(e) => setMapping((m) => ({ ...m, [f.key as ImportField]: e.target.value || undefined }))}
                      className="min-w-0 flex-1"
                      aria-label={`Column for ${f.label}`}
                    >
                      <option value="">Not in file</option>
                      {file.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                    </NativeSelect>
                  </label>
                ))}
              </div>
              {listed.size < IMPORT_FIELDS.length && (
                <Button variant="ghost" size="sm" className="mt-2 h-7 px-2 text-xs" onClick={() => setListed(new Set(IMPORT_FIELDS.map((f) => f.key)))}>
                  Show all {IMPORT_FIELDS.length} fields
                </Button>
              )}
            </section>

            <section>
              <h3 className="text-sm font-semibold">Preview</h3>
              <p className="text-xs text-muted-foreground">The first {Math.min(5, checked.length)} rows as they&apos;ll be saved.</p>
              <div className="mt-2 overflow-x-auto rounded-lg border border-border scrollbar-thin">
                <table className="w-full min-w-[640px] text-xs">
                  <thead>
                    <tr className="border-b border-border text-left text-muted-foreground">
                      <th className="px-3 py-2 font-medium">Row</th>
                      <th className="px-3 py-2 font-medium">Company / title</th>
                      <th className="px-3 py-2 font-medium">Status</th>
                      <th className="px-3 py-2 font-medium">Applied</th>
                      <th className="px-3 py-2 font-medium">Platform</th>
                      <th className="px-3 py-2 font-medium">Location</th>
                      <th className="px-3 py-2 font-medium">Check</th>
                    </tr>
                  </thead>
                  <tbody>
                    {checked.slice(0, 5).map((c, i) => {
                      const raw = file.rows[i];
                      const r = c.row;
                      return (
                        <tr key={c.line} className="border-b border-border/60 last:border-0 align-top">
                          <td className="px-3 py-2 tabular-nums text-muted-foreground">{c.line}</td>
                          <td className="max-w-56 px-3 py-2">
                            <p className="truncate font-medium">{r?.company ?? raw[mapping.company ?? ""] ?? "—"}</p>
                            <p className="truncate text-muted-foreground">{r?.title ?? raw[mapping.title ?? ""] ?? "—"}</p>
                          </td>
                          <td className="px-3 py-2">{r ? <StatusBadge status={r.status} /> : "—"}</td>
                          <td className="px-3 py-2 tabular-nums">{r?.dateApplied ?? "—"}</td>
                          <td className="px-3 py-2">{r?.platform ?? "—"}</td>
                          <td className="px-3 py-2">{[r?.location, r?.workMode].filter(Boolean).join(" · ") || "—"}</td>
                          <td className="px-3 py-2">
                            {!r ? (
                              <span className="flex items-center gap-1 text-destructive" title={c.errors.join(" ")}><XCircle className="size-3.5" /> Error</span>
                            ) : c.warnings.length ? (
                              <span className="flex items-center gap-1 text-amber-400" title={c.warnings.join(" ")}><AlertTriangle className="size-3.5" /> Check</span>
                            ) : (
                              <span className="flex items-center gap-1 text-primary"><CheckCircle2 className="size-3.5" /> OK</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="space-y-3">
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="rounded-full border border-primary/30 bg-primary/5 px-2.5 py-1 text-primary">{ready} ready</span>
                {failed.length > 0 && <span className="rounded-full border border-destructive/40 bg-destructive/10 px-2.5 py-1 text-destructive">{failed.length} with errors (skipped)</span>}
                {warned.length > 0 && <span className="rounded-full border border-amber-400/40 bg-amber-400/10 px-2.5 py-1 text-amber-400">{warned.length} with notes</span>}
              </div>
              {failed.length > 0 && <Problems title="Errors" items={failed.map((f) => ({ line: f.line, text: f.errors.join(" ") }))} tone="error" />}
              {warned.length > 0 && <Problems title="Notes" items={warned.map((w) => ({ line: w.line, text: w.warnings.join(" ") }))} tone="warn" />}
              {error && <p className="text-sm text-destructive">{error}</p>}
            </section>

            <DialogFooter>
              <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button onClick={submit} disabled={pending || !ready || missingRequired.length > 0}>
                {pending && <Loader2 className="animate-spin" />}
                {missingRequired.length ? `Map ${missingRequired.map((f) => f.label).join(" and ")}` : `Import ${ready} ${ready === 1 ? "application" : "applications"}`}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Problems({ title, items, tone }: { title: string; items: { line: number; text: string }[]; tone: "error" | "warn" }) {
  return (
    <details className="rounded-lg border border-border text-xs" open={tone === "error" && items.length <= 5}>
      <summary className={cn("cursor-pointer px-3 py-2 font-medium", tone === "error" ? "text-destructive" : "text-amber-400")}>
        {title} ({items.length})
      </summary>
      <ul className="max-h-40 space-y-1 overflow-y-auto border-t border-border px-3 py-2 scrollbar-thin">
        {items.slice(0, 100).map((p) => (
          <li key={p.line}><span className="tabular-nums text-muted-foreground">Row {p.line}:</span> {p.text}</li>
        ))}
        {items.length > 100 && <li className="text-muted-foreground">…and {items.length - 100} more.</li>}
      </ul>
    </details>
  );
}

/** Re-serialises a cell so the server parses exactly what was previewed. */
function csvField(v: string) {
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}
