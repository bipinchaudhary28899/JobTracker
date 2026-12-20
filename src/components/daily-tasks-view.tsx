"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Archive, Check, ChevronDown, ChevronUp, Flame, Loader2, Minus, Pencil, Plus, StickyNote } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { TASK_CADENCES, type DailyTask, type TaskCadence, type TasksPage, cadenceLabel, targetText } from "@/lib/daily-task-types";
import { archiveTaskAction, logTaskAction, moveTaskAction, saveTaskAction } from "@/lib/daily-tasks-actions";
import { cn } from "@/lib/utils";

const fmtDay = (d: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) =>
  new Date(d + "T00:00:00Z").toLocaleDateString("en-IN", { ...opts, timeZone: "UTC" });
const shift = (d: string, n: number) => {
  const x = new Date(d + "T00:00:00Z");
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};

/**
 * Daily tasks: the habits that move a search along (comment on HR posts, send invites, post once
 * a week), with a count for each day, a streak, and the last 7 days at a glance.
 */
export function DailyTasksView({ data, day }: { data: TasksPage; day: string }) {
  const router = useRouter();
  const [editing, setEditing] = useState<DailyTask | "new" | null>(null);
  const isToday = day === data.today;
  const dated = data.tasks.filter((t) => t.cadence !== "once");
  const met = dated.filter((t) => t.progress >= t.target).length;
  const go = (d: string) => router.push(d === data.today ? "/tasks" : `/tasks?day=${d}`);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Daily tasks</h1>
          <p className="text-sm text-muted-foreground">
            Small things, every day. Tick them off as you go and keep your streak alive.
          </p>
        </div>
        <Button onClick={() => setEditing("new")}><Plus /> Add task</Button>
      </div>

      <div className="surface flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border px-4 py-3">
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" aria-label="Previous day" onClick={() => go(shift(day, -1))}><ChevronDown className="rotate-90" /></Button>
          <span className="min-w-36 text-center text-sm font-medium">{isToday ? "Today" : fmtDay(day)}</span>
          <Button variant="ghost" size="icon" aria-label="Next day" disabled={isToday} onClick={() => go(shift(day, 1))}><ChevronDown className="-rotate-90" /></Button>
          {!isToday && <Button variant="outline" size="sm" onClick={() => go(data.today)}>Back to today</Button>}
        </div>
        {dated.length > 0 && (
          <div className="flex min-w-48 flex-1 items-center gap-3 sm:max-w-64">
            <Progress value={(met / dated.length) * 100} className="h-1.5" />
            <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{met} of {dated.length} done</span>
          </div>
        )}
      </div>

      {data.tasks.length ? (
        <ul className="space-y-2.5">
          {data.tasks.map((t, i) => (
            <TaskRow key={t.id} task={t} day={day} first={i === 0} last={i === data.tasks.length - 1} onEdit={() => setEditing(t)} />
          ))}
        </ul>
      ) : (
        <div className="surface rounded-xl border border-dashed border-border px-6 py-12 text-center">
          <p className="font-medium">No tasks yet</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Add the habits you want to keep: apply to 3 jobs, message a recruiter, comment on 5 posts in your field.
          </p>
          <Button className="mt-4" onClick={() => setEditing("new")}><Plus /> Add your first task</Button>
        </div>
      )}

      {data.doneOnce.length > 0 && (
        <details className="surface rounded-xl border border-border px-4 py-3 text-sm">
          <summary className="cursor-pointer font-medium">Finished one-off tasks ({data.doneOnce.length})</summary>
          <ul className="mt-2 space-y-1 text-muted-foreground">
            {data.doneOnce.map((d) => (
              <li key={d.id} className="flex items-center gap-2"><Check className="size-3.5 text-emerald-500" /> {d.title} <span className="text-xs">· {fmtDay(d.doneOn)}</span></li>
            ))}
          </ul>
        </details>
      )}

      <TaskDialog task={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

function TaskRow({ task: t, day, first, last, onEdit }: { task: DailyTask; day: string; first: boolean; last: boolean; onEdit: () => void }) {
  const [pending, start] = useTransition();
  const [count, setCount] = useState(t.dayCount);
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState(t.dayNote ?? "");
  // Progress shown optimistically: today's change on top of what the server counted.
  const progress = t.progress - t.dayCount + count;
  const done = progress >= t.target;
  const yesNo = t.target === 1 && !t.unit;

  const log = (n: number, withNote?: string | null) => {
    const next = Math.max(0, Math.min(1000, n));
    setCount(next);
    start(async () => {
      const r = await logTaskAction(t.id, day, next, withNote);
      if (!r.ok) {
        setCount(t.dayCount);
        toast.error(r.error);
      }
    });
  };
  const act = (fn: () => Promise<{ ok: boolean; error?: string }>, okMsg?: string) => start(async () => {
    const r = await fn();
    if (!r.ok) return void toast.error(r.error ?? "Something went wrong.");
    if (okMsg) toast.success(okMsg);
  });

  return (
    <li className={cn("surface rounded-xl border px-4 py-3 transition-colors", done ? "border-emerald-500/40 bg-emerald-500/5" : "border-border")}>
      <div className="flex items-start gap-3">
        {yesNo ? (
          <button type="button" onClick={() => log(count ? 0 : 1)} aria-pressed={done} aria-label={done ? `Mark "${t.title}" not done` : `Mark "${t.title}" done`}
            className={cn("mt-0.5 grid size-6 shrink-0 place-items-center rounded-md border transition-colors",
              done ? "border-emerald-500 bg-emerald-500 text-white" : "border-input hover:border-primary")}>
            {done && <Check className="size-4" />}
          </button>
        ) : (
          <span className={cn("mt-0.5 grid size-6 shrink-0 place-items-center rounded-md text-xs font-semibold",
            done ? "bg-emerald-500 text-white" : "bg-secondary text-muted-foreground")}>
            {done ? <Check className="size-4" /> : Math.min(99, progress)}
          </span>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className={cn("font-medium", done && "text-muted-foreground line-through decoration-emerald-500/60")}>{t.title}</span>
            <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] text-muted-foreground">{targetText(t)}</span>
            {t.streak > 1 && (
              <span className="flex items-center gap-0.5 text-xs font-medium text-amber-500" title={`${t.streak} days in a row`}>
                <Flame className="size-3.5" /> {t.streak}
              </span>
            )}
          </div>
          {t.details && <p className="mt-0.5 text-sm text-muted-foreground">{t.details}</p>}

          {!yesNo && (
            <div className="mt-2 flex items-center gap-3">
              <Progress value={Math.min(100, (progress / t.target) * 100)} className="h-1.5 max-w-56" />
              <span className="text-xs tabular-nums text-muted-foreground">
                {progress}/{t.target}{t.unit ? ` ${t.unit}` : ""}{t.cadence === "weekly" ? " this week" : ""}
              </span>
            </div>
          )}

          {t.cadence === "daily" && t.week.length > 0 && (
            <div className="mt-2 flex items-center gap-1" aria-label="Last 7 days">
              {t.week.map((w) => {
                const c = w.day === day ? count : w.count;
                return (
                  <span key={w.day} title={`${fmtDay(w.day)}: ${c}/${t.target}`}
                    className={cn("h-1.5 w-5 rounded-full", c >= t.target ? "bg-emerald-500" : c > 0 ? "bg-emerald-500/40" : "bg-muted")} />
                );
              })}
            </div>
          )}

          {(noteOpen || t.dayNote) && (
            <div className="mt-2">
              {noteOpen ? (
                <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); log(count, note); setNoteOpen(false); }}>
                  <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} rows={2} autoFocus
                    placeholder="What you did, who you reached, links" className="min-h-0 text-sm" />
                  <div className="flex gap-2 sm:flex-col">
                    <Button type="submit" size="sm" disabled={pending}>Save</Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => { setNote(t.dayNote ?? ""); setNoteOpen(false); }}>Cancel</Button>
                  </div>
                </form>
              ) : (
                <button type="button" onClick={() => setNoteOpen(true)} className="w-full whitespace-pre-wrap rounded-md bg-secondary/60 px-2.5 py-1.5 text-left text-sm text-muted-foreground hover:text-foreground">
                  {t.dayNote}
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex shrink-0 flex-col items-end gap-1.5">
          {!yesNo && (
            <div className="flex items-center gap-1">
              <Button variant="outline" size="icon" className="size-7" aria-label="One less" disabled={count === 0} onClick={() => log(count - 1)}><Minus className="size-3.5" /></Button>
              <span className="w-7 text-center text-sm font-semibold tabular-nums">{count}</span>
              <Button variant="outline" size="icon" className="size-7" aria-label="One more" onClick={() => log(count + 1)}><Plus className="size-3.5" /></Button>
            </div>
          )}
          <div className="flex items-center text-muted-foreground">
            {pending && <Loader2 className="mr-1 size-3.5 animate-spin" />}
            {!yesNo && !done && (
              <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => log(count + Math.max(0, t.target - progress))}>All done</Button>
            )}
            <Button variant="ghost" size="icon" className="size-7" aria-label="Add a note" onClick={() => setNoteOpen(true)}><StickyNote className="size-3.5" /></Button>
            <Button variant="ghost" size="icon" className="size-7" aria-label="Move up" disabled={first} onClick={() => act(() => moveTaskAction(t.id, "up"))}><ChevronUp className="size-3.5" /></Button>
            <Button variant="ghost" size="icon" className="size-7" aria-label="Move down" disabled={last} onClick={() => act(() => moveTaskAction(t.id, "down"))}><ChevronDown className="size-3.5" /></Button>
            <Button variant="ghost" size="icon" className="size-7" aria-label="Edit task" onClick={onEdit}><Pencil className="size-3.5" /></Button>
          </div>
        </div>
      </div>
    </li>
  );
}

function TaskDialog({ task, onClose }: { task: DailyTask | "new" | null; onClose: () => void }) {
  const open = task !== null;
  const t = task && task !== "new" ? task : null;
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t ? "Edit task" : "Add task"}</DialogTitle>
          <DialogDescription>A habit you want to keep, and how much counts as done.</DialogDescription>
        </DialogHeader>
        {open && <TaskForm key={t?.id ?? "new"} task={t} onDone={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function TaskForm({ task: t, onDone }: { task: DailyTask | null; onDone: () => void }) {
  const [v, setV] = useState({
    title: t?.title ?? "", details: t?.details ?? "", target: String(t?.target ?? 1), unit: t?.unit ?? "",
    cadence: (t?.cadence ?? "daily") as TaskCadence,
  });
  const set = <K extends keyof typeof v>(k: K, x: (typeof v)[K]) => setV((s) => ({ ...s, [k]: x }));
  const [pending, start] = useTransition();
  const save = () => start(async () => {
    const r = await saveTaskAction(t?.id ?? null, v);
    if (!r.ok) return void toast.error(r.error);
    toast.success(t ? "Task saved" : "Task added");
    onDone();
  });
  const archive = () => {
    if (!t || !confirm(`Remove "${t.title}" from your list? Its history is kept.`)) return;
    start(async () => {
      const r = await archiveTaskAction(t.id);
      if (!r.ok) return void toast.error(r.error);
      toast.success("Task removed");
      onDone();
    });
  };

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="space-y-1.5">
        <Label htmlFor="tk-title">Task</Label>
        <Input id="tk-title" value={v.title} onChange={(e) => set("title", e.target.value)} maxLength={120} required autoFocus={!t}
          placeholder="e.g. Comment on HR posts" />
      </div>
      <div className="space-y-1.5">
        <Label>How often</Label>
        <div className="flex flex-wrap gap-1.5">
          {TASK_CADENCES.map((o) => (
            <button key={o.key} type="button" onClick={() => set("cadence", o.key)} aria-pressed={v.cadence === o.key}
              className={cn("rounded-full border px-3 py-1 text-xs font-medium", v.cadence === o.key ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground")}>
              {o.label}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-[6rem_1fr] gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="tk-target">Target</Label>
          <Input id="tk-target" type="number" inputMode="numeric" min={1} max={200} value={v.target} onChange={(e) => set("target", e.target.value)} required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="tk-unit">Of what <span className="font-normal text-muted-foreground">(optional)</span></Label>
          <Input id="tk-unit" value={v.unit} onChange={(e) => set("unit", e.target.value)} maxLength={40} placeholder="e.g. comments, invites, posts" />
        </div>
      </div>
      <p className="-mt-2 text-xs text-muted-foreground">
        {v.cadence === "once" ? "A one-off: it leaves the list once done." : `${cadenceLabel(v.cadence)}: ${targetText({ target: Number(v.target) || 1, unit: v.unit.trim() || null, cadence: v.cadence })}.`}{" "}
        Leave &ldquo;Of what&rdquo; empty with a target of 1 for a simple tick box.
      </p>
      <div className="space-y-1.5">
        <Label htmlFor="tk-details">Details <span className="font-normal text-muted-foreground">(optional)</span></Label>
        <Textarea id="tk-details" value={v.details} onChange={(e) => set("details", e.target.value)} maxLength={1000} rows={2}
          placeholder="Why it matters, or how to do it" />
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-border pt-4">
        {t ? (
          <Button type="button" variant="ghost" size="sm" className="text-muted-foreground" onClick={archive} disabled={pending}><Archive /> Remove</Button>
        ) : <span />}
        <Button type="submit" disabled={pending || !v.title.trim()}>{pending && <Loader2 className="animate-spin" />} {t ? "Save" : "Add task"}</Button>
      </div>
    </form>
  );
}
