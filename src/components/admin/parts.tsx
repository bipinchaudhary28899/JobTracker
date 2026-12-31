import { Badge } from "@/components/ui/badge";
import { pct, SEGMENTS, type Segment, share } from "@/lib/admin-stats";
import { cn } from "@/lib/utils";

export const num = (n: number) => n.toLocaleString("en-IN");

export function Panel({ title, description, aside, children, className }: {
  title: string; description?: string; aside?: React.ReactNode; children: React.ReactNode; className?: string;
}) {
  return (
    <section className={cn("surface min-w-0 rounded-xl border border-border p-5", className)}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-semibold">{title}</h2>
          {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
        </div>
        {aside}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function Stat({ label, value, note }: { label: string; value: number | string; note?: string }) {
  return (
    <div className="surface rounded-xl border border-border p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{typeof value === "number" ? num(value) : value}</p>
      {note && <p className="mt-0.5 text-xs text-muted-foreground">{note}</p>}
    </div>
  );
}

export function SegmentBadge({ segment }: { segment: Segment }) {
  const s = SEGMENTS[segment];
  return <Badge variant={segment === "active" ? "default" : segment === "slowing" ? "secondary" : "outline"} title={s.hint}>{s.label}</Badge>;
}

/** Horizontal bars, one hue, each with its count: longest is the full width. */
export function Bars({ rows, of }: { rows: { label: string; n: number }[]; /** Shows each as a share of this. */ of?: number }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[minmax(0,9.5rem)_1fr_auto] items-center gap-3 text-sm">
          <span className="truncate text-muted-foreground" title={r.label}>{r.label}</span>
          <span className="h-3.5" aria-hidden>
            <span className="block h-full rounded-r-[4px] bg-primary" style={{ width: r.n ? `max(2px, ${(r.n / max) * 100}%)` : 0 }} />
          </span>
          <span className="min-w-20 text-right tabular-nums">
            {num(r.n)}{of !== undefined && <span className="ml-1.5 text-xs text-muted-foreground">{share(r.n, of) === null ? "" : pct(r.n, of)}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}
