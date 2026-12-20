import { cn } from "@/lib/utils";

// Animated JobTracker loader: the J draws itself on a loop while the Signal dot pulses and pings.
// Pure SVG + CSS (globals.css, "Loader"), so it shows before any JavaScript runs. With
// prefers-reduced-motion the mark stays still and only the dot gently fades.
export function JtLoader({ label = "Loading", size = 44, className }: { label?: string | null; size?: number; className?: string }) {
  return (
    <div role="status" aria-live="polite" className={cn("flex flex-col items-center justify-center gap-3", className)}>
      <svg viewBox="0 0 75 65" width={size} height={size * (65 / 75)} className="jt-loader overflow-visible" aria-hidden>
        <g transform="translate(-13 -19)">
          <path d="M24 28H78M56 28V58A17 17 0 0 1 22 58" fill="none" stroke="currentColor" strokeOpacity={0.12} strokeWidth={12} />
          <path className="jt-loader-bar" d="M24 28H78" pathLength={1} fill="none" stroke="currentColor" strokeWidth={12} />
          <path className="jt-loader-curl" d="M56 28V58A17 17 0 0 1 22 58" pathLength={1} fill="none" stroke="currentColor" strokeWidth={12} />
          <circle className="jt-loader-ring" cx="77" cy="73" r="8" fill="none" stroke="var(--signal)" strokeWidth={1.6} />
          <circle className="jt-loader-dot" cx="77" cy="73" r="8" fill="var(--signal)" />
        </g>
      </svg>
      {label ? <span className="text-xs text-muted-foreground">{label}…</span> : <span className="sr-only">Loading…</span>}
    </div>
  );
}
