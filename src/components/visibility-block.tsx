"use client";

import { useState, useTransition } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import type { Visibility, VisibilityRow } from "@/lib/visibility";
import { saveCountsAction } from "@/lib/visibility-actions";

type Point = { day: string; value: number };
const dayText = (day: string) => new Date(day).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const TREND = { up: "text-emerald-700 dark:text-emerald-400", down: "text-amber-700 dark:text-amber-400", same: "text-muted-foreground" };

/** Inside a platform's card: the counts only that site shows, how they moved, and the form to add new ones. */
export function VisibilityBlock({ view: v }: { view: Visibility }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="@container mt-4 border-t border-border pt-4" aria-label={`${v.site}: ${v.title}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h4 className="font-medium">{v.title}</h4>
          {v.read && <p className="text-xs text-muted-foreground">{v.read}</p>}
        </div>
        {v.read && <Button size="sm" variant="outline" className={cn(v.due && "border-primary/60 text-primary")} onClick={() => setOpen(true)}>{v.due ? "Add this week's" : "Update"}</Button>}
      </div>
      {v.read && (
        <ul className="mt-2">
          {v.rows.map((r) => (
            <Row key={r.key} row={r} points={v.entries.flatMap((e) => (r.key in e.values ? [{ day: e.day, value: e.values[r.key] }] : [])).slice(0, 12).reverse()} />
          ))}
        </ul>
      )}
      <p className="mt-1.5 text-muted-foreground">{v.text}</p>
      {!v.read && <Button size="sm" variant="outline" className="mt-3" onClick={() => setOpen(true)}>Add numbers</Button>}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Your {v.site} numbers</DialogTitle>
            <DialogDescription>{v.where}</DialogDescription>
          </DialogHeader>
          {open && <NumbersForm view={v} onDone={() => setOpen(false)} />}
        </DialogContent>
      </Dialog>
    </section>
  );
}

/** Pointing at the line shows that day's number in place of the newest. */
function Row({ row: r, points }: { row: VisibilityRow; points: Point[] }) {
  const [at, setAt] = useState<number | null>(null);
  const picked = at === null ? null : points[at];
  return (
    <li className="flex items-center gap-3 py-1.5">
      <div className="min-w-0 flex-1">
        <p>{r.label}</p>
        {r.period && <p className="text-xs text-muted-foreground">{r.period}</p>}
      </div>
      {points.length > 2 && <Trend label={r.label} points={points} at={at} onPoint={setAt} />}
      <div className="min-w-18 shrink-0 text-right">
        <p className={cn("tabular-nums", r.value ? "text-base/6 font-semibold" : "text-muted-foreground")}>{picked ? picked.value.toLocaleString("en-US") : r.value ?? "Not added"}</p>
        {(picked || r.change) && (
          <p className={cn("text-xs tabular-nums", picked || !r.trend ? "text-muted-foreground" : TREND[r.trend])}>{picked ? `on ${dayText(picked.day)}` : r.change}</p>
        )}
      </div>
    </li>
  );
}

const W = 88, H = 32, PAD = 5;

/** The last entries as a line, spaced by date: grey, with the newest in the accent colour. */
function Trend({ label, points, at, onPoint }: { label: string; points: Point[]; at: number | null; onPoint: (i: number | null) => void }) {
  const first = Date.parse(points[0].day), span = Date.parse(points[points.length - 1].day) - first;
  const top = Math.max(...points.map((p) => p.value));
  // The scale covers at least a fifth of the number, so a tiny change doesn't look like a big one.
  const low = Math.min(top * 0.8, ...points.map((p) => p.value));
  const xy = points.map((p) => ({
    x: PAD + ((Date.parse(p.day) - first) / span) * (W - 2 * PAD),
    y: top === low ? H / 2 : H - PAD - ((p.value - low) / (top - low)) * (H - 2 * PAD),
  }));
  const dot = xy[at ?? xy.length - 1];
  const nearest = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * W;
    onPoint(xy.reduce((best, p, i) => (Math.abs(p.x - x) < Math.abs(xy[best].x - x) ? i : best), 0));
  };
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="hidden h-6 w-16 shrink-0 touch-pan-y @min-[17.5rem]:block @sm:h-8 @sm:w-22" role="img"
      aria-label={`${label} over time: ${points.map((p) => `${p.value.toLocaleString("en-US")} on ${dayText(p.day)}`).join(", ")}`}
      onPointerMove={nearest} onPointerDown={nearest} onPointerLeave={() => onPoint(null)}>
      <polyline points={xy.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="var(--muted-foreground)" strokeOpacity={0.6} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={dot.x} cy={dot.y} r={3.5} fill="var(--primary)" stroke="var(--card)" strokeWidth={1.5} />
    </svg>
  );
}

function NumbersForm({ view: v, onDone }: { view: Visibility; onDone: () => void }) {
  const [day, setDay] = useState(v.today);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [pending, start] = useTransition();
  const saved = v.entries.find((e) => e.day === day)?.values ?? {};
  const was = (key: string) => (key in saved ? String(saved[key]) : "");
  // Only what differs from that day's saved numbers is sent. An emptied box removes its number.
  const changed = Object.fromEntries(v.rows.map((r) => [r.key, (typed[r.key] ?? was(r.key)).trim()]).filter(([key, text]) => text !== was(key)));
  const type = (key: string, text: string) => {
    setTyped((t) => ({ ...t, [key]: text }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };
  const save = () => start(async () => {
    const r = await saveCountsAction(day, changed);
    setErrors(r.ok ? {} : r.fieldErrors ?? {});
    if (!r.ok) return void toast.error(r.error);
    toast.success("Numbers saved");
    onDone();
  });

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <Button asChild variant="outline" size="sm"><a href={v.url} target="_blank" rel="noreferrer"><ExternalLink /> Open {v.site}</a></Button>
      <div className="space-y-1.5">
        <Label htmlFor="vn-day">Day you read them</Label>
        <Input id="vn-day" type="date" max={v.today} value={day} onChange={(e) => setDay(e.target.value)} required />
      </div>
      {v.rows.map((r) => (
        <div key={r.key} className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-3">
            <Label htmlFor={`vn-${r.key}`}>{r.label}</Label>
            {r.value && !was(r.key) && <span className="text-xs tabular-nums text-muted-foreground">Last time {r.value}</span>}
          </div>
          <Input id={`vn-${r.key}`} inputMode="numeric" autoComplete="off" maxLength={14} value={typed[r.key] ?? was(r.key)}
            onChange={(e) => type(r.key, e.target.value)} aria-invalid={!!errors[r.key]} aria-describedby={`vn-${r.key}-hint`} />
          <p id={`vn-${r.key}-hint`} className={cn("text-xs", errors[r.key] ? "text-destructive" : "text-muted-foreground")}>{errors[r.key]?.[0] ?? r.hint}</p>
        </div>
      ))}
      <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
        <p className="text-xs text-muted-foreground">{Object.keys(saved).length ? "Already saved for this day. Clear a box to remove its number." : "Leave a box empty if you don't have it."}</p>
        <Button type="submit" disabled={pending || !day || !Object.keys(changed).length}>{pending && <Loader2 className="animate-spin" />} Save</Button>
      </div>
    </form>
  );
}
