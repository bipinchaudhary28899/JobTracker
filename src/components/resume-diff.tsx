import { ArrowRight, TriangleAlert } from "lucide-react";
import type { DiffRow, ResumeDiff } from "@/lib/resume-diff";
import { cn } from "@/lib/utils";

const OPS: Record<Exclude<DiffRow["op"], "same">, { label: string; cls: string }> = {
  added: { label: "Added", cls: "text-[var(--signal)]" },
  removed: { label: "Removed", cls: "text-destructive" },
  changed: { label: "Changed", cls: "text-foreground" },
  moved: { label: "Moved", cls: "text-muted-foreground" },
};

function Words({ row }: { row: DiffRow }) {
  return (
    <p className="text-sm leading-relaxed">
      {row.words.map((w, i) => {
        const gap = i ? " " : "";
        if (w.op === "added") return <span key={i}>{gap}<ins className="rounded bg-[color-mix(in_srgb,var(--signal)_18%,transparent)] px-0.5 no-underline">{w.text}</ins></span>;
        if (w.op === "removed") return <span key={i}>{gap}<del className="rounded bg-destructive/12 px-0.5 text-muted-foreground decoration-destructive/70">{w.text}</del></span>;
        return <span key={i}>{gap}{w.text}</span>;
      })}
    </p>
  );
}

export function countsText(c: ResumeDiff["counts"]) {
  const parts = [[c.changed, "changed"], [c.added, "added"], [c.removed, "removed"], [c.moved, "moved"]].filter(([n]) => n).map(([n, w]) => `${n} ${w}`);
  return parts.join(", ");
}

/** The lines that differ between two resume texts, with what changed and the recorded reason. */
export function DiffView({ diff, showMissingReasons = true }: { diff: ResumeDiff; showMissingReasons?: boolean }) {
  const groups = diff.groups.map((g) => ({ ...g, rows: g.rows.filter((r) => r.op !== "same") })).filter((g) => g.rows.length);
  if (!groups.length) return (
    <p className="text-sm text-muted-foreground">
      {diff.layoutOnly ? "The wording is the same. Only spacing, formatting or comments in the LaTeX differ." : "These two texts are the same."}
    </p>
  );
  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">{countsText(diff.counts)}. {diff.same} {diff.same === 1 ? "line is" : "lines are"} the same.</p>
      {groups.map((g) => (
        <section key={`${g.section}|${g.entry}`}>
          <h4 className="mb-2 text-sm font-semibold">{g.entry ?? g.section}</h4>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {g.rows.map((r, i) => (
              <li key={i} className="space-y-2 px-3 py-3">
                <p className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                  <span className={cn("font-medium", OPS[r.op as keyof typeof OPS].cls)}>{OPS[r.op as keyof typeof OPS].label}</span>
                  {r.label && <span>{r.label}</span>}
                  <span>{r.what}</span>
                </p>
                <Words row={r} />
                {r.why.map((w, k) => (
                  <div key={k} className="rounded-md bg-muted/60 px-3 py-2 text-xs">
                    <p><span className="font-medium">Why:</span> {w.reason}{w.by ? ` (${w.by})` : ""}</p>
                    <EvidenceList evidence={w.evidence} />
                  </div>
                ))}
                {showMissingReasons && !r.why.length && <p className="text-xs text-muted-foreground">No reason was recorded for this line.</p>}
                {r.unbacked.length > 0 && (
                  <p className="flex gap-1.5 text-xs text-destructive">
                    <TriangleAlert className="mt-px size-3.5 shrink-0" />
                    <span>Not in your profile or base resume: {r.unbacked.join(", ")}. Remove it unless it&apos;s true.</span>
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function EvidenceList({ evidence }: { evidence: { source: string; quote: string }[] }) {
  if (!evidence.length) return null;
  return (
    <ul className="mt-1 space-y-1 text-muted-foreground">
      {evidence.map((e, i) => (
        <li key={i} className="flex gap-1.5"><ArrowRight className="mt-0.5 size-3 shrink-0" /><span className="line-clamp-3">{e.source}: “{e.quote}”</span></li>
      ))}
    </ul>
  );
}
