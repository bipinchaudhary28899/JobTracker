"use client";

import Link from "next/link";
import { Plus } from "lucide-react";
import { Badge3D } from "@/components/badge-3d";
import { JtLoader } from "@/components/jt-loader";
import { badgeKey, TIER_COLOR, TIER_LABEL, type TopBadge } from "@/lib/achievements";

/** What a locked (free) plan sees here: badges it could have. */
const SAMPLES = [["applications", "gold"], ["interviews", "platinum"], ["apply_streak", "diamond"]] as const;

/**
 * Profile strip: the highest badges so far, then a + that opens /achievements. On a locked (free)
 * plan it shows a few blank badges and the + leads to the upgrade prompt there.
 */
export function TopBadges({ badges, earned, total, locked }: { badges: TopBadge[]; earned: number; total: number; locked: boolean }) {
  const more = Math.max(earned - badges.length, 0);
  return (
    <section className="surface rounded-xl border border-border p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">Top badges</h2>
        <Link href="/achievements" className="text-xs text-muted-foreground hover:text-foreground">
          {locked ? "Premium" : `${earned} of ${total} earned`}
        </Link>
      </div>
      <div className="scrollbar-thin -mx-1 mt-3 flex items-start gap-3 overflow-x-auto overflow-y-hidden px-1 pb-1">
        {locked
          ? SAMPLES.map(([badge, tier]) => (
              <div key={badge} className="flex w-[84px] shrink-0 flex-col items-center text-center">
                <Badge3D badge={badge} tier={tier} reached={false} className="size-20" />
                <span className="mt-1.5 text-[11px] text-muted-foreground">{TIER_LABEL[tier]}</span>
              </div>
            ))
          : badges.map((b) => (
              <Link key={b.id} href={`/achievements#${badgeKey(b.id)}`} title={b.title} className="flex w-[84px] shrink-0 flex-col items-center text-center">
                <Badge3D badge={badgeKey(b.id)} tier={b.tier} className="size-20" />
                <span className="mt-1.5 text-xs font-medium leading-tight">{b.series}</span>
                <span className="status-ink mt-0.5 text-[11px]" style={{ "--status": TIER_COLOR[b.tier] } as React.CSSProperties}>{TIER_LABEL[b.tier]}</span>
              </Link>
            ))}
        {!locked && badges.length === 0 && (
          <p className="self-center text-sm text-muted-foreground">No badges yet. Your first could be a 10-day streak, 20 applications in one day or 3 interviews.</p>
        )}
        <Link
          href="/achievements"
          aria-label={locked ? "See achievements (Premium)" : more ? `See ${more} more badges` : "See all achievements"}
          title="See all achievements"
          className="flex w-[84px] shrink-0 flex-col items-center text-center"
        >
          <span className="my-2 grid size-16 place-items-center rounded-full border border-dashed border-border bg-accent/30 text-muted-foreground transition-colors hover:border-primary hover:text-primary">
            <Plus className="size-6" />
          </span>
          <span className="mt-1.5 text-[11px] text-muted-foreground">{more ? `${more} more` : "See all"}</span>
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
