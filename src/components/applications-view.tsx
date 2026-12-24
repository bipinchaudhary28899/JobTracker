"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useMemo, useOptimistic, useState, useTransition } from "react";
import {
  ArrowUpDown, Columns3, ExternalLink, MoreHorizontal, Pencil, Plus, Search, Table2, Trash2, X,
} from "lucide-react";
import { toast } from "sonner";
import { ApplicationDetail } from "@/components/application-detail";
import { BrandIcon } from "@/components/brand-icons";
import { ImportDialog } from "@/components/import-dialog";
import { NativeSelect } from "@/components/native-select";
import { useQuickActions } from "@/components/quick-actions";
import { StatusBadge } from "@/components/status-badge";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup,
  DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import type { Application } from "@/db/schema";
import { deleteApplication, updateApplicationStatus } from "@/lib/actions";
import { filterApps, filtersToParams, SORTS, type AppSort } from "@/lib/app-filters";
import { JOB_LEVELS, STATUSES, WORK_MODES, statusMeta } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { safe } from "@/lib/safe-call";
import { LoadMore, useIncremental } from "@/components/load-more";

type App = Application & { portalName: string | null; resumeName: string | null; experimentGroupId: string | null };
type Sort = AppSort;

const fmtDate = (d: string | null) =>
  d ? new Date(d + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "2-digit", timeZone: "UTC" }) : "—";

const salary = (a: App) =>
  a.salaryMinLpa || a.salaryMaxLpa
    ? `${a.salaryMinLpa ?? "?"}–${a.salaryMaxLpa ?? "?"} LPA`
    : "—";

export function ApplicationsView({
  apps, portals, today, initial,
}: {
  apps: App[];
  portals: { id: string; name: string }[];
  today: string;
  initial: { view: "table" | "board"; status?: string; sort?: string };
}) {
  const { openApplication } = useQuickActions();
  const [view, setView] = useState(initial.view);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState(initial.status ?? "");
  const [portal, setPortal] = useState("");
  const [mode, setMode] = useState("");
  const [level, setLevel] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sort, setSort] = useState<Sort>(initial.sort === "followup" ? "followup" : "applied_desc");
  const [confirm, setConfirm] = useState<App | null>(null);
  const [importing, setImporting] = useState(false);
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // `?open=<id>` (from notifications and the calendar) opens that application's detail panel.
  const urlOpen = searchParams.get("open");
  const [detailId, setDetailId] = useState<string | null>(urlOpen);
  const [seenOpen, setSeenOpen] = useState(urlOpen);
  if (urlOpen !== seenOpen) {
    setSeenOpen(urlOpen);
    if (urlOpen) setDetailId(urlOpen);
  }
  const openDetail = (a: App) => setDetailId(a.id);
  const closeDetail = () => {
    setDetailId(null);
    if (urlOpen) {
      const sp = new URLSearchParams(searchParams.toString());
      sp.delete("open");
      window.history.replaceState(null, "", sp.size ? `${pathname}?${sp}` : pathname);
    }
  };
  const [, start] = useTransition();

  const [optimistic, setOptimistic] = useOptimistic(
    apps,
    (state, change: { id: string; status?: string; remove?: boolean }) =>
      change.remove
        ? state.filter((a) => a.id !== change.id)
        : state.map((a) => (a.id === change.id ? { ...a, status: change.status! } : a)),
  );

  const changeStatus = (a: App, next: string) => {
    if (a.status === next) return;
    start(async () => {
      setOptimistic({ id: a.id, status: next });
      const res = await safe(updateApplicationStatus(a.id, next));
      if (res.ok) toast.success(`${a.company} → ${statusMeta(next).label}`);
      else toast.error(res.error);
    });
  };

  const remove = (a: App) =>
    start(async () => {
      setOptimistic({ id: a.id, remove: true });
      const res = await safe(deleteApplication(a.id));
      if (res.ok) toast.success(`Deleted ${a.company}`);
      else toast.error(res.error);
    });

  const filters = { q, status, portal, mode, level, from, to, sort };
  const filtered = useMemo(
    () => filterApps(optimistic, { q, status, portal, mode, level, from, to, sort }),
    [optimistic, q, status, portal, mode, level, from, to, sort],
  );

  const activeFilters = [status, portal, mode, level, from, to].filter(Boolean).length;
  const clear = () => { setStatus(""); setPortal(""); setMode(""); setLevel(""); setFrom(""); setTo(""); setQ(""); };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Applications</h1>
          <p className="text-sm text-muted-foreground">
            {filtered.length} of {optimistic.length} {activeFilters || q ? "match" : "tracked"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-md border border-border p-0.5">
            {([["table", Table2, "Table"], ["board", Columns3, "Board"]] as const).map(([k, Icon, label]) => (
              <button
                key={k}
                onClick={() => setView(k)}
                className={cn(
                  "flex items-center gap-1.5 rounded px-2.5 py-1 text-sm transition-colors",
                  view === k ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="size-4" /> {label}
              </button>
            ))}
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline"><BrandIcon name="download" dot={false} /> Export</Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuLabel className="text-xs text-muted-foreground">Download CSV</DropdownMenuLabel>
              <DropdownMenuItem asChild>
                <a href={`/api/export/applications?${filtersToParams(filters)}`} download>
                  Current view <span className="ml-auto text-xs tabular-nums text-muted-foreground">{filtered.length}</span>
                </a>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <a href="/api/export/applications?scope=all" download>
                  All applications <span className="ml-auto text-xs tabular-nums text-muted-foreground">{optimistic.length}</span>
                </a>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild><a href="/api/export/template" download>Blank import template</a></DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button variant="outline" onClick={() => setImporting(true)}><BrandIcon name="upload" dot={false} /> Import</Button>
          <Button onClick={() => openApplication()}><Plus /> Add</Button>
        </div>
      </div>
      <ImportDialog open={importing} onOpenChange={setImporting} />

      <div className="surface flex flex-wrap items-center gap-2 rounded-xl border border-border p-3">
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search company, title or tech…" className="pl-8" />
        </div>
        <NativeSelect value={status} onChange={(e) => setStatus(e.target.value)} className="w-44" aria-label="Status">
          <option value="">All statuses</option>
          {STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </NativeSelect>
        <NativeSelect value={portal} onChange={(e) => setPortal(e.target.value)} className="w-40" aria-label="Platform">
          <option value="">All platforms</option>
          {portals.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </NativeSelect>
        <NativeSelect value={mode} onChange={(e) => setMode(e.target.value)} className="w-32" aria-label="Work mode">
          <option value="">Any mode</option>
          {WORK_MODES.map((m) => <option key={m}>{m}</option>)}
        </NativeSelect>
        <NativeSelect value={level} onChange={(e) => setLevel(e.target.value)} className="w-32" aria-label="Level">
          <option value="">Any level</option>
          {JOB_LEVELS.map((m) => <option key={m}>{m}</option>)}
        </NativeSelect>
        <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <Input type="date" value={from} max={to || today} onChange={(e) => setFrom(e.target.value)} className="w-36" aria-label="Applied from" />
          –
          <Input type="date" value={to} min={from} max={today} onChange={(e) => setTo(e.target.value)} className="w-36" aria-label="Applied to" />
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm"><ArrowUpDown /> {SORTS.find((s) => s.key === sort)?.label}</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuRadioGroup value={sort} onValueChange={(v) => setSort(v as Sort)}>
              {SORTS.map((s) => <DropdownMenuRadioItem key={s.key} value={s.key}>{s.label}</DropdownMenuRadioItem>)}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        {(activeFilters > 0 || q) && (
          <Button variant="ghost" size="sm" onClick={clear}><X /> Clear</Button>
        )}
      </div>

      {optimistic.length === 0 ? (
        <Empty onAdd={() => openApplication()} onImport={() => setImporting(true)} />
      ) : view === "table" ? (
        <Table apps={filtered} today={today} onStatus={changeStatus} onOpen={openDetail} onEdit={openApplication} onDelete={setConfirm} />
      ) : (
        <Board apps={filtered} today={today} onStatus={changeStatus} onOpen={openDetail} onEdit={openApplication} />
      )}

      <ApplicationDetail
        key={detailId ?? "none"}
        app={optimistic.find((a) => a.id === detailId) ?? null}
        onClose={closeDetail}
        onEdit={(a) => openApplication(a)}
      />

      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this application?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm?.company} · {confirm?.title}. Its status history and linked activities are removed too. This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => { if (confirm) remove(confirm); setConfirm(null); }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function StatusMenu({ app, onStatus, children }: { app: App; onStatus: (a: App, s: string) => void; children: React.ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring">{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-52">
        <DropdownMenuLabel className="text-xs text-muted-foreground">Move to</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={app.status} onValueChange={(v) => onStatus(app, v)}>
          {STATUSES.map((s) => (
            <DropdownMenuRadioItem key={s.key} value={s.key}>
              <span className="size-2 rounded-full" style={{ background: s.color }} /> {s.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function FollowUp({ date, today }: { date: string | null; today: string }) {
  if (!date) return <span className="text-muted-foreground">—</span>;
  return (
    <span className={cn("tabular-nums", date < today ? "text-rose-400" : date === today ? "text-amber-400" : "text-muted-foreground")}>
      {date === today ? "Today" : fmtDate(date)}
    </span>
  );
}

function Table({ apps, today, onStatus, onOpen, onEdit, onDelete }: {
  apps: App[]; today: string; onStatus: (a: App, s: string) => void; onOpen: (a: App) => void; onEdit: (a: App) => void; onDelete: (a: App) => void;
}) {
  const paged = useIncremental(apps, 40);
  if (!apps.length) return <p className="py-16 text-center text-sm text-muted-foreground">No applications match these filters.</p>;
  return (
    <>
    <div className="surface overflow-x-auto rounded-xl border border-border scrollbar-thin">
      <table className="w-full min-w-[960px] text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted-foreground">
            <th className="px-4 py-2.5 font-medium">Company / role</th>
            <th className="px-3 py-2.5 font-medium">Status</th>
            <th className="px-3 py-2.5 font-medium">Source</th>
            <th className="px-3 py-2.5 font-medium">Location</th>
            <th className="px-3 py-2.5 font-medium">Salary</th>
            <th className="px-3 py-2.5 font-medium">Applied</th>
            <th className="px-3 py-2.5 font-medium">Follow-up</th>
            <th className="w-10 px-3 py-2.5" />
          </tr>
        </thead>
        <tbody>
          {paged.visible.map((a) => (
            <tr key={a.id} className="group border-b border-border/60 last:border-0 hover:bg-accent/40">
              <td className="max-w-80 px-4 py-2.5">
                <button onClick={() => onOpen(a)} className="block max-w-full text-left">
                  <p className="truncate font-medium group-hover:text-primary">{a.company}{a.createdVia ? <span className="ml-1.5 rounded border border-primary/30 bg-primary/10 px-1 align-middle text-[10px] font-normal text-primary">via {a.createdVia}</span> : null}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {a.title}{a.techStack.length ? ` · ${a.techStack.slice(0, 3).join(", ")}` : ""}
                  </p>
                </button>
              </td>
              <td className="px-3 py-2.5">
                <StatusMenu app={a} onStatus={onStatus}><StatusBadge status={a.status} className="cursor-pointer hover:brightness-125" /></StatusMenu>
              </td>
              <td className="px-3 py-2.5 text-muted-foreground">{a.portalName ?? "—"}</td>
              <td className="px-3 py-2.5 text-muted-foreground">
                {a.location ?? "—"}{a.workMode ? <span className="ml-1.5 rounded border border-border px-1 text-[10px]">{a.workMode}</span> : null}
              </td>
              <td className="px-3 py-2.5 text-muted-foreground tabular-nums">{salary(a)}</td>
              <td className="px-3 py-2.5 text-muted-foreground tabular-nums">{fmtDate(a.dateApplied)}</td>
              <td className="px-3 py-2.5"><FollowUp date={a.nextFollowUp} today={today} /></td>
              <td className="px-3 py-2.5">
                <RowMenu app={a} onEdit={onEdit} onDelete={onDelete} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    <LoadMore hasMore={paged.hasMore} onMore={paged.more} label="Loading more applications" />
    </>
  );
}

function RowMenu({ app, onEdit, onDelete }: { app: App; onEdit: (a: App) => void; onDelete?: (a: App) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="size-7" aria-label="Actions"><MoreHorizontal /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => onEdit(app)}><Pencil /> Edit</DropdownMenuItem>
        {app.jobUrl && (
          <DropdownMenuItem asChild>
            <a href={app.jobUrl} target="_blank" rel="noreferrer noopener"><ExternalLink /> Open job posting</a>
          </DropdownMenuItem>
        )}
        {onDelete && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => onDelete(app)}><Trash2 /> Delete</DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const BOARD_COLUMNS = [
  { title: "Wishlist", statuses: ["interested", "saved"] },
  { title: "Applied", statuses: ["applied", "resume_viewed"] },
  { title: "In touch", statuses: ["recruiter_contacted", "online_assessment"] },
  { title: "Interviewing", statuses: ["interview_scheduled", "interview_completed"] },
  { title: "Offer", statuses: ["offer"] },
  { title: "Closed", statuses: ["rejected", "withdrawn", "no_response"] },
];

function Board({ apps, today, onStatus, onOpen, onEdit }: {
  apps: App[]; today: string; onStatus: (a: App, s: string) => void; onOpen: (a: App) => void; onEdit: (a: App) => void;
}) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const dragged = apps.find((a) => a.id === dragId);

  return (
    <div className="flex gap-3 overflow-x-auto pb-3 scrollbar-thin">
      {BOARD_COLUMNS.map((col) => {
        const items = apps.filter((a) => col.statuses.includes(a.status));
        const target = col.statuses[0];
        return (
          <div
            key={col.title}
            onDragOver={(e) => { e.preventDefault(); setOver(col.title); }}
            onDragLeave={() => setOver((o) => (o === col.title ? null : o))}
            onDrop={(e) => {
              e.preventDefault();
              setOver(null);
              if (dragged && !col.statuses.includes(dragged.status)) onStatus(dragged, target);
              setDragId(null);
            }}
            className={cn(
              "flex w-72 shrink-0 flex-col rounded-xl border border-border bg-card/40 transition-colors",
              over === col.title && "border-primary/50 bg-primary/5",
            )}
          >
            <div className="flex items-center justify-between px-3 py-2.5">
              <div className="flex items-center gap-2 text-sm font-medium">
                <span className="size-2 rounded-full" style={{ background: statusMeta(target).color }} />
                {col.title}
              </div>
              <span className="rounded bg-secondary px-1.5 text-xs tabular-nums text-muted-foreground">{items.length}</span>
            </div>
            <div className="flex max-h-[calc(100dvh-280px)] min-h-24 flex-col gap-2 overflow-y-auto px-2 pb-2 scrollbar-thin">
              {items.map((a) => (
                <div
                  key={a.id}
                  draggable
                  onDragStart={() => setDragId(a.id)}
                  onDragEnd={() => setDragId(null)}
                  className={cn(
                    "group cursor-grab rounded-lg border border-border bg-card p-3 shadow-sm transition hover:border-foreground/20 active:cursor-grabbing",
                    dragId === a.id && "opacity-40",
                  )}
                >
                  <div className="flex items-start gap-2">
                    <button onClick={() => onOpen(a)} className="min-w-0 flex-1 text-left">
                      <p className="truncate text-sm font-medium">{a.company}{a.createdVia ? <span className="ml-1.5 rounded border border-primary/30 bg-primary/10 px-1 align-middle text-[10px] font-normal text-primary">via {a.createdVia}</span> : null}</p>
                      <p className="truncate text-xs text-muted-foreground">{a.title}</p>
                    </button>
                    <RowMenu app={a} onEdit={onEdit} />
                  </div>
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <StatusMenu app={a} onStatus={onStatus}><StatusBadge status={a.status} className="cursor-pointer" /></StatusMenu>
                    <span className="text-[11px] text-muted-foreground">
                      {a.nextFollowUp ? <FollowUp date={a.nextFollowUp} today={today} /> : fmtDate(a.dateApplied)}
                    </span>
                  </div>
                </div>
              ))}
              {!items.length && <p className="px-1 py-6 text-center text-xs text-muted-foreground">Drop here</p>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Empty({ onAdd, onImport }: { onAdd: () => void; onImport: () => void }) {
  return (
    <div className="surface flex flex-col items-center rounded-xl border border-dashed border-border py-20 text-center">
      <p className="font-medium">No applications yet</p>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">Add your first one. It takes a few seconds and lights up today&apos;s square.</p>
      <div className="mt-5 flex gap-2">
        <Button onClick={onAdd}><Plus /> Add application</Button>
        <Button variant="outline" onClick={onImport}><BrandIcon name="upload" dot={false} /> Import CSV</Button>
      </div>
    </div>
  );
}
