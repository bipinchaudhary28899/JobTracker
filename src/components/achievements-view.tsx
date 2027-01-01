import { Lock } from "lucide-react";
import type { CSSProperties } from "react";
import { Badge3D } from "@/components/badge-3d";
import { BadgeTile } from "@/components/badge-tile";
import { ComboTile } from "@/components/combo-tile";
import { RequestButton } from "@/components/premium";
import { type AchievementsView as View, GROUPS, TIER_COLOR, TIER_LABEL, TIERS } from "@/lib/achievements";
import type { FeatureAccess } from "@/lib/features";
import { cn } from "@/lib/utils";

// A group takes as many of the four columns as it has badges, so the small ones share a row.
const SPAN: Record<number, { group: string; tiles: string }> = {
  1: { group: "lg:col-span-1", tiles: "lg:grid-cols-1" },
  2: { group: "lg:col-span-2", tiles: "lg:grid-cols-2" },
  3: { group: "lg:col-span-3", tiles: "lg:grid-cols-3" },
  4: { group: "lg:col-span-4", tiles: "lg:grid-cols-4" },
};

export function AchievementsView({ view, access }: { view: View; access: FeatureAccess }) {
  const { locked, summary } = view;
  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Achievements</h1>
          <p className="mt-1 text-sm text-muted-foreground">One badge for each part of your search. Every badge levels up as your numbers grow.</p>
        </div>
        {!locked && (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
            <span className="tabular-nums"><span className="font-semibold">{summary.earned}</span> of {summary.total} badges</span>
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
              {TIERS.filter((t) => summary.byTier[t]).map((t) => (
                <li key={t} className="flex items-center gap-1.5 tabular-nums">
                  <span className="status-fill size-2 rounded-full" style={{ "--status": TIER_COLOR[t] } as CSSProperties} />
                  {summary.byTier[t]} {TIER_LABEL[t]}
                </li>
              ))}
            </ul>
          </div>
        )}
      </header>

      {locked && (
        <div className="surface flex flex-col gap-6 rounded-xl border border-border p-6 sm:flex-row sm:items-center">
          <div className="flex gap-2">
            <Badge3D badge="applications" tier="gold" eager className="size-20" />
            <Badge3D badge="interviews" tier="platinum" eager className="size-20" />
            <Badge3D badge="apply_streak" tier="diamond" eager className="size-20" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="flex items-center gap-2 text-lg font-semibold"><Lock className="size-4" /> Achievements is a Premium feature</h2>
            <p className="mt-1 max-w-prose text-sm text-muted-foreground">
              Unlock {summary.total + view.combos.length} badges for applications, streaks, interviews, offers and more. Most level up from Bronze to Diamond, all from
              what you already track. Your data stays yours either way: you can still view, export and delete everything.
            </p>
            <div className="mt-4"><RequestButton feature="achievements" requested={access.requested} /></div>
          </div>
        </div>
      )}

      <div className="grid gap-x-4 gap-y-8 lg:grid-cols-4">
        {GROUPS.map((g, i) => {
          const list = view.series.filter((s) => s.group === g.key);
          const span = SPAN[Math.min(list.length, 4)];
          if (!span) return null;
          return (
            <section key={g.key} className={span.group}>
              <h2 className="text-lg font-semibold">{g.label}</h2>
              <p className="text-sm text-muted-foreground">{g.blurb}</p>
              <div className={cn("mt-3 grid gap-3 sm:grid-cols-2 lg:gap-4", span.tiles)}>
                {list.map((s) => <BadgeTile key={s.key} s={s} locked={locked} eager={i === 0} />)}
              </div>
            </section>
          );
        })}
      </div>

      <section id="combinations" className="scroll-mt-24">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <h2 className="text-lg font-semibold">Combinations</h2>
          {!locked && <span className="text-sm tabular-nums text-muted-foreground">{view.combos.filter((c) => c.earned).length} of {view.combos.length} earned</span>}
        </div>
        <p className="text-sm text-muted-foreground">Reach several goals together. Each one is earned once.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-4">
          {view.combos.map((c) => <ComboTile key={c.key} c={c} locked={locked} />)}
        </div>
      </section>
    </div>
  );
}
