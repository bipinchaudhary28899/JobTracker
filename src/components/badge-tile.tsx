"use client";

import { format, parseISO } from "date-fns";
import { Lock } from "lucide-react";
import type { CSSProperties } from "react";
import { Badge3D } from "@/components/badge-3d";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { type BadgeView, type SeriesView, type Tier, TIER_COLOR, TIER_LABEL } from "@/lib/achievements";
import { cn } from "@/lib/utils";

const day = (iso: string) => format(parseISO(iso), "d MMM yyyy");
const num = (n: number) => n.toLocaleString("en-IN");
const status = (tier: Tier) => ({ "--status": TIER_COLOR[tier] }) as CSSProperties;

const nextLevel = (s: SeriesView) => (s.next ? s.badges.find((b) => b.threshold === s.next!.threshold) : undefined);
const goal = (s: SeriesView, b: BadgeView) => (s.key === "response_rate" ? b.label : num(b.threshold));

/** "414 of 500 for Platinum", or why there's no number yet, or that there's nothing left to reach. */
function progressText(s: SeriesView) {
  const next = nextLevel(s);
  if (s.percentHint) return s.display;
  if (!next) return `${s.display} · highest level`;
  return `${s.display} of ${goal(s, next)} for ${TIER_LABEL[next.tier]}`;
}

/** One segment per level, filled in the level's own colour; the one being worked on fills up as you go. */
function LevelBar({ s, className }: { s: SeriesView; className?: string }) {
  const next = nextLevel(s);
  return (
    <span className={cn("flex gap-1", className)} aria-hidden>
      {s.badges.map((b) => (
        <span key={b.id} className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
          <span
            className="status-fill block h-full rounded-full"
            style={{ ...status(b.tier), width: b.earned ? "100%" : b === next ? `${Math.round(s.next!.progress * 100)}%` : 0 }}
          />
        </span>
      ))}
    </span>
  );
}

/** A badge at its current level. Opens to show all of its levels, when each was reached and what's next. */
export function BadgeTile({ s, locked, eager }: { s: SeriesView; locked: boolean; eager?: boolean }) {
  const shown = s.current ?? s.badges[0];
  const level = s.current ? TIER_LABEL[s.current.tier] : locked ? "Premium" : "Not earned yet";
  const top = s.badges[s.badges.length - 1];
  return (
    <Dialog>
      <DialogTrigger
        id={s.key}
        className="surface relative flex w-full scroll-mt-24 cursor-pointer items-center gap-4 rounded-xl border border-border p-4 text-left outline-none transition-colors hover:border-foreground/20 focus-visible:ring-2 focus-visible:ring-ring lg:flex-col lg:gap-3 lg:px-5 lg:pb-5 lg:pt-6 lg:text-center"
      >
        <Badge3D badge={s.key} tier={shown.tier} reached={!!s.current} eager={eager} className="size-20 lg:size-32" />
        <span className="flex w-full min-w-0 flex-col">
          <span className="flex items-baseline justify-between gap-2 lg:flex-col lg:items-center lg:gap-0">
            <span className="truncate font-semibold">{s.name}</span>
            <span
              className={cn("flex shrink-0 items-center gap-1 text-sm font-medium", s.current ? "status-ink" : "text-muted-foreground")}
              style={s.current ? status(s.current.tier) : undefined}
            >
              {locked && <Lock className="size-3" />} {level}
            </span>
          </span>
          {!locked && <LevelBar s={s} className="mt-2.5" />}
          <span className="mt-2 text-xs tabular-nums text-muted-foreground">{locked ? `Up to ${top.title}` : progressText(s)}</span>
        </span>
        {s.fresh && <span className="absolute right-3 top-3 hidden rounded-full bg-primary/12 px-2 py-0.5 text-[11px] font-medium text-primary lg:block">New</span>}
      </DialogTrigger>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl sm:p-6">
        <Levels s={s} locked={locked} />
      </DialogContent>
    </Dialog>
  );
}

function Levels({ s, locked }: { s: SeriesView; locked: boolean }) {
  const shown = s.current ?? s.badges[0];
  const next = nextLevel(s);
  return (
    <>
      <DialogHeader className="items-center text-center">
        <Badge3D badge={s.key} tier={shown.tier} reached={!!s.current} large eager className="size-44" />
        <DialogTitle className="mt-2 text-xl font-semibold">{s.name}</DialogTitle>
        {s.current && (
          <p className="status-ink text-sm font-medium" style={status(s.current.tier)}>
            {TIER_LABEL[s.current.tier]}{s.current.earnedAt && ` since ${day(s.current.earnedAt)}`}
          </p>
        )}
        <DialogDescription className="max-w-sm text-balance">{s.description}</DialogDescription>
      </DialogHeader>
      {!locked && (
        <div className="mx-auto w-full max-w-sm text-center">
          <LevelBar s={s} />
          <p className="mt-2 text-sm tabular-nums">{progressText(s)}</p>
        </div>
      )}
      <ol className="mt-1 flex justify-center gap-2 border-t border-border pt-5">
        {s.badges.map((b) => (
          <li key={b.id} className="flex w-1/5 min-w-0 flex-col items-center text-center">
            <Badge3D badge={s.key} tier={b.tier} reached={b.earned} className="size-14 sm:size-20" />
            <span className={cn("mt-1.5 text-xs font-medium", b.earned ? "status-ink" : "text-muted-foreground")} style={b.earned ? status(b.tier) : undefined}>
              {TIER_LABEL[b.tier]}
            </span>
            <span className="mt-0.5 text-[11px] leading-tight tabular-nums text-muted-foreground">
              {b.earned ? (b.earnedAt ? day(b.earnedAt) : "Reached") : b === next && !s.percentHint ? `${num(s.next!.remaining)}${s.key === "response_rate" ? " points" : ""} to go` : goal(s, b)}
            </span>
          </li>
        ))}
      </ol>
    </>
  );
}
