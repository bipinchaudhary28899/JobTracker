"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Download, ExternalLink, Eye, FileSearch, FileText, History, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LoadMore, useIncremental } from "@/components/load-more";

export type ResumeRow = {
  id: string; name: string; company: string | null; role: string | null; overleafUrl: string | null;
  hasPdf: boolean; hasTex: boolean; applications: number; updated: string; sizeKb: number | null;
};

/** Company resumes: one per target company, each with its PDF, LaTeX source and Overleaf project. */
export function ResumesCard({ resumes, namePrefix }: { resumes: ResumeRow[]; namePrefix: string }) {
  const paged = useIncremental(resumes);
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [company, setCompany] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const suggested = company.trim()
    ? `${namePrefix}_${company.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")}`
    : "";

  const upload = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (!String(fd.get("name") ?? "").trim() && suggested) fd.set("name", suggested);
    setBusy(true);
    try {
      const res = await fetch("/api/resumes", { method: "POST", body: fd });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !body.ok) return void toast.error(body.error ?? "Upload failed.");
      toast.success("Resume saved");
      form.current?.reset();
      setCompany("");
      setOpen(false);
      router.refresh();
    } catch {
      toast.error("Couldn't reach the server. Nothing was saved.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section id="resumes" className="surface scroll-mt-20 rounded-xl border border-border p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">Resumes</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            One version per company ({namePrefix}_company), kept with its PDF and the Overleaf project it came from.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" asChild><Link href="/resumes"><FileSearch /> Match to a job</Link></Button>
          <Button size="sm" variant="outline" onClick={() => setOpen((o) => !o)}><Upload /> Add resume</Button>
        </div>
      </div>

      {open && (
        <form ref={form} onSubmit={upload} className="mt-4 grid gap-3 rounded-lg border border-border p-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="rs-company">Company</Label>
            <Input id="rs-company" name="company" value={company} onChange={(e) => setCompany(e.target.value)} placeholder="e.g. Atlassian" maxLength={200} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rs-name">File name</Label>
            <Input id="rs-name" name="name" placeholder={suggested || `${namePrefix}_company`} maxLength={120} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rs-role">Role (optional)</Label>
            <Input id="rs-role" name="role" placeholder="e.g. Software Engineer II" maxLength={200} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rs-overleaf">Overleaf link (optional)</Label>
            <Input id="rs-overleaf" name="overleafUrl" type="url" placeholder="https://www.overleaf.com/project/…" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rs-pdf">PDF</Label>
            <Input id="rs-pdf" name="pdf" type="file" accept="application/pdf" required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rs-tex">LaTeX source (optional)</Label>
            <Input id="rs-tex" name="tex" type="file" accept=".tex,text/plain" />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="rs-reason">What changed and why (optional)</Label>
            <Input id="rs-reason" name="reason" placeholder="e.g. Leads with React for frontend roles" maxLength={1000} />
          </div>
          <div className="sm:col-span-2">
            <Button type="submit" disabled={busy}>{busy && <Loader2 className="animate-spin" />} Save resume</Button>
          </div>
        </form>
      )}

      {resumes.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">No resumes yet.</p>
      ) : (
        <ul className="mt-4 divide-y divide-border rounded-lg border border-border">
          {paged.visible.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
              <FileText className="size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{r.name}</p>
                <p className="text-xs text-muted-foreground">
                  {[r.company, r.role].filter(Boolean).join(" · ") || "General"} · updated {r.updated}
                  {r.applications ? ` · used for ${r.applications} ${r.applications === 1 ? "application" : "applications"}` : ""}
                </p>
              </div>
              {r.hasTex && <Badge variant="outline">LaTeX</Badge>}
              <div className="flex gap-1">
                {r.hasTex && <Button size="sm" variant="ghost" asChild><Link href={`/resumes?tab=versions&resume=${r.id}`}><History /> History</Link></Button>}
                {r.hasPdf && (
                  <>
                    <Button size="sm" variant="ghost" asChild><a href={`/api/resumes/${r.id}/pdf?view=1`} target="_blank" rel="noopener noreferrer"><Eye /> View</a></Button>
                    <Button size="sm" variant="ghost" asChild><a href={`/api/resumes/${r.id}/pdf`} download><Download /> PDF</a></Button>
                  </>
                )}
                {r.overleafUrl && (
                  <Button size="sm" variant="ghost" asChild><a href={r.overleafUrl} target="_blank" rel="noopener noreferrer"><ExternalLink /> Overleaf</a></Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {resumes.length > 0 && (
        <LoadMore hasMore={paged.hasMore} onMore={paged.more} label="Loading more resumes" />
      )}
    </section>
  );
}
