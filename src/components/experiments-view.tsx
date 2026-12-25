"use client";

import { useState, useTransition } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowRight, Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ActionResult } from "@/lib/actions";
import { MAX_GROUPS, TEMPLATES, targetAdvice, type ExperimentResult, type ExperimentsReport, type ExperimentVerdict } from "@/lib/experiments";
import { createExperimentAction, deleteExperimentAction, endExperimentAction, reopenExperimentAction } from "@/lib/experiments-actions";
import { safe } from "@/lib/safe-call";
import { cn } from "@/lib/utils";

const COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)"];
const VERDICTS: Record<ExperimentVerdict, { label: string; tone: string }> = {
  early: { label: "Too early to tell", tone: "text-muted-foreground" },
  ahead: { label: "Ahead, not proven", tone: "text-amber-700 dark:text-amber-400" },
  winner: { label: "Clear winner", tone: "text-emerald-700 dark:text-emerald-400" },
  even: { label: "No clear difference", tone: "text-muted-foreground" },
};
const one = (v: number) => (v > 0 && v < 10 ? v.toFixed(1).replace(/\.0$/, "") : String(Math.round(v)));
const fmt = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** Analytics → application experiments: set one up, see which way of applying brings more callbacks. */
export function Experiments({ report: r }: { report: ExperimentsReport }) {
  const [creating, setCreating] = useState(false);
  return (
    <section className="surface rounded-xl border border-border p-5" aria-labelledby="experiments-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <h2 id="experiments-title" className="font-semibold">Application experiments</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Apply one way for some jobs and another way for others, then see which brings more callbacks.
            {r.usual !== null && ` Your usual rate is ${one(r.usual)}%.`}
          </p>
        </div>
        <Button size="sm" variant={r.experiments.length ? "outline" : "default"} onClick={() => setCreating(true)}><Plus /> New experiment</Button>
      </div>
      {r.experiments.length > 0 && <div className="mt-4 space-y-4">{r.experiments.map((e) => <ExperimentCard key={e.id} e={e} usual={r.usual} />)}</div>}
      {creating && <NewExperiment usual={r.usual} running={r.running} onClose={() => setCreating(false)} />}
    </section>
  );
}

function ExperimentCard({ e, usual }: { e: ExperimentResult; usual: number | null }) {
  const [asking, setAsking] = useState<"end" | "delete" | null>(null);
  const [pending, start] = useTransition();
  const v = VERDICTS[e.verdict];
  const running = e.status === "running";
  // One scale for every group, so the ranges can be compared by eye.
  const max = Math.min(100, Math.max(10, usual ?? 0, ...e.groups.map((g) => (g.high ?? 0) * 1.05)));
  const run = (call: Promise<ActionResult>, done: string) => start(async () => {
    const res = await safe(call);
    if (res.ok) { toast.success(done); setAsking(null); } else toast.error(res.error);
  });
  return (
    <article className="rounded-lg border border-border p-4 text-sm" aria-label={e.name}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="font-semibold">{e.name}</h3>
        <span className={cn("text-xs font-medium", v.tone)}>{v.label}</span>
      </div>
      <p className="text-xs text-muted-foreground">
        {running ? `Running since ${fmt(e.startedOn)}` : `Ran ${fmt(e.startedOn)}${e.endedOn ? ` to ${fmt(e.endedOn)}` : ""}`}, aiming for {e.target} in each group
      </p>
      {e.next && (
        <p className="mt-3 flex items-start gap-2 rounded-md bg-secondary px-3 py-2">
          <ArrowRight className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
          <span><span className="font-medium">Next application: {e.next.label}.</span> Taking the emptiest group each time keeps the comparison fair.</span>
        </p>
      )}
      <ul className="mt-4 space-y-4">
        {e.groups.map((g, i) => (
          <li key={g.id}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="flex min-w-0 items-center gap-2 font-medium">
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: COLORS[i] }} aria-hidden /> {g.label}
              </span>
              <span className="text-xs tabular-nums text-muted-foreground">
                {g.counted ? <><span className="text-sm font-semibold text-foreground">{one(g.rate!)}%</span> called back ({g.callbacks} of {g.counted})</> : "Nothing counted yet"}
              </span>
            </div>
            {g.details && <p className="text-xs text-muted-foreground">{g.details}</p>}
            {g.counted > 0 && (
              <div
                className="relative mt-2 h-3" role="img"
                title={`Probably between ${one(g.low!)}% and ${one(g.high!)}%`} aria-label={`The true rate is probably between ${one(g.low!)}% and ${one(g.high!)}%`}
              >
                <span className="absolute inset-x-0 top-1/2 h-px bg-border" />
                <span className="absolute top-1/2 h-0.5 -translate-y-1/2 rounded-full" style={{ left: `${(g.low! / max) * 100}%`, width: `${((g.high! - g.low!) / max) * 100}%`, background: COLORS[i] }} />
                <span className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-card" style={{ left: `${(g.rate! / max) * 100}%`, background: COLORS[i] }} />
              </div>
            )}
            <p className="mt-1 text-xs tabular-nums text-muted-foreground">
              {g.assigned > e.target ? `${g.assigned} added` : `${g.assigned} of ${e.target} added`}{g.waiting ? `, ${g.waiting} too new to count` : ""}{g.interviews ? `, ${g.interviews} reached an interview` : ""}
              {g.counted > 0 && `. Probably between ${one(g.low!)}% and ${one(g.high!)}%`}
            </p>
          </li>
        ))}
      </ul>
      <p className="mt-4 font-medium">{e.headline}</p>
      <p className="mt-0.5 text-muted-foreground">{e.detail}</p>
      {e.trend.length > 1 && <Trend e={e} />}
      {e.conclusion && <p className="mt-3 border-l-2 border-border pl-3 whitespace-pre-wrap">{e.conclusion}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        {running
          ? <Button size="sm" variant="outline" onClick={() => setAsking("end")}>End experiment</Button>
          : <Button size="sm" variant="outline" disabled={pending} onClick={() => run(reopenExperimentAction(e.id), "Experiment running again")}>Run it again</Button>}
        <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => setAsking("delete")}>Delete</Button>
      </div>
      {asking === "end" && <EndExperiment e={e} pending={pending} onClose={() => setAsking(null)} onEnd={(text) => run(endExperimentAction(e.id, text), "Experiment ended")} />}
      <AlertDialog open={asking === "delete"} onOpenChange={(o) => !o && setAsking(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this experiment?</AlertDialogTitle>
            <AlertDialogDescription>Its groups and result are removed for good. The applications in it stay.{e.status === "running" ? " To keep the result, end it instead." : ""}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={pending} onClick={(ev) => { ev.preventDefault(); run(deleteExperimentAction(e.id), "Experiment deleted"); }}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </article>
  );
}

/** The callback rate so far, week by week. The figures are also in the table under it. */
function Trend({ e }: { e: ExperimentResult }) {
  const data = e.trend.map((t) => ({ week: t.week, ...Object.fromEntries(t.rates.map((x, i) => [`g${i}`, x])) }));
  return (
    <div className="mt-4">
      <p className="text-xs font-medium">Callback rate so far, by week applied</p>
      <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {e.groups.map((g, i) => <li key={g.id} className="flex items-center gap-1.5"><span className="h-0.5 w-3 rounded-full" style={{ background: COLORS[i] }} aria-hidden /> {g.label}</li>)}
      </ul>
      <div className="mt-2 h-40">
        <ResponsiveContainer>
          <LineChart data={data} margin={{ left: -16, right: 8, top: 6 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="week" stroke="var(--muted-foreground)" fontSize={11} tickLine={false} axisLine={false} tickFormatter={fmt} minTickGap={24} />
            <YAxis stroke="var(--muted-foreground)" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(x) => `${x}%`} />
            <Tooltip
              contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }}
              labelStyle={{ color: "var(--foreground)" }} itemStyle={{ color: "var(--foreground)" }}
              labelFormatter={(w) => `Week of ${fmt(String(w))}`} formatter={(x) => `${one(Number(x))}%`}
            />
            {e.groups.map((g, i) => <Line key={g.id} dataKey={`g${i}`} name={g.label} stroke={COLORS[i]} strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />)}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <details className="text-xs">
        <summary className="cursor-pointer text-muted-foreground">Show as a table</summary>
        <div className="mt-2 overflow-x-auto scrollbar-thin">
          <table className="w-full tabular-nums">
            <thead><tr className="text-left text-muted-foreground"><th className="py-1 pr-3 font-medium">Week of</th>{e.groups.map((g) => <th key={g.id} className="py-1 pr-3 font-medium">{g.label}</th>)}</tr></thead>
            <tbody>
              {e.trend.map((t) => (
                <tr key={t.week} className="border-t border-border/50"><td className="py-1 pr-3">{fmt(t.week)}</td>{t.rates.map((x, i) => <td key={e.groups[i].id} className="py-1 pr-3">{x === null ? "None yet" : `${one(x)}%`}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

function EndExperiment({ e, pending, onClose, onEnd }: { e: ExperimentResult; pending: boolean; onClose: () => void; onEnd: (conclusion: string) => void }) {
  const [text, setText] = useState(e.conclusion ?? "");
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>End this experiment?</DialogTitle>
          <DialogDescription>The result stays here, and applications still waiting for a reply keep counting. New ones can&apos;t be added.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(ev) => { ev.preventDefault(); onEnd(text); }}>
          <div className="space-y-1.5">
            <Label htmlFor="conclusion" className="text-xs text-muted-foreground">What did you learn? (optional)</Label>
            <Textarea id="conclusion" rows={3} maxLength={1000} value={text} onChange={(ev) => setText(ev.target.value)} placeholder="Matching the resume was worth the extra time" />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={pending}>{pending && <Loader2 className="animate-spin" />} End experiment</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function NewExperiment({ usual, running, onClose }: { usual: number | null; running: number; onClose: () => void }) {
  const [picked, setPicked] = useState(0);
  const [name, setName] = useState(TEMPLATES[0].name);
  const [groups, setGroups] = useState(TEMPLATES[0].groups.map((g) => ({ ...g })));
  const [target, setTarget] = useState("50");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const pick = (i: number) => { setPicked(i); setName(TEMPLATES[i].name); setGroups(TEMPLATES[i].groups.map((g) => ({ ...g }))); setError(null); };
  const edit = (i: number, part: Partial<(typeof groups)[number]>) => setGroups(groups.map((g, j) => (j === i ? { ...g, ...part } : g)));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New experiment</DialogTitle>
          <DialogDescription>Change one thing only, so you know what made the difference.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(ev) => {
            ev.preventDefault();
            start(async () => {
              const res = await safe(createExperimentAction({ name, target, groups }));
              if (res.ok) { toast.success("Experiment started", { description: "Pick its group on each application you add." }); onClose(); } else setError(res.error);
            });
          }}
        >
          <div className="flex flex-wrap gap-2" role="group" aria-label="Start from">
            {TEMPLATES.map((t, i) => (
              <button
                key={t.title} type="button" aria-pressed={i === picked} onClick={() => pick(i)}
                className={cn("rounded-md border px-2.5 py-1 text-sm transition-colors", i === picked ? "border-primary bg-primary/10" : "border-border text-muted-foreground hover:text-foreground")}
              >
                {t.title}
              </button>
            ))}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ex-name" className="text-xs text-muted-foreground">What are you comparing?</Label>
            <Input id="ex-name" value={name} maxLength={120} required onChange={(ev) => setName(ev.target.value)} placeholder="Short cover note or none" />
          </div>
          <div className="space-y-2.5">
            {groups.map((g, i) => (
              <fieldset key={i} className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor={`ex-g${i}`} className="text-xs text-muted-foreground">Group {i + 1}</Label>
                  {groups.length > 2 && <Button type="button" variant="ghost" size="icon" className="size-6" aria-label={`Remove group ${i + 1}`} onClick={() => setGroups(groups.filter((_, j) => j !== i))}><X className="size-3.5" /></Button>}
                </div>
                <Input id={`ex-g${i}`} value={g.label} maxLength={80} required onChange={(ev) => edit(i, { label: ev.target.value })} placeholder="Name" />
                <Input aria-label={`How to apply in group ${i + 1}`} value={g.details} maxLength={300} onChange={(ev) => edit(i, { details: ev.target.value })} placeholder="How you apply in this group (optional)" />
              </fieldset>
            ))}
            {groups.length < MAX_GROUPS && <Button type="button" variant="ghost" size="sm" onClick={() => setGroups([...groups, { label: "", details: "" }])}><Plus /> Add a group</Button>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ex-target" className="text-xs text-muted-foreground">Applications in each group</Label>
            <Input id="ex-target" type="number" min={10} max={1000} required value={target} onChange={(ev) => setTarget(ev.target.value)} className="w-28" />
            <p className="text-xs text-muted-foreground">{targetAdvice(usual, Number(target))}</p>
          </div>
          {running > 0 && <p className="text-xs text-muted-foreground">You already have {running} running. Each application can be in only one, so they will share your applications.</p>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={pending}>{pending && <Loader2 className="animate-spin" />} Start experiment</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
