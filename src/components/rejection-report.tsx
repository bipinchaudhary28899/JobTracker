import { ChevronDown } from "lucide-react";
import { VERDICTS } from "@/components/shortlist-report";
import type { RejectionCause, RejectionReport } from "@/lib/rejections";
import { cn } from "@/lib/utils";

/** Analytics → what the rejections have in common, and which cause they point to. */
export function RejectionReportCard({ report: r }: { report: RejectionReport }) {
  return (
    <section className="surface rounded-xl border border-border p-5" aria-labelledby="rejections-title">
      <h2 id="rejections-title" className="font-semibold">Why am I getting rejected?</h2>
      {!r.enough ? (
        <p className="mt-1 text-sm text-muted-foreground">{r.basis}</p>
      ) : (
        <>
          <p className="mt-3 text-lg font-semibold text-balance">{r.headline}</p>
          <p className="mt-1 text-sm text-muted-foreground">{r.basis}</p>
          <dl className="mt-4 grid grid-cols-3 gap-3 border-y border-border py-3">
            {r.stages.map((x) => (
              <div key={x.label} className="flex flex-col-reverse justify-end">
                <dt className="text-xs text-muted-foreground">{x.label}</dt>
                <dd className="text-xl font-semibold tabular-nums">
                  {x.n} <span className="text-xs font-normal text-muted-foreground">{Math.round((x.n / r.total) * 100)}%</span>
                </dd>
              </div>
            ))}
          </dl>
          {r.concentration && <p className="mt-4 text-sm">{r.concentration}</p>}
          <ul className="mt-2 divide-y divide-border">{r.causes.map((c) => <CauseRow key={c.key} cause={c} />)}</ul>
          <p className="border-t border-border pt-3 text-xs text-muted-foreground">
            {r.unclear > 0 && `${r.unclear} of ${r.total} rejections have no level, experience range or skills recorded, so they can't be checked for job fit. `}{r.note}
          </p>
        </>
      )}
    </section>
  );
}

function CauseRow({ cause: c }: { cause: RejectionCause }) {
  const v = VERDICTS[c.verdict];
  const parts = c.parts.filter((p) => p.n > 0);
  const suspect = c.verdict === "likely" || c.verdict === "possible";
  return (
    <li>
      <details className="group" open={suspect}>
        <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 py-3 text-sm [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 basis-full font-medium sm:flex-1 sm:basis-0">{c.name}</span>
          <span className="text-xs tabular-nums text-muted-foreground">{c.summary}</span>
          <span className={cn("flex w-32 shrink-0 items-center gap-1.5 text-xs font-medium", v.tone)}>
            <v.icon className="size-3.5" aria-hidden /> {v.label}
          </span>
          <ChevronDown className="ml-auto size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 sm:ml-0" aria-hidden />
        </summary>
        <div className="grid gap-4 pb-4 text-sm md:grid-cols-2 [&>*]:min-w-0">
          <div className="space-y-2">
            <p className="text-muted-foreground">{c.finding}</p>
            {c.verdict !== "unlikely" && <p><span className="font-medium">What to do:</span> {c.action}</p>}
          </div>
          <div className="space-y-3 text-xs">
            {parts.length > 0 && (
              <ul className="space-y-2">
                {parts.map((p) => (
                  <li key={p.label} className="flex items-center gap-3">
                    <span className="w-32 truncate sm:w-44" title={p.label}>{p.label}</span>
                    <span className="h-1.5 min-w-8 flex-1 overflow-hidden rounded-full bg-secondary" aria-hidden>
                      <span className="block h-full rounded-full bg-primary" style={{ width: `${(p.n / c.checked) * 100}%` }} />
                    </span>
                    <span className="shrink-0 whitespace-nowrap tabular-nums text-muted-foreground">{p.n} of {c.checked}</span>
                  </li>
                ))}
              </ul>
            )}
            {c.examples.length > 0 && (
              <div>
                <p className="font-medium">For example</p>
                <ul className="mt-1 space-y-0.5 text-muted-foreground">{c.examples.map((x, i) => <li key={i} className="truncate" title={x}>{x}</li>)}</ul>
              </div>
            )}
          </div>
        </div>
      </details>
    </li>
  );
}
