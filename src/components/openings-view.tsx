"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Bookmark, Check, ExternalLink, Loader2, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { NativeSelect } from "@/components/native-select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { setOpeningStatusAction } from "@/lib/openings-actions";
import { safe } from "@/lib/safe-call";
import { cn } from "@/lib/utils";
import { LoadMore, useIncremental } from "@/components/load-more";

type Row = { id: string; company: string; title: string; location: string; url: string; status: string; posted: string | null; seen: string; applicationId: string | null };

const TABS = [
  ["new", "New"], ["saved", "Saved"], ["applied", "Applied"], ["dismissed", "Dismissed"], ["all", "All"],
] as const;

export function OpeningsView({ status, company, counts, companies, lastChecked, rows }: {
  status: string; company: string; counts: Record<string, number>; companies: string[]; lastChecked: string | null; rows: Row[];
}) {
  const paged = useIncremental(rows);
  const router = useRouter();
  const [checking, setChecking] = useState(false);
  const [pending, start] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);
  const href = (s: string, c = company) => `/openings?status=${s}${c ? `&company=${encodeURIComponent(c)}` : ""}`;

  const check = async () => {
    setChecking(true);
    try {
      const res = await fetch("/api/openings/refresh", { method: "POST" });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; boards?: number; new?: number; errors?: string[] };
      if (!res.ok || !body.ok) toast.error(body.error ?? "Couldn't check the boards.");
      else {
        toast.success(`${body.new} new ${body.new === 1 ? "opening" : "openings"}`, {
          description: `Checked ${body.boards} company boards${body.errors?.length ? `; ${body.errors.length} didn't answer` : ""}.`,
        });
        router.refresh();
      }
    } catch {
      toast.error("Couldn't reach the server. Try again.");
    } finally {
      setChecking(false);
    }
  };

  const act = (r: Row, next: string, msg: string) => {
    setBusyId(r.id);
    start(async () => {
      const res = await safe(setOpeningStatusAction(r.id, next));
      setBusyId(null);
      if (!res.ok) return void toast.error(res.error ?? "That didn't save.");
      toast.success(msg);
      router.refresh();
    });
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Openings</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            New software roles in India on the career boards of the {companies.length} product companies you watch.
            {lastChecked ? ` Last checked ${lastChecked}.` : " Not checked yet."}
          </p>
        </div>
        <Button onClick={check} disabled={checking}>
          {checking ? <Loader2 className="animate-spin" /> : <RefreshCw />} {checking ? "Checking boards…" : "Check for new openings"}
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {TABS.map(([k, label]) => (
          <Link key={k} href={href(k)} className={cn("rounded-md border px-3 py-1.5 text-sm", status === k ? "border-primary bg-primary/10 font-medium" : "border-border text-muted-foreground hover:text-foreground")}>
            {label}{k !== "all" && counts[k] ? <span className="ml-1.5 tabular-nums text-xs text-muted-foreground">{counts[k]}</span> : null}
          </Link>
        ))}
        <NativeSelect className="ml-auto w-52" value={company} onChange={(e) => router.push(href(status, e.target.value))} aria-label="Company">
          <option value="">All companies</option>
          {companies.map((c) => <option key={c} value={c}>{c}</option>)}
        </NativeSelect>
      </div>

      {rows.length === 0 ? (
        <div className="surface rounded-xl border border-border p-8 text-center text-sm text-muted-foreground">
          {status === "new" ? "No new openings. Check the boards to look for fresh roles." : "Nothing here."}
        </div>
      ) : (
        <ul className="surface divide-y divide-border rounded-xl border border-border">
          {paged.visible.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <a href={r.url} target="_blank" rel="noopener noreferrer" className="font-medium hover:underline">{r.title}</a>
                <p className="text-xs text-muted-foreground">
                  <span className="text-foreground">{r.company}</span> · {r.location || "India"} · {r.posted ? `posted ${r.posted}` : `found ${r.seen}`}
                </p>
              </div>
              {r.status !== "new" && <Badge variant={r.status === "applied" ? "default" : "secondary"} className="capitalize">{r.status}</Badge>}
              <div className="flex gap-1.5">
                <Button size="sm" variant="ghost" asChild><a href={r.url} target="_blank" rel="noopener noreferrer"><ExternalLink /> Open</a></Button>
                {r.status === "new" && (
                  <>
                    <Button size="sm" variant="outline" disabled={pending && busyId === r.id} onClick={() => act(r, "saved", "Saved to your applications")}><Bookmark /> Save</Button>
                    <Button size="sm" variant="outline" disabled={pending && busyId === r.id} onClick={() => act(r, "applied", "Marked applied")}><Check /> Applied</Button>
                    <Button size="sm" variant="ghost" disabled={pending && busyId === r.id} onClick={() => act(r, "dismissed", "Dismissed")} aria-label="Dismiss"><X /></Button>
                  </>
                )}
                {r.status === "saved" && <Button size="sm" variant="outline" disabled={pending && busyId === r.id} onClick={() => act(r, "applied", "Marked applied")}><Check /> Applied</Button>}
                {r.status === "dismissed" && <Button size="sm" variant="ghost" disabled={pending && busyId === r.id} onClick={() => act(r, "new", "Restored")}>Restore</Button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {rows.length > 0 && (
        <LoadMore hasMore={paged.hasMore} onMore={paged.more} label="Loading more openings" />
      )}
    </div>
  );
}
