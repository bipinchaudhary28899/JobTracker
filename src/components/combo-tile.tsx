"use client";

import { format, parseISO } from "date-fns";
import { Check, Lock } from "lucide-react";
import type { CSSProperties } from "react";
import { Badge3D } from "@/components/badge-3d";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { type ComboView, TIER_COLOR } from "@/lib/achievements";
import { cn } from "@/lib/utils";

const day = (iso: string) => format(parseISO(iso), "d MMM yyyy");
const colour = (c: ComboView) => ({ "--status": TIER_COLOR[c.tier] }) as CSSProperties;

/** One segment per goal, each filling up as it gets closer. */
function GoalBar({ c, className }: { c: ComboView; className?: string }) {
  return (
    <span className={cn("flex gap-1", className)} aria-hidden>
      {c.parts.map((p) => (
        <span key={p.label} className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
          <span className={cn("status-fill block h-full rounded-full", !p.done && "opacity-60")} style={{ ...colour(c), width: `${Math.floor(p.progress * 100)}%` }} />
        </span>
      ))}
    </span>
  );
}

/** A badge for several goals together. Opens to show each goal and how far along it is. */
export function ComboTile({ c, locked }: { c: ComboView; locked: boolean }) {
  const done = c.parts.filter((p) => p.done).length;
  const state = c.earned ? "Earned" : locked ? "Premium" : "Not earned yet";
  const goals = c.parts.length > 2 ? `Gold in all ${c.parts.length} categories` : c.parts.map((p) => `${p.goal} ${p.label.toLowerCase()}`).join(" + ");
  return (
    <Dialog>
      <DialogTrigger
        id={c.key}
        className="surface relative flex w-full scroll-mt-24 cursor-pointer items-center gap-4 rounded-xl border border-border p-4 text-left outline-none transition-colors hover:border-foreground/20 focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Badge3D badge={c.key} tier={c.tier} reached={c.earned} className="size-20 lg:size-24" />
        <span className="flex w-full min-w-0 flex-col">
          <span className="font-semibold leading-tight">{c.name}</span>
          <span className={cn("mt-0.5 flex items-center gap-1 text-sm font-medium", c.earned ? "status-ink" : "text-muted-foreground")} style={c.earned ? colour(c) : undefined}>
            {locked && <Lock className="size-3" />} {state}
          </span>
          {!locked && <GoalBar c={c} className="mt-2.5" />}
          <span className="mt-2 text-xs tabular-nums text-muted-foreground">{goals}{!locked && !c.earned && ` · ${done} of ${c.parts.length} done`}</span>
        </span>
        {c.fresh && <span className="absolute right-3 top-3 rounded-full bg-primary/12 px-2 py-0.5 text-[11px] font-medium text-primary">New</span>}
      </DialogTrigger>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md sm:p-6">
        <DialogHeader className="items-center text-center">
          <Badge3D badge={c.key} tier={c.tier} reached={c.earned} large eager className="size-44" />
          <DialogTitle className="mt-2 text-xl font-semibold">{c.name}</DialogTitle>
          {c.earned && <p className="status-ink text-sm font-medium" style={colour(c)}>Earned{c.earnedAt && ` on ${day(c.earnedAt)}`}</p>}
          <DialogDescription className="max-w-sm text-balance">{c.description}</DialogDescription>
        </DialogHeader>
        <ul className="mt-1 space-y-3 border-t border-border pt-4">
          {c.parts.map((p) => (
            <li key={p.label}>
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="flex items-center gap-1.5">
                  {p.done && <Check className="status-ink size-4 shrink-0" style={colour(c)} aria-label="Done" />}
                  {p.label}
                </span>
                <span className="shrink-0 tabular-nums text-muted-foreground">{p.status}</span>
              </div>
              {!locked && (
                <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                  <span className={cn("status-fill block h-full rounded-full", !p.done && "opacity-60")} style={{ ...colour(c), width: `${Math.floor(p.progress * 100)}%` }} />
                </span>
              )}
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
