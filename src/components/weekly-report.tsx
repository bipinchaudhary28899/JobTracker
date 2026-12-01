import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";

type Week = Record<string, number>;
export type WeeklyGoals = { applications: number; portals: number; recruiter: number; assessments: number; prep: number };

const ROWS: { key: string; label: string; goal?: keyof WeeklyGoals }[] = [
  { key: "applications", label: "Quality applications", goal: "applications" },
  { key: "portals", label: "Portals explored", goal: "portals" },
  { key: "recruiter", label: "Recruiter interactions", goal: "recruiter" },
  { key: "assessments", label: "Assessments", goal: "assessments" },
  { key: "prep", label: "Interview prep sessions", goal: "prep" },
  { key: "jobs_found", label: "Jobs discovered" },
  { key: "interviews", label: "Interviews completed" },
  { key: "profile", label: "Resume / profile updates" },
];

export function WeeklyReport({
  week, goals, compact = false,
}: { week: { start: string; current: Week; previous: Week }; goals: WeeklyGoals; compact?: boolean }) {
  const rows = compact ? ROWS.filter((r) => r.goal) : ROWS;
  const hit = rows.filter((r) => r.goal && (week.current[r.key] ?? 0) >= goals[r.goal]).length;
  const withGoals = rows.filter((r) => r.goal).length;
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <h3 className="font-semibold">This week</h3>
        <span className="text-xs text-muted-foreground">
          {hit}/{withGoals} goals hit · from {new Date(week.start + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}
        </span>
      </div>
      <ul className="mt-4 space-y-3">
        {rows.map((r) => {
          const v = week.current[r.key] ?? 0;
          const prev = week.previous[r.key] ?? 0;
          const goal = r.goal ? goals[r.goal] : null;
          const pct = goal ? Math.min(100, Math.round((v / goal) * 100)) : null;
          const diff = v - prev;
          return (
            <li key={r.key}>
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="text-muted-foreground">{r.label}</span>
                <span className="flex items-center gap-2 tabular-nums">
                  {!compact && diff !== 0 && (
                    <span className={cn("flex items-center text-xs", diff > 0 ? "text-emerald-400" : "text-muted-foreground")}>
                      {diff > 0 ? <ArrowUpRight className="size-3" /> : <ArrowDownRight className="size-3" />}{Math.abs(diff)}
                    </span>
                  )}
                  <span className={cn(goal && v >= goal && "text-primary")}>{v}</span>
                  {goal && <span className="text-muted-foreground">/ {goal}</span>}
                </span>
              </div>
              {pct !== null && (
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-secondary">
                  <div className={cn("h-full rounded-full transition-[width] duration-700", pct >= 100 ? "bg-primary" : "bg-primary/60")} style={{ width: `${pct}%` }} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
