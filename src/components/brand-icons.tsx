// JobTracker product icons (from the brand pack: 24×24, 2px square-cap
// strokes + a small Signal dot). Strokes use currentColor so they follow text
// colour; the dot defaults to Signal and can be recoloured or hidden.

import { cn } from "@/lib/utils";

const PATHS = {
  saved: <path d="M5 3H14V16L9.5 12.5L5 16Z" />,
  applied: <path d="M2.5 9L16.5 3L11 16.5L8.5 10.5Z" />,
  interview: <path d="M3 4H16V13H9L5.5 16V13H3Z" />,
  offer: <><circle cx="9.5" cy="9.5" r="6.5" /><polyline points="6.4,9.6 8.7,11.9 12.8,7.4" /></>,
  rejected: <><circle cx="9.5" cy="9.5" r="6.5" /><path d="M7 7L12 12M12 7L7 12" /></>,
  reminder: <path d="M5 13V8.5A4.5 4.5 0 0 1 14 8.5V13M3 13H16M8 16H11" />,
  resume: <path d="M4.5 3H14.5V16H4.5ZM7 7H12M7 10H12M7 13H10" />,
  company: <path d="M4 16V3H11V16M11 8H15.5V16M2.5 16H17M6.5 6.5H8.5M6.5 10H8.5" />,
  search: <><circle cx="8.5" cy="8.5" r="5" /><path d="M12.2 12.2L16.5 16.5" /></>,
  notes: <path d="M3.5 15.5L4.5 11.5L12.5 3.5L15.5 6.5L7.5 14.5Z" />,
  "job-link": <path d="M8 4.5H3.5V15.5H14.5V11M10.5 3.5H15.5V8.5M15.5 3.5L8.5 10.5" />,
  salary: <><rect x="2.5" y="5" width="14" height="9" /><circle cx="9.5" cy="9.5" r="2" /></>,
  location: <><path d="M9.5 16.5L4.8 10A5.6 5.6 0 1 1 14.2 10Z" /><circle cx="9.5" cy="7.4" r="1.7" fill="currentColor" stroke="none" /></>,
  calendar: <path d="M3 4.5H16V16H3ZM3 8.5H16M6.5 2.5V5.5M12.5 2.5V5.5" />,
  stats: <path d="M4 16V10M9.5 16V3.5M15 16V7" strokeWidth={2.6} />,
  settings: <><path d="M3 6H16M3 13H16" /><circle cx="7" cy="6" r="3" fill="currentColor" stroke="none" /><circle cx="12" cy="13" r="3" fill="currentColor" stroke="none" /></>,
  // Same style, drawn for screens the pack doesn't cover.
  dashboard: <path d="M3 3H9V9H3ZM11 3H17V7H11ZM11 9H17V17H11ZM3 11H9V17H3Z" />,
  activity: <path d="M2 10H6L8 4.5L11 15.5L13 10H17" />,
  streak: <path d="M9.5 2.5C10 6 13.5 7 13.5 11A4 4 0 0 1 5.5 11C5.5 9 6.5 8 7.5 7C7.5 9 8.5 10 9.5 10C9.5 7 8 5.5 9.5 2.5Z" />,
  target: <><circle cx="9.5" cy="9.5" r="6.5" /><circle cx="9.5" cy="9.5" r="2.5" /></>,
  trophy: <path d="M5.5 2.5H13.5V7.5A4 4 0 0 1 5.5 7.5ZM5.5 4H3V6A2.6 2.6 0 0 0 5.6 8.6M13.5 4H16V6A2.6 2.6 0 0 1 13.4 8.6M9.5 11.5V14.5M6 16.5H13" />,
  inbox: <path d="M3 3.5H16V15.5H3ZM3 10H7L8 12H11L12 10H16" />,
  assessment: <path d="M4.5 4H14.5V16.5H4.5ZM7.5 2.5H11.5V5.5H7.5ZM7 11L9 13L12.5 9" />,
  hourglass: <path d="M4.5 3H14.5M4.5 16.5H14.5M6 3L13 16.5M13 3L6 16.5" />,
  download: <path d="M9.5 3V12M5.5 8.5L9.5 12.5L13.5 8.5M3.5 16H15.5" />,
  upload: <path d="M9.5 13V4M5.5 7.5L9.5 3.5L13.5 7.5M3.5 16H15.5" />,
  profile: <><circle cx="9.5" cy="6.5" r="3.5" /><path d="M3 16.5C3.6 13 6.1 11 9.5 11C12.9 11 15.4 13 16 16.5Z" /></>,
} as const;

export type BrandIconName = keyof typeof PATHS;

export function BrandIcon({
  name, className, dot = "var(--signal)", title,
}: { name: BrandIconName; className?: string; dot?: string | false; title?: string }) {
  return (
    <svg
      // The drawings leave the bottom right corner for the dot. Without one, centre them instead.
      viewBox={dot ? "0 0 24 24" : "-2.5 -2.5 24 24"}
      className={cn("size-4 shrink-0", className)}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="square"
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      {PATHS[name]}
      {dot && <circle cx="20" cy="20" r="2.6" fill={dot} stroke="none" />}
    </svg>
  );
}

/** The JT mark on its own (follows the text colour, so it works on light and dark). */
export function JobTrackerMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 75 65" className={className} aria-hidden>
      <g transform="translate(-13 -19)">
        <path d="M24 28H78" fill="none" stroke="currentColor" strokeWidth={12} />
        <path d="M56 28V58A17 17 0 0 1 22 58" fill="none" stroke="currentColor" strokeWidth={12} />
        <circle cx="77" cy="73" r="8" fill="var(--signal)" />
      </g>
    </svg>
  );
}
