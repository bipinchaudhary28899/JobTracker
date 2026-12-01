"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { BrandIcon, type BrandIconName } from "@/components/brand-icons";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import type { AppliedEntry, CalendarEvent } from "@/lib/calendar";
import { outcomeMeta } from "@/lib/constants";
import { cn } from "@/lib/utils";

type Kind = CalendarEvent["kind"];

const KINDS: Record<Kind, { label: string; color: string; icon: BrandIconName }> = {
  interview: { label: "Interviews", color: "#FFB020", icon: "interview" },
  assessment: { label: "Assessments", color: "#FFD166", icon: "assessment" },
  follow_up: { label: "Follow-ups", color: "#22d3ee", icon: "reminder" },
  applied: { label: "Applied", color: "#5AA9FF", icon: "applied" },
};

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function addDays(iso: string, n: number) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const shiftMonth = (month: string, n: number) => {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
};
const fmtDay = (iso: string, opts: Intl.DateTimeFormatOptions) =>
  new Date(iso + "T00:00:00Z").toLocaleDateString("en-US", { ...opts, timeZone: "UTC" });

export function CalendarView({
  month, gridStart, gridEnd, events, appliedByDay, today, timezone, initialDay,
}: {
  month: string; gridStart: string; gridEnd: string; events: CalendarEvent[]; appliedByDay: Record<string, AppliedEntry[]>;
  today: string; timezone: string; initialDay: string;
}) {
  const [selected, setSelected] = useState(initialDay);
  const [mode, setMode] = useState<"day" | "week">("day");
  const [hidden, setHidden] = useState<Set<Kind>>(new Set());

  const fmtTime = (at: string) =>
    new Date(at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: timezone });

  const visible = useMemo(() => events.filter((e) => !hidden.has(e.kind)), [events, hidden]);
  const byDay = useMemo(() => {
    const m = new Map<string, CalendarEvent[]>();
    for (const e of visible) m.set(e.date, [...(m.get(e.date) ?? []), e]);
    return m;
  }, [visible]);

  const days: string[] = [];
  for (let d = gridStart; d <= gridEnd; d = addDays(d, 1)) days.push(d);

  const weekStart = addDays(selected, -((new Date(selected + "T00:00:00Z").getUTCDay() + 6) % 7));
  const agendaDays = mode === "day" ? [selected] : Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const counts = (Object.keys(KINDS) as Kind[]).map((k) => ({
    kind: k,
    n: events.filter((e) => e.kind === k && e.date.startsWith(month))
      .reduce((s, e) => s + (e.kind === "applied" ? appliedByDay[e.date]?.length ?? 0 : 1), 0),
  }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Calendar</h1>
          <p className="text-sm text-muted-foreground">Interviews, assessments, follow-ups and the days you applied. Times in {timezone}.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <a href="/api/export/calendar" download>
              <BrandIcon name="download" dot={false} /> Download .ics
            </a>
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" asChild aria-label="Previous month">
            <Link href={`/calendar?month=${shiftMonth(month, -1)}`}><ChevronLeft /></Link>
          </Button>
          <h2 className="min-w-40 text-center text-lg font-semibold">{fmtDay(`${month}-01`, { month: "long", year: "numeric" })}</h2>
          <Button variant="ghost" size="icon" asChild aria-label="Next month">
            <Link href={`/calendar?month=${shiftMonth(month, 1)}`}><ChevronRight /></Link>
          </Button>
          {!today.startsWith(month) && (
            <Button variant="outline" size="sm" asChild className="ml-1"><Link href="/calendar">Today</Link></Button>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {counts.map(({ kind, n }) => {
            const k = KINDS[kind];
            const off = hidden.has(kind);
            return (
              <button
                key={kind}
                onClick={() => setHidden((h) => { const x = new Set(h); if (off) x.delete(kind); else x.add(kind); return x; })}
                className={cn(
                  "flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs transition-opacity",
                  off ? "opacity-40" : "hover:bg-accent/40",
                )}
                aria-pressed={!off}
                title={off ? `Show ${k.label.toLowerCase()}` : `Hide ${k.label.toLowerCase()}`}
              >
                <span className="size-2 rounded-full" style={{ background: k.color }} />
                {k.label}
                <span className="tabular-nums text-muted-foreground">{n}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px] [&>*]:min-w-0">
        <div className="surface overflow-hidden rounded-xl border border-border">
          <div className="grid grid-cols-7 border-b border-border text-center text-[11px] font-medium text-muted-foreground uppercase">
            {WEEKDAYS.map((w) => <div key={w} className="py-2">{w}</div>)}
          </div>
          <div className="grid grid-cols-7">
            {days.map((d, i) => {
              const items = byDay.get(d) ?? [];
              const inMonth = d.startsWith(month);
              const isSel = d === selected;
              const isToday = d === today;
              const inWeek = mode === "week" && d >= weekStart && d <= addDays(weekStart, 6);
              return (
                <div
                  key={d}
                  onClick={() => setSelected(d)}
                  className={cn(
                    "min-h-16 cursor-pointer border-border p-1 transition-colors sm:min-h-28 sm:p-1.5",
                    i % 7 !== 6 && "border-r",
                    i < days.length - 7 && "border-b",
                    !inMonth && "bg-background/40",
                    isSel ? "bg-primary/[0.07]" : inWeek ? "bg-accent/30" : "hover:bg-accent/30",
                  )}
                >
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setSelected(d); }}
                    aria-label={fmtDay(d, { weekday: "long", month: "long", day: "numeric" })}
                    aria-pressed={isSel}
                    className={cn(
                      "grid size-6 place-items-center rounded-full text-xs tabular-nums",
                      !inMonth && "text-muted-foreground/50",
                      isToday && "bg-primary font-semibold text-primary-foreground",
                      isSel && !isToday && "ring-1 ring-primary",
                    )}
                  >
                    {Number(d.slice(8))}
                  </button>
                  {/* Phones: dots. Larger screens: chips. */}
                  <div className="mt-1 flex flex-wrap gap-0.5 sm:hidden">
                    {items.slice(0, 4).map((e) => <span key={e.id} className="size-1.5 rounded-full" style={{ background: KINDS[e.kind].color }} />)}
                  </div>
                  <div className="mt-1 hidden space-y-0.5 sm:block">
                    {items.slice(0, 3).map((e) => <Chip key={e.id} e={e} time={e.at ? fmtTime(e.at) : null} />)}
                    {items.length > 3 && <p className="px-1 text-[11px] text-muted-foreground">+{items.length - 3} more</p>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <aside className="surface flex flex-col rounded-xl border border-border">
          <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
            <div>
              <p className="font-semibold">
                {mode === "day"
                  ? fmtDay(selected, { weekday: "long", month: "short", day: "numeric" })
                  : `Week of ${fmtDay(weekStart, { month: "short", day: "numeric" })}`}
              </p>
              <p className="text-xs text-muted-foreground">{selected === today ? "Today" : "Agenda"}</p>
            </div>
            <div className="flex rounded-md border border-border p-0.5">
              {(["day", "week"] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setMode(m)}
                  className={cn("rounded px-2.5 py-1 text-xs capitalize", mode === m ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground")}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
          <div className="max-h-[640px] flex-1 overflow-y-auto p-2 scrollbar-thin">
            {agendaDays.every((d) => !(byDay.get(d)?.length)) ? (
              <p className="px-2 py-10 text-center text-sm text-muted-foreground">
                Nothing on {mode === "day" ? "this day" : "this week"}. Add interview rounds or follow-up dates to applications and they show up here.
              </p>
            ) : (
              agendaDays.map((d) => {
                const items = byDay.get(d) ?? [];
                if (!items.length) return null;
                return (
                  <section key={d} className="mb-2">
                    {mode === "week" && (
                      <button
                        className={cn("px-2 pt-2 pb-1 text-xs font-medium", d === today ? "text-primary" : "text-muted-foreground")}
                        onClick={() => { setSelected(d); setMode("day"); }}
                      >
                        {fmtDay(d, { weekday: "short", month: "short", day: "numeric" })}
                      </button>
                    )}
                    <ul className="space-y-1">
                      {items.map((e) => <AgendaItem key={e.id} e={e} time={e.at ? fmtTime(e.at) : null} applied={appliedByDay[e.date] ?? []} />)}
                    </ul>
                  </section>
                );
              })
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

const href = (e: CalendarEvent) => (e.applicationId ? `/applications?open=${e.applicationId}` : null);

function Chip({ e, time }: { e: CalendarEvent; time: string | null }) {
  const k = KINDS[e.kind];
  const inner = (
    <span
      className="flex items-center gap-1 truncate rounded px-1 py-0.5 text-[11px] leading-tight"
      style={{ background: `${k.color}1a`, color: k.color }}
      title={`${e.title}${e.subtitle ? ` — ${e.subtitle}` : ""}`}
    >
      {time && <span className="shrink-0 tabular-nums opacity-80">{time.replace(":00", "").replace(" ", "").toLowerCase()}</span>}
      {/* Cells are narrow: the colour says what kind it is, so show the company (or the applied count). */}
      <span className="truncate">{e.kind === "applied" ? e.title.replace("Applied to ", "") : e.title.split(" · ").pop()}</span>
    </span>
  );
  const link = href(e);
  return link ? (
    <Link href={link} onClick={(ev) => ev.stopPropagation()} className="block hover:brightness-125">{inner}</Link>
  ) : (
    <div>{inner}</div>
  );
}

function AgendaItem({ e, time, applied }: { e: CalendarEvent; time: string | null; applied: AppliedEntry[] }) {
  const k = KINDS[e.kind];
  const body = (
    <div className="flex items-start gap-3 rounded-lg px-2 py-2 hover:bg-accent/40">
      <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg" style={{ color: k.color, background: `${k.color}14` }}>
        <BrandIcon name={k.icon} className="size-[18px]" dot={false} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{e.title}</p>
        {e.subtitle && <p className="truncate text-xs text-muted-foreground">{e.subtitle}</p>}
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
          <span className="tabular-nums">{time ?? "All day"}</span>
          {(e.kind === "interview" || e.kind === "assessment") && e.status && (
            <span style={{ color: outcomeMeta(e.status).color }}>· {outcomeMeta(e.status).label}</span>
          )}
          {e.kind === "follow_up" && e.status && <StatusBadge status={e.status} className="px-1.5 py-0 text-[10px]" />}
        </div>
      </div>
    </div>
  );
  if (e.kind === "applied" && applied.length > 1) {
    return (
      <li>
        {body}
        <ul className="mb-1 ml-[52px] space-y-0.5 border-l border-border pl-3">
          {applied.map((a) => (
            <li key={a.id}>
              <Link href={`/applications?open=${a.id}`} className="flex items-center gap-2 py-0.5 text-xs hover:text-primary">
                <span className="truncate">{a.company}</span>
                <span className="truncate text-muted-foreground">{a.title}</span>
              </Link>
            </li>
          ))}
        </ul>
      </li>
    );
  }
  const link = href(e);
  return <li>{link ? <Link href={link} className="block">{body}</Link> : body}</li>;
}
