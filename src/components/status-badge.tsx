import { statusMeta } from "@/lib/constants";
import { cn } from "@/lib/utils";

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const s = statusMeta(status);
  return (
    <span
      className={cn("status-ink inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs whitespace-nowrap", className)}
      // Text uses .status-ink: the status colour as-is on dark, blended toward the text colour on light
      // so pale statuses (Resume Viewed, Online Assessment) stay readable on paper.
      style={{ borderColor: `${s.color}40`, background: `${s.color}14`, "--status": s.color } as React.CSSProperties}
    >
      <span className="size-1.5 rounded-full" style={{ background: s.color }} />
      {s.label}
    </span>
  );
}
