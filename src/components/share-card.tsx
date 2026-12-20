import { Badge3D, BadgeDefs } from "@/components/badge-3d";
import type { BadgeIcon, BadgeShape, Tier } from "@/lib/achievements";
import { momentMeta, momentRole, periodLabel, type ShareSnapshot, shareTitle, statLabel, statParts } from "@/lib/share-types";
import { cn } from "@/lib/utils";

/**
 * The "Share my journey" card. Always in the brand's dark look (Ink + Signal), whatever theme the
 * viewer uses, so it reads the same on LinkedIn, in a preview and on the public page.
 */
export function ShareCard({ s, className }: { s: ShareSnapshot; className?: string }) {
  const pill = s.moment ? momentMeta(s.moment.kind).pill : null;
  const role = momentRole(s);
  return (
    <div
      className={cn("relative overflow-hidden rounded-2xl border p-6 text-left sm:p-8", className)}
      style={{ background: "linear-gradient(160deg, #111214 0%, #0a0a0a 55%, #0c1a12 100%)", borderColor: "rgb(255 255 255 / 0.08)", color: "#eeeeee" }}
    >
      <BadgeDefs />
      <div className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full blur-3xl" style={{ background: "rgb(43 255 136 / 0.12)" }} />
      <div className="relative flex items-center gap-2">
        <svg viewBox="0 0 75 65" className="h-5 w-auto" aria-hidden>
          <g transform="translate(-13 -19)">
            <path d="M24 28H78" fill="none" stroke="#fff" strokeWidth={12} />
            <path d="M56 28V58A17 17 0 0 1 22 58" fill="none" stroke="#fff" strokeWidth={12} />
            <circle cx="77" cy="73" r="8" fill="#2bff88" />
          </g>
        </svg>
        <span className="text-sm font-semibold tracking-tight">JobTracker</span>
        {pill && (
          <span className="ml-auto rounded-full px-2.5 py-0.5 text-xs font-semibold" style={{ background: "rgb(43 255 136 / 0.14)", color: "#2bff88" }}>
            {pill}
          </span>
        )}
      </div>

      <h2 className="relative mt-6 text-2xl font-bold tracking-tight text-balance sm:text-3xl">{shareTitle(s)}</h2>
      {role && <p className="relative mt-1 text-base font-semibold" style={{ color: "#2bff88" }}>{role}</p>}
      {(s.name || s.headline) && (
        <p className="relative mt-1.5 text-sm" style={{ color: "#a1a1aa" }}>
          {[s.name, s.headline].filter(Boolean).join(" · ")}
        </p>
      )}

      {s.stats.length > 0 && (
        <div className={cn("relative mt-6 grid gap-2.5", s.stats.length <= 2 ? "grid-cols-2" : s.stats.length === 3 ? "grid-cols-3" : "grid-cols-2 sm:grid-cols-4")}>
          {s.stats.map((x) => (
            <div key={x.key} className="rounded-xl p-3" style={{ background: "rgb(255 255 255 / 0.04)", border: "1px solid rgb(255 255 255 / 0.07)" }}>
              <div className="flex items-baseline gap-1 text-2xl font-bold tabular-nums" style={{ color: x.key === "offers" && x.value > 0 ? "#2bff88" : "#ffffff" }}>
                {statParts(x.key, x.value).num}
                {statParts(x.key, x.value).unit && <span className="text-sm font-medium" style={{ color: "#a1a1aa" }}>{statParts(x.key, x.value).unit}</span>}
              </div>
              <div className="mt-0.5 text-xs" style={{ color: "#a1a1aa" }}>{statLabel(x.key, x.value)}</div>
            </div>
          ))}
        </div>
      )}

      {s.badges.length > 0 && (
        // Equal columns, badges aligned at the top and labels in a fixed two-line slot, so the row
        // stays symmetric whatever the badge shapes and title lengths.
        <div className="relative mt-6 grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.max(s.badges.length, 3)}, minmax(0, 1fr))` }}>
          {s.badges.map((b) => (
            <div key={`${b.title}-${b.label}`} className="flex flex-col items-center text-center">
              <Badge3D tier={b.tier as Tier} shape={b.shape as BadgeShape} icon={b.icon as BadgeIcon} label={b.label} earned size={64} title={b.title} />
              <span className="mt-1.5 flex h-[2.5em] items-start justify-center text-[11px] leading-tight" style={{ color: "#d4d4d8" }}>
                <span className="line-clamp-2">{b.title}</span>
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="relative mt-6 flex flex-wrap items-center justify-between gap-2 border-t pt-4 text-xs" style={{ borderColor: "rgb(255 255 255 / 0.08)", color: "#8b8b93" }}>
        <span>{periodLabel(s)}</span>
        <span>Manifest Your Next Job. · <span style={{ color: "#2bff88" }}>JobTracker</span></span>
      </div>
    </div>
  );
}
