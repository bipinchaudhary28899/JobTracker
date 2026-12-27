"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { CalendarPlus, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useQuickActions } from "@/components/quick-actions";
import { fetchDay } from "@/lib/actions";
import { activityMeta, contributionLevel } from "@/lib/constants";
import { cn } from "@/lib/utils";

type Day = { date: string; count: number; byType: Record<string, number> };
type DayDetail = Awaited<ReturnType<typeof fetchDay>>;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function iso(d: Date) {
  return d.toISOString().slice(0, 10);
}
function pretty(dateIso: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric", year: "numeric" }) {
  return new Date(dateIso + "T00:00:00Z").toLocaleDateString("en-US", { ...opts, timeZone: "UTC" });
}

export function Heatmap({
  days, year, years, today, streaks,
}: {
  days: Day[];
  year: number;
  years: number[];
  today: string;
  streaks: { current: number; longest: number; totalActiveDays: number };
}) {
  // On narrow screens the year scrolls sideways: open on the current month at the right edge
  // (like LeetCode), or at December for past years, instead of January.
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = strip.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    const cell = el.querySelector<HTMLElement>("[data-today]");
    const box = el.getBoundingClientRect();
    el.scrollLeft = cell
      ? Math.max(0, el.scrollLeft + cell.getBoundingClientRect().right - box.right + 32)
      : el.scrollWidth;
  }, [year, today]);
  const byDate = useMemo(() => new Map(days.map((d) => [d.date, d])), [days]);
  const { openActivity } = useQuickActions();

  // Columns are weeks (Sun → Sat), like GitHub / LeetCode.
  const { weeks, monthLabels } = useMemo(() => {
    const start = new Date(Date.UTC(year, 0, 1));
    const end = new Date(Date.UTC(year, 11, 31));
    const first = new Date(start);
    first.setUTCDate(first.getUTCDate() - first.getUTCDay());
    const weeks: (string | null)[][] = [];
    const monthLabels: { col: number; label: string }[] = [];
    let cursor = new Date(first);
    let col = 0;
    while (cursor <= end) {
      const week: (string | null)[] = [];
      for (let r = 0; r < 7; r++) {
        const inYear = cursor.getUTCFullYear() === year;
        week.push(inYear ? iso(cursor) : null);
        if (inYear && cursor.getUTCDate() === 1) monthLabels.push({ col, label: MONTHS[cursor.getUTCMonth()] });
        cursor = new Date(cursor.getTime() + 86_400_000);
      }
      weeks.push(week);
      col++;
    }
    return { weeks, monthLabels };
  }, [year]);

  const yearTotal = days.reduce((s, d) => s + d.count, 0);
  const activeInYear = days.filter((d) => d.count > 0).length;

  // One shared tooltip instead of 365 popovers.
  const cardRef = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<{ x: number; y: number; date: string } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<DayDetail | null>(null);
  const [loading, startLoading] = useTransition();

  function openDay(date: string) {
    setSelected(date);
    setDetail(null);
    startLoading(async () => {
      try {
        setDetail(await fetchDay(date));
      } catch {
        setDetail([]);
        toast.error("Couldn't load that day. Please try again.");
      }
    });
  }

  function showTip(e: React.MouseEvent<HTMLButtonElement> | React.FocusEvent<HTMLButtonElement>, date: string) {
    const wrap = cardRef.current?.getBoundingClientRect();
    const cell = e.currentTarget.getBoundingClientRect();
    if (!wrap) return;
    setTip({ x: cell.left - wrap.left + cell.width / 2, y: cell.top - wrap.top, date });
  }

  const tipDay = tip ? byDate.get(tip.date) : undefined;

  return (
    <div ref={cardRef} className="surface relative rounded-xl border border-border p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-semibold">
            <span className="text-primary">{yearTotal.toLocaleString()}</span> contributions in {year}
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">Every square is a day of job-search work.</p>
        </div>
        <div className="flex flex-wrap items-center gap-5 text-sm">
          <Stat label="Active days" value={activeInYear} />
          <Stat label="Current streak" value={`${streaks.current}d`} accent />
          <Stat label="Longest streak" value={`${streaks.longest}d`} />
          <div className="flex rounded-md border border-border p-0.5">
            {years.slice(0, 4).map((y) => (
              <Link
                key={y}
                href={y === Number(today.slice(0, 4)) ? "/" : `/?year=${y}`}
                scroll={false}
                className={cn(
                  "rounded px-2.5 py-1 text-xs tabular-nums transition-colors",
                  y === year ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {y}
              </Link>
            ))}
          </div>
        </div>
      </div>

      {/* The strip clips whatever leaves it, so keep 4px on the right for the last week's outline and hover. */}
      <div ref={strip} className="-mr-1 mt-5 overflow-x-auto pb-1 scrollbar-thin" onMouseLeave={() => setTip(null)} onScroll={() => setTip(null)}>
        <div className="min-w-[704px] pr-1">
          <div className="grid gap-[3px] pl-8 text-[11px] text-muted-foreground" style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` }}>
            {weeks.map((_, c) => (
              <div key={c} className="h-4 whitespace-nowrap">{monthLabels.find((m) => m.col === c)?.label}</div>
            ))}
          </div>
          <div className="flex">
            <div className="grid w-8 shrink-0 grid-rows-7 gap-[3px] text-[10px] text-muted-foreground">
              {["", "Mon", "", "Wed", "", "Fri", ""].map((d, i) => (
                <div key={i} className="flex items-center leading-none">{d}</div>
              ))}
            </div>
            <div className="grid flex-1 gap-[3px]" style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` }}>
              {weeks.map((week, c) => (
                <div key={c} className="grid grid-rows-7 gap-[3px]">
                  {week.map((date, r) =>
                    date ? (
                      date > today ? (
                        <div key={r} className="aspect-square rounded-[3px] border border-dashed border-border/60" />
                      ) : (
                        <button
                          key={r}
                          type="button"
                          aria-label={`${pretty(date)}: ${byDate.get(date)?.count ?? 0} contributions`}
                          onMouseEnter={(e) => showTip(e, date)}
                          onFocus={(e) => showTip(e, date)}
                          onBlur={() => setTip(null)}
                          onClick={() => openDay(date)}
                          className={cn(
                            `heat-${contributionLevel(byDate.get(date)?.count ?? 0)}`,
                            "aspect-square rounded-[3px] outline-none transition-transform hover:scale-125 hover:ring-1 hover:ring-foreground/40 focus-visible:ring-2 focus-visible:ring-ring",
                            date === today && "ring-1 ring-primary",
                          )}
                          data-today={date === today ? "" : undefined}
                        />
                      )
                    ) : (
                      <div key={r} className="aspect-square" />
                    ),
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

      </div>

      {tip && (
        <div
          className="pointer-events-none absolute z-20 w-max max-w-64 -translate-x-1/2 -translate-y-full rounded-md border border-border bg-popover px-2.5 py-2 text-xs shadow-lg"
          style={{ left: tip.x, top: tip.y - 6 }}
        >
          <p className="font-medium">
            {tipDay?.count ? `${tipDay.count} contribution${tipDay.count > 1 ? "s" : ""}` : "No activity"}
            <span className="font-normal text-muted-foreground"> · {pretty(tip.date)}</span>
          </p>
          {tipDay && (
            <div className="mt-1.5 space-y-0.5">
              {Object.entries(tipDay.byType).sort((a, b) => b[1] - a[1]).map(([t, n]) => (
                <div key={t} className="flex items-center gap-1.5 text-muted-foreground">
                  <span className="size-1.5 rounded-full" style={{ background: activityMeta(t).color }} />
                  {activityMeta(t).short}
                  <span className="ml-auto pl-3 tabular-nums text-foreground">{n}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
        <span>Click any day to see what you did.</span>
        <div className="flex items-center gap-1.5">
          Less
          {[0, 1, 2, 3, 4].map((l) => <span key={l} className={`heat-${l} size-3 rounded-[3px]`} />)}
          More
        </div>
      </div>

      <Dialog open={selected !== null} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{selected && pretty(selected, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}</DialogTitle>
            <DialogDescription>
              {selected && (byDate.get(selected)?.count ?? 0)} contributions
            </DialogDescription>
          </DialogHeader>
          {loading || !detail ? (
            <div className="flex justify-center py-8"><Loader2 className="animate-spin text-muted-foreground" /></div>
          ) : detail.length === 0 ? (
            <div className="py-6 text-center text-sm text-muted-foreground">
              <Sparkles className="mx-auto mb-2 size-5" /> Nothing logged on this day.
            </div>
          ) : (
            <ol className="relative max-h-80 space-y-3 overflow-y-auto border-l border-border pl-4">
              {detail.map((a) => (
                <li key={a.id} className={cn("relative", !a.counted && "opacity-50")}>
                  <span className="absolute top-1.5 -left-[21px] size-2.5 rounded-full ring-4 ring-popover" style={{ background: activityMeta(a.type).color }} />
                  <p className="text-sm">{a.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {new Date(a.occurred_at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}
                    {" · "}{activityMeta(a.type).short}
                    {a.duration_minutes ? ` · ${a.duration_minutes} min` : ""}
                    {!a.counted && " · not counted"}
                  </p>
                </li>
              ))}
            </ol>
          )}
          {selected && (
            <Button
              variant="outline"
              onClick={() => { const d = selected; setSelected(null); openActivity({ day: d }); }}
            >
              <CalendarPlus /> Log activity for this day
            </Button>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Stat({ label, value, accent }: { label: string; value: string | number; accent?: boolean }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("text-base font-semibold tabular-nums", accent && "text-primary")}>{value}</p>
    </div>
  );
}
