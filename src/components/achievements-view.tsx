import { format, parseISO } from "date-fns";
import { Lock, Sparkles } from "lucide-react";
import { Badge3D, BadgeDefs } from "@/components/badge-3d";
import { RequestButton } from "@/components/premium";
import { type AchievementsView as View, GROUPS, type SeriesView, TIER_COLOR, TIER_LABEL, TIERS } from "@/lib/achievements";
import type { FeatureAccess } from "@/lib/features";
import { cn } from "@/lib/utils";

const day = (iso: string) => format(parseISO(iso), "d MMM yyyy");

function SeriesCard({ s, locked }: { s: SeriesView; locked: boolean }) {
  const nextIdx = s.badges.findIndex((b) => !b.earned);
  const earned = s.badges.filter((b) => b.earned).length;
  // Response rate shows a hint ("Needs 25 applications") instead of a value until there's enough data.
  const hint = s.display && s.percentHint ? s.display : null;
  return (
    <section className="surface rounded-xl border border-border p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <h3 className="font-semibold">{s.name}</h3>
          <p className="mt-0.5 text-sm text-muted-foreground">{s.description}</p>
        </div>
        {!locked && (
          <div className="text-right">
            <div className="text-2xl font-semibold tabular-nums leading-none">{hint || s.value === null ? "–" : s.display}</div>
            <div className="mt-1 text-xs text-muted-foreground">{earned} of {s.badges.length} earned</div>
          </div>
        )}
      </div>

      {!locked && s.next && (
        <div className="mt-3">
          <div className="flex justify-between gap-3 text-xs text-muted-foreground">
            <span>Next: <span className="font-medium text-foreground">{s.next.title}</span></span>
            <span className="tabular-nums">
              {hint ?? (s.key === "response_rate" ? `${s.next.remaining} points to go` : `${s.next.remaining.toLocaleString("en-IN")} to go`)}
            </span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full"
              style={{ width: `${Math.round(s.next.progress * 100)}%`, background: TIER_COLOR[s.badges[nextIdx]?.tier ?? "bronze"] }}
            />
          </div>
        </div>
      )}
      {!locked && !s.next && <p className="mt-3 text-xs font-medium text-primary">Every badge in this set earned.</p>}

      <div className="scrollbar-thin -mx-1 mt-4 flex gap-3 overflow-x-auto overflow-y-hidden px-1 pb-1 pt-1">
        {s.badges.map((b, i) => {
          const isNext = !locked && i === nextIdx;
          const sub = b.earned ? (b.earnedAt ? day(b.earnedAt) : "Earned") : isNext ? `${Math.round((s.next?.progress ?? 0) * 100)}%` : TIER_LABEL[b.tier];
          return (
            <div key={b.id} className="flex w-[92px] shrink-0 flex-col items-center text-center">
              <Badge3D
                tier={b.tier} shape={s.shape} icon={s.icon} label={b.label} earned={b.earned} padlock={locked}
                progress={isNext ? s.next?.progress ?? 0 : null} size={84}
                title={`${b.title} · ${TIER_LABEL[b.tier]}${b.earned ? (b.earnedAt ? ` · earned ${day(b.earnedAt)}` : " · earned") : locked ? " · Premium" : ""}`}
              />
              <div className={cn("mt-1 line-clamp-2 text-xs font-medium leading-tight", !b.earned && "text-muted-foreground")}>{b.title}</div>
              <div className={cn("mt-0.5 text-[11px] tabular-nums", b.earned ? "status-ink" : "text-muted-foreground")} style={b.earned ? ({ "--status": TIER_COLOR[b.tier] } as React.CSSProperties) : undefined}>{sub}</div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function AchievementsView({ view, access }: { view: View; access: FeatureAccess }) {
  const locked = view.locked;
  const { summary } = view;
  return (
    <div className="space-y-8">
      <BadgeDefs />
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Achievements</h1>
          <p className="mt-1 text-sm text-muted-foreground">Badges earned from your real tracker data: applications, interviews, offers and streaks.</p>
        </div>
        {!locked && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-border px-3 py-1 text-sm tabular-nums">
              <span className="font-semibold">{summary.earned}</span> <span className="text-muted-foreground">of {summary.total} earned</span>
            </span>
            {TIERS.map((t) => (
              <span key={t} className="flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs tabular-nums" title={`${TIER_LABEL[t]} badges earned`}>
                <span className="size-2.5 rounded-full" style={{ background: `radial-gradient(circle at 35% 30%, #fff, ${TIER_COLOR[t]} 55%, #0006)` }} />
                {summary.byTier[t]}
              </span>
            ))}
          </div>
        )}
      </header>

      {locked && (
        <div className="surface relative overflow-hidden rounded-xl border border-border p-6">
          <div className="pointer-events-none absolute -right-10 -top-16 size-56 rounded-full bg-primary/10 blur-3xl" />
          <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center">
            <div className="flex -space-x-5">
              <Badge3D tier="gold" shape="hex" icon="applied" label="250" earned size={74} className="bd-pop" />
              <Badge3D tier="platinum" shape="shield" icon="interview" label="25" earned size={74} className="bd-pop [--bd-delay:0.1s]" />
              <Badge3D tier="diamond" shape="round" icon="streak" label="60" earned size={74} className="bd-pop [--bd-delay:0.2s]" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="flex items-center gap-2 text-lg font-semibold"><Lock className="size-4" /> Achievements is a Premium feature</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Unlock {summary.total} 3D badges across applications, interviews, offers, streaks and more, earned automatically from what you already track.
                Your data stays yours either way: you can still view, export and delete everything.
              </p>
              <div className="mt-4"><RequestButton feature="achievements" requested={access.requested} /></div>
            </div>
          </div>
        </div>
      )}

      {!locked && summary.latest.length > 0 && (
        <section>
          <h2 className="mb-3 flex items-center gap-2 text-sm font-medium text-muted-foreground"><Sparkles className="size-4 text-primary" /> Recently earned</h2>
          <div className="scrollbar-thin flex gap-4 overflow-x-auto overflow-y-hidden pb-2">
            {summary.latest.map((b) => (
              <div key={b.id} className="surface flex w-40 shrink-0 flex-col items-center rounded-xl border border-border px-3 pb-3 pt-4 text-center">
                <Badge3D tier={b.tier} shape={b.shape} icon={b.icon} label={b.label} earned size={112} className="bd-pop" title={`${b.title} · ${TIER_LABEL[b.tier]}`} />
                <div className="mt-2 text-sm font-semibold leading-tight">{b.title}</div>
                <div className="mt-0.5 text-xs text-muted-foreground">{b.series}</div>
                <div className="status-ink mt-1 text-[11px] tabular-nums" style={{ "--status": TIER_COLOR[b.tier] } as React.CSSProperties}>
                  {TIER_LABEL[b.tier]} · {b.earnedAt ? day(b.earnedAt) : ""}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {GROUPS.map((g) => {
        const list = view.series.filter((s) => s.group === g.key);
        if (!list.length) return null;
        return (
          <div key={g.key} className="space-y-3">
            <div>
              <h2 className="text-lg font-semibold">{g.label}</h2>
              <p className="text-sm text-muted-foreground">{g.blurb}</p>
            </div>
            <div className="grid gap-3 xl:grid-cols-2">
              {list.map((s) => <SeriesCard key={s.key} s={s} locked={locked} />)}
            </div>
          </div>
        );
      })}
    </div>
  );
}
