"use client";

import Link from "next/link";
import { Plus } from "lucide-react";
import { Badge3D, BadgeDefs } from "@/components/badge-3d";
import { JtLoader } from "@/components/jt-loader";
import { TIER_COLOR, TIER_LABEL, type TopBadge } from "@/lib/achievements";

/**
 * Profile strip: the best badges earned so far, then a + that opens /achievements. On a locked
 * (free) plan it shows a few locked badges and the + leads to the upgrade prompt there.
 */
export function TopBadges({ badges, earned, total, locked }: { badges: TopBadge[]; earned: number; total: number; locked: boolean }) {
  const more = Math.max(earned - badges.length, 0);
  return (
    <section className="surface rounded-xl border border-border p-5">
      <BadgeDefs />
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">Top badges</h2>
        <Link href="/achievements" className="text-xs text-muted-foreground hover:text-foreground">
          {locked ? "Premium" : `${earned} of ${total} earned`}
        </Link>
      </div>
      <div className="scrollbar-thin -mx-1 mt-3 flex items-start gap-3 overflow-x-auto overflow-y-hidden px-1 pb-1">
        {locked
          ? (["gold", "platinum", "diamond"] as const).map((t, i) => (
              <div key={t} className="flex w-[84px] shrink-0 flex-col items-center text-center">
                <Badge3D tier={t} shape={(["hex", "shield", "round"] as const)[i]} icon={(["applied", "interview", "streak"] as const)[i]} label="?" earned={false} padlock size={72} title="Premium badge" />
                <span className="mt-1 text-[11px] text-muted-foreground">{TIER_LABEL[t]}</span>
              </div>
            ))
          : badges.map((b) => (
              <Link key={b.id} href="/achievements" className="flex w-[84px] shrink-0 flex-col items-center text-center">
                <Badge3D tier={b.tier} shape={b.shape} icon={b.icon} label={b.label} earned size={72} title={`${b.title} · ${b.series} · ${TIER_LABEL[b.tier]}`} />
                <span className="mt-1 line-clamp-2 text-[11px] font-medium leading-tight">{b.title}</span>
                <span className="status-ink text-[10px]" style={{ "--status": TIER_COLOR[b.tier] } as React.CSSProperties}>{TIER_LABEL[b.tier]}</span>
              </Link>
            ))}
        {!locked && badges.length === 0 && (
          <p className="self-center text-sm text-muted-foreground">No badges yet. Your first application earns one.</p>
        )}
        <Link
          href="/achievements"
          aria-label={locked ? "See achievements (Premium)" : more ? `See ${more} more badges` : "See all achievements"}
          title="See all achievements"
          className="flex w-[84px] shrink-0 flex-col items-center text-center"
        >
          <span className="mt-1.5 grid size-[64px] place-items-center rounded-full border border-dashed border-border bg-accent/30 text-muted-foreground transition-colors hover:border-primary hover:text-primary">
            <Plus className="size-6" />
          </span>
          <span className="mt-2 text-[11px] text-muted-foreground">{more ? `${more} more` : "See all"}</span>
        </Link>
      </div>
    </section>
  );
}

/** Shown while the badges are worked out (they stream in after the rest of the profile). */
export function TopBadgesLoading() {
  return (
    <section className="surface rounded-xl border border-border p-5">
      <h2 className="font-semibold">Top badges</h2>
      <JtLoader label="Counting your badges" size={34} className="h-[132px]" />
    </section>
  );
}
