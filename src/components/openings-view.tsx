"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { Bookmark, Building2, Check, ChevronDown, CircleAlert, CircleHelp, ExternalLink, FileText, Loader2, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { NativeSelect } from "@/components/native-select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { setOpeningStatusAction } from "@/lib/openings-actions";
import { ADVICE, DISMISS_REASONS, MAX_AGE_DAYS, type Advice, type DismissReason } from "@/lib/job-advice";
import type { Check as Point, Part, ResumeFit } from "@/lib/job-match";
import { applyStep, checkAll, LIVE, readSteps, type CheckResult, type Live } from "@/lib/check-all";
import { safe } from "@/lib/safe-call";
import { cn } from "@/lib/utils";
import { CheckProgress } from "@/components/check-progress";
import { LoadMore, useIncremental } from "@/components/load-more";
import { WatchCompaniesDialog, type WatchItem } from "@/components/watch-companies-dialog";

type Row = { id: string; company: string; title: string; location: string; url: string; status: string; posted: string | null; seen: string; applicationId: string | null; dismissReason: DismissReason | null;
  ageDays: number | null; isNew: boolean; closed: boolean; score: number; titleOnly: boolean; advice: Advice; why: string; parts: Part[]; checks: Point[];
  have: string[]; missing: string[]; resume: ResumeFit | null; copies: { location: string | null; url: string }[];
};

const TABS = [
  ["new", "New"], ["saved", "Saved"], ["applied", "Applied"], ["dismissed", "Dismissed"], ["all", "All"],
] as const;

const TONE: Record<Advice, string> = {
  now: "border-primary/50 bg-primary/15 text-primary", apply: "border-primary/30 text-primary",
  read: "border-border text-foreground", low: "border-border text-muted-foreground", skip: "border-border text-muted-foreground", done: "border-border text-muted-foreground",
};
const isWorth = (r: Row) => r.advice === "now" || r.advice === "apply";
const isRecent = (r: Row) => r.isNew;

function Score({ r }: { r: Row }) {
  const good = r.advice === "now" || r.advice === "apply";
  return (
    <div className="w-14 shrink-0 text-center" title={r.titleOnly ? "Only the title could be read, so there's no score yet" : "How well the job fits your profile"}>
      <p className={cn("text-xl font-semibold tabular-nums", good ? "text-primary" : "text-muted-foreground")}>{r.titleOnly ? "?" : `${r.score}%`}</p>
      <p className="text-[11px] text-muted-foreground">{r.titleOnly ? "no score" : "match"}</p>
    </div>
  );
}

const POINT = { met: { icon: Check, className: "text-primary" }, gap: { icon: X, className: "text-destructive" }, check: { icon: CircleHelp, className: "text-muted-foreground" } };

/** Everything behind the score, so the student can disagree with it. */
function Reasons({ r }: { r: Row }) {
  return (
    <div className="mt-3 grid gap-5 rounded-lg border border-border bg-muted/30 p-4 text-sm sm:grid-cols-2">
      <div className="space-y-2.5">
        {r.parts.map((p) => (
          <div key={p.key}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-medium">{p.label}</span>
              <span className="tabular-nums text-xs text-muted-foreground">{p.value === null ? "Not stated" : `${Math.round(p.value * 100)}%`}</span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-border">
              {p.value !== null && <div className="h-full rounded-full bg-primary" style={{ width: `${Math.round(p.value * 100)}%` }} />}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{p.note}</p>
          </div>
        ))}
      </div>
      <div className="space-y-4">
        {r.titleOnly && <p className="flex gap-2 text-muted-foreground"><CircleAlert className="mt-0.5 size-4 shrink-0" /> The description couldn&apos;t be read yet, so this goes by the title alone. Open the posting before deciding.</p>}
        {r.checks.length > 0 && (
          <div>
            <p className="font-medium">Requirements</p>
            <ul className="mt-1.5 space-y-1.5">
              {r.checks.map((c) => {
                const { icon: Icon, className } = POINT[c.status];
                return <li key={c.text} className="flex gap-2"><Icon className={cn("mt-0.5 size-4 shrink-0", className)} aria-label={{ met: "Met", gap: "Not met", check: "To check" }[c.status]} /> <span>{c.text}</span></li>;
              })}
            </ul>
          </div>
        )}
        {r.have.length > 0 && <div><p className="font-medium">You have</p><p className="mt-1 text-muted-foreground">{r.have.join(", ")}</p></div>}
        {r.resume && (
          <div>
            <p className="font-medium">Resume to send</p>
            <p className="mt-1 flex gap-2 text-muted-foreground"><FileText className="mt-0.5 size-4 shrink-0" />
              <span className="min-w-0 break-words"><span className="text-foreground">{r.resume.name}</span>
                {r.resume.percent !== null ? ` shows ${r.resume.percent}% of the skills asked for` : ""}
                {r.resume.versions > 1 ? `, the best of your ${r.resume.versions} versions` : ""}.
                {r.resume.add.length > 0 ? ` You have ${r.resume.add.join(", ")}, but this resume doesn't mention ${r.resume.add.length > 1 ? "them" : "it"}.` : ""}</span>
            </p>
          </div>
        )}
        {r.copies.length > 0 && (
          <div>
            <p className="font-medium">Also listed at</p>
            <ul className="mt-1 space-y-0.5">{r.copies.map((c) => <li key={c.url}><a href={c.url} target="_blank" rel="noopener noreferrer" className="text-muted-foreground underline-offset-2 hover:underline">{c.location || "Another link"}</a></li>)}</ul>
          </div>
        )}
        <p className="text-xs text-muted-foreground">An estimate of how well the job fits you, not your chance of being shortlisted.</p>
      </div>
    </div>
  );
}

/** Dismissing asks why: one tap on a reason, or none at all. Closing the menu keeps the job. */
function Dismiss({ disabled, onPick }: { disabled: boolean; onPick: (reason?: DismissReason) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button size="sm" variant="ghost" disabled={disabled} aria-label="Dismiss"><X /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuLabel>Why dismiss it?</DropdownMenuLabel>
        {(Object.keys(DISMISS_REASONS) as DismissReason[]).map((k) => <DropdownMenuItem key={k} onSelect={() => onPick(k)}>{DISMISS_REASONS[k]}</DropdownMenuItem>)}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => onPick()}>Dismiss without a reason</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
/** How often each reason was given, most common first. */
function reasonCounts(rows: Row[]) {
  const n = new Map<DismissReason, number>();
  for (const r of rows) if (r.dismissReason) n.set(r.dismissReason, (n.get(r.dismissReason) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]);
}

type Site = { name: string; url: string; note?: string };
/** The companies whose jobs aren't in the list, why, and a link to each site. */
function NotChecked({ missed, byHand, onLinkedIn }: { missed: Site[]; byHand: Site[]; onLinkedIn: string | null }) {
  const n = missed.length + byHand.length;
  const groups = ([["Not read in the last check", missed], ["Can't be read automatically", byHand]] as const).filter(([, sites]) => sites.length);
  return (
    <details className="surface rounded-xl border border-border px-4 py-3 text-sm">
      <summary className="cursor-pointer font-medium">{n} {n === 1 ? "company wasn't" : "companies weren't"} checked <span className="font-normal text-muted-foreground">· see which and why</span></summary>
      {groups.map(([title, sites]) => (
        <div key={title} className="mt-4">
          <h2 className="font-medium">{title} <span className="tabular-nums text-xs text-muted-foreground">{sites.length}</span></h2>
          {sites === byHand && onLinkedIn && <a href={onLinkedIn} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline">All their LinkedIn jobs from the last 7 days <ExternalLink className="size-3.5" /></a>}
          <ul className="mt-2 grid gap-x-6 gap-y-3 sm:grid-cols-2">
            {sites.map((s) => (
              <li key={s.name}>
                {s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline-offset-2 hover:underline">{s.name} <ExternalLink className="size-3.5 text-muted-foreground" /></a> : s.name}
                {s.note && <span className="block text-xs text-muted-foreground">{s.note}</span>}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </details>
  );
}

export function OpeningsView({ status, company, counts, companies, missed, byHand, onLinkedIn, watchlist, lastChecked, rows }: {
  status: string; company: string; counts: Record<string, number>; companies: string[]; missed: Site[]; byHand: Site[]; onLinkedIn: string | null; watchlist: WatchItem[]; lastChecked: string | null; rows: Row[];
}) {
  const [choosing, setChoosing] = useState(false);
  const nothingWatched = !companies.length && !byHand.length;
  const [worth, setWorth] = useState(false);
  // New openings start with the last few days only; older ones are a click away.
  const [recentChoice, setRecent] = useState<boolean | null>(null);
  const recent = recentChoice ?? status === "new";
  // What the check has read, company by company. Stays after the check until it's closed.
  const [live, setLive] = useState<Live | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  // useIncremental starts over when it gets a new array, so the filtered list has to stay the same one between renders.
  const shown = useMemo(() => rows.filter((r) => (!worth || isWorth(r)) && (!recent || isRecent(r))), [rows, worth, recent]);
  const paged = useIncremental(shown);
  const why = useMemo(() => (status === "dismissed" ? reasonCounts(rows) : []), [rows, status]);
  const router = useRouter();
  const [checking, setChecking] = useState(false);
  const [pending, start] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);
  const href = (s: string, c = company) => `/openings?status=${s}${c ? `&company=${encodeURIComponent(c)}` : ""}`;

  const check = async () => {
    setChecking(true);
    setLive(null);
    let shown = 0;
    let soon: ReturnType<typeof setTimeout> | undefined;
    try {
      const r = await checkAll(async (since) => {
        const res = await fetch("/api/openings/refresh", { method: "POST", headers: { "Content-Type": "application/json", Accept: LIVE }, body: JSON.stringify(since ? { since } : {}) });
        if (res.ok && res.body && res.headers.get("content-type")?.includes(LIVE)) return readSteps(res.body.getReader(), (s) => setLive((l) => applyStep(l, s)));
        const body = (await res.json().catch(() => ({}))) as CheckResult & { ok?: boolean; error?: string };
        if (!res.ok || !body.ok) throw new Error(body.error ?? "Couldn't check the career sites.");
        return body;
      }, (p) => {
        setLive((l) => l && { ...l, jobs: null });
        // Show jobs as they come in. A moment later, so the last call doesn't load the page twice at once.
        if (p.found !== shown) { shown = p.found; clearTimeout(soon); soon = setTimeout(() => router.refresh(), 500); }
      }, (err) => err instanceof TypeError);
      toast.success(`${r.found} new ${r.found === 1 ? "opening" : "openings"}`, {
        description: r.failed.length ? `Read ${r.sites - r.failed.length} of ${r.sites} career sites. The rest are named above the list.` : `Read all ${r.sites} career sites.`,
      });
    } catch (err) {
      toast.error(err instanceof TypeError ? "Lost the connection. What was found is saved; check again to finish." : err instanceof Error ? err.message : "Couldn't check the career sites.");
    } finally {
      clearTimeout(soon);
      setChecking(false);
      router.refresh();
    }
  };

  const act = (r: Row, next: string, msg: string, reason?: DismissReason) => {
    setBusyId(r.id);
    start(async () => {
      const res = await safe(setOpeningStatusAction(r.id, next, reason));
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
          <h1 className="text-2xl font-semibold tracking-tight">Job Finder</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {companies.length
              ? <>Every software role in India that fits your search, from the career sites of the {companies.length} {companies.length === 1 ? "company" : "companies"} you watch. The best ones to apply to come first.{lastChecked ? ` Last checked ${lastChecked}.` : " Not checked yet."}</>
              : "New software roles in India, read from the career sites of the companies you choose."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setChoosing(true)}><Building2 /> Companies</Button>
          {companies.length > 0 && (
            <Button onClick={check} disabled={checking}>
              {checking ? <Loader2 className="animate-spin" /> : <RefreshCw />} {checking ? "Checking sites…" : "Check for new openings"}
            </Button>
          )}
        </div>
      </div>
      <WatchCompaniesDialog open={choosing} onOpenChange={setChoosing} items={watchlist} onAdded={check} />
      {(checking || live) && <CheckProgress live={live} checking={checking} onClose={() => setLive(null)} />}

      {/* While a check runs, the sites still to come would show up here as missed. */}
      {!checking && missed.length + byHand.length > 0 && <NotChecked missed={missed} byHand={byHand} onLinkedIn={onLinkedIn} />}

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

      {rows.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {([["Worth applying", worth, setWorth, rows.filter((r) => isWorth(r) && (!recent || isRecent(r))).length], [`Last ${MAX_AGE_DAYS} days`, recent, setRecent, rows.filter((r) => isRecent(r) && (!worth || isWorth(r))).length]] as const).map(([label, on, set, n]) => (
            <button key={label} type="button" aria-pressed={on} onClick={() => set(!on)}
              className={cn("rounded-full border px-3 py-1", on ? "border-primary bg-primary/10 font-medium" : "border-border text-muted-foreground hover:text-foreground")}>
              {label} <span className="tabular-nums text-xs text-muted-foreground">{n}</span>
            </button>
          ))}
        </div>
      )}

      {why.length > 0 && <p className="text-sm text-muted-foreground"><span className="font-medium text-foreground">Why you dismissed them:</span> {why.map(([r, n]) => `${DISMISS_REASONS[r]} ${n}`).join(" · ")}</p>}

      {shown.length === 0 ? (
        <div className="surface rounded-xl border border-border p-8 text-center text-sm text-muted-foreground">
          {rows.length > 0 && recent && !worth ? (
              <>
                <p>{checking ? "Still reading. Nothing" : "Nothing"} that fits was posted in the last {MAX_AGE_DAYS} days{checking ? " so far" : ""}.</p>
                <Button variant="outline" className="mt-4" onClick={() => setRecent(false)}>Show {rows.length} older</Button>
              </>
            ) : rows.length > 0 ? "No openings match these filters." : status !== "new" ? "Nothing here."
            : nothingWatched ? (
              <>
                <p className="font-medium text-foreground">You&apos;re not watching any companies yet</p>
                <p className="mt-1">Choose the companies you&apos;d like to work at. JobTracker then reads their career sites and lists the jobs that fit.</p>
                <Button className="mt-4" onClick={() => setChoosing(true)}><Building2 /> Choose companies</Button>
              </>
            ) : !companies.length ? "The companies you watch can't be checked automatically. Open their sites from the list above, or choose more companies."
            : checking ? "Reading the career sites…"
            : lastChecked ? "No new openings since the last check." : "Not checked yet. Check for new openings to read the career sites."}
        </div>
      ) : (
        <ul className="surface divide-y divide-border rounded-xl border border-border">
          {paged.visible.map((r) => (
            <li key={r.id} className="px-4 py-3">
             <div className="flex flex-wrap items-center gap-3">
              <Score r={r} />
              <div className="min-w-0 flex-1 basis-44 sm:basis-64">
                <a href={r.url} target="_blank" rel="noopener noreferrer" className="font-medium hover:underline">{r.title}</a>
                <p className="text-xs text-muted-foreground">
                  <span className="text-foreground">{r.company}</span> · {r.location || "India"} · {r.posted ? `posted ${r.posted}` : `found ${r.seen}, no posting date given`}
                  {r.closed ? " · no longer listed" : ""}
                  {r.copies.length > 0 ? ` · listed ${r.copies.length + 1} times` : ""}
                  {r.status === "dismissed" && r.dismissReason ? ` · dismissed: ${DISMISS_REASONS[r.dismissReason].toLowerCase()}` : ""}
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                  <span className={cn("rounded-full border px-2 py-0.5 font-medium", TONE[r.advice])}>{ADVICE[r.advice].label}</span>
                  <span className="text-muted-foreground">{r.why}</span>
                  <button type="button" aria-expanded={openId === r.id} onClick={() => setOpenId(openId === r.id ? null : r.id)} className="inline-flex items-center gap-0.5 font-medium underline-offset-2 hover:underline">
                    Details <ChevronDown className={cn("size-3.5 transition-transform", openId === r.id && "rotate-180")} />
                  </button>
                </div>
              </div>
              {r.status !== "new" && <Badge variant={r.status === "applied" ? "default" : "secondary"} className="capitalize">{r.status}</Badge>}
              <div className="flex gap-1.5">
                <Button size="sm" variant="ghost" asChild><a href={r.url} target="_blank" rel="noopener noreferrer"><ExternalLink /> Open</a></Button>
                {r.status === "new" && (
                  <>
                    <Button size="sm" variant="outline" disabled={pending && busyId === r.id} onClick={() => act(r, "saved", "Saved to your applications")}><Bookmark /> Save</Button>
                    <Button size="sm" variant="outline" disabled={pending && busyId === r.id} onClick={() => act(r, "applied", "Marked applied")}><Check /> Applied</Button>
                    <Dismiss disabled={pending && busyId === r.id} onPick={(reason) => act(r, "dismissed", "Dismissed", reason)} />
                  </>
                )}
                {r.status === "saved" && <Button size="sm" variant="outline" disabled={pending && busyId === r.id} onClick={() => act(r, "applied", "Marked applied")}><Check /> Applied</Button>}
                {r.status === "dismissed" && <Button size="sm" variant="ghost" disabled={pending && busyId === r.id} onClick={() => act(r, "new", "Restored")}>Restore</Button>}
              </div>
             </div>
             {openId === r.id && <Reasons r={r} />}
            </li>
          ))}
        </ul>
      )}
      {shown.length > 0 && (
        <LoadMore hasMore={paged.hasMore} onMore={paged.more} label="Loading more openings" />
      )}
    </div>
  );
}
