import { CircleCheck, CircleHelp, Equal, List, TrendingUp } from "lucide-react";
import type { AnswerVerdict, ConversionAnswer, ConversionReport } from "@/lib/conversion";
import { cn } from "@/lib/utils";

const VERDICTS: Record<AnswerVerdict, { label: string; icon: typeof CircleHelp; tone: string }> = {
  clear: { label: "Clear result", icon: CircleCheck, tone: "text-emerald-700 dark:text-emerald-400" },
  lead: { label: "A lead, not proven", icon: TrendingUp, tone: "text-amber-700 dark:text-amber-400" },
  even: { label: "No clear difference", icon: Equal, tone: "text-muted-foreground" },
  unknown: { label: "Can't tell yet", icon: CircleHelp, tone: "text-muted-foreground" },
  record: { label: "From your records", icon: List, tone: "text-muted-foreground" },
};
const one = (v: number) => (v > 0 && v < 10 ? v.toFixed(1).replace(/\.0$/, "") : String(Math.round(v)));

/** Analytics → which companies, roles, levels, skills, resumes and habits bring callbacks. */
export function ConversionReportCard({ report: r }: { report: ConversionReport }) {
  const figures = [
    { label: "Callback rate", value: `${one(r.rate)}%`, hint: `Probably between ${one(r.low)}% and ${one(r.high)}%` },
    { label: "Callbacks", value: String(r.callbacks), hint: r.callbacks ? `About 1 in every ${Math.round(r.settled / r.callbacks)}` : "None yet" },
    { label: "Counted", value: String(r.settled), hint: `of ${r.sent} sent` },
  ];
  return (
    <section className="surface rounded-xl border border-border p-5" aria-labelledby="conversion-title">
      <h2 id="conversion-title" className="font-semibold">What gets me callbacks?</h2>
      {!r.enough ? (
        <p className="mt-1 text-sm text-muted-foreground">{r.basis}</p>
      ) : (
        <>
          <p className="mt-3 text-lg font-semibold text-balance">{r.headline}</p>
          <p className="mt-1 text-sm text-muted-foreground">{r.basis}</p>
          <dl className="mt-4 grid grid-cols-3 gap-3 border-y border-border py-3">
            {figures.map((x) => (
              <div key={x.label}>
                <dt className="text-xs text-muted-foreground">{x.label}</dt>
                <dd className="text-xl font-semibold tabular-nums">{x.value}</dd>
                <dd className="text-xs text-muted-foreground">{x.hint}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-4 grid gap-4 md:grid-cols-2 [&>*]:min-w-0">
            {r.answers.map((a, i) => <AnswerCard key={a.key} answer={a} wide={i === r.answers.length - 1 && i % 2 === 0} />)}
          </div>
          <p className="mt-4 border-t border-border pt-3 text-xs text-muted-foreground">{r.note}</p>
        </>
      )}
    </section>
  );
}

function AnswerCard({ answer: a, wide }: { answer: ConversionAnswer; wide: boolean }) {
  const v = VERDICTS[a.verdict];
  const groups = a.groups.filter((g) => g.n > 0);
  const top = Math.max(0, ...groups.map((g) => g.callbacks / g.n));
  // Bars for groups of one or two would only show noise.
  const bars = top > 0 && groups.length > 1;
  return (
    <article className={cn("flex flex-col rounded-lg border border-border p-4 text-sm", wide && "md:col-span-2")}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h3 className="text-muted-foreground">{a.question}</h3>
        <span className={cn("flex items-center gap-1.5 text-xs font-medium", v.tone)}><v.icon className="size-3.5" aria-hidden /> {v.label}</span>
      </div>
      <p className="mt-1 text-base font-semibold text-balance">{a.answer}</p>
      {bars && (
        <ul className="mt-3 space-y-2">
          {groups.map((g) => (
            <li key={g.label} className="flex items-center gap-3 text-xs">
              <span className="w-32 truncate" title={g.label}>{g.label}</span>
              <span className="h-1.5 min-w-8 flex-1 overflow-hidden rounded-full bg-secondary" aria-hidden>
                <span className="block h-full rounded-full bg-primary" style={{ width: `${(g.callbacks / g.n / top) * 100}%` }} />
              </span>
              <span className="w-16 shrink-0 text-right whitespace-nowrap tabular-nums text-muted-foreground">{g.callbacks} of {g.n}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-muted-foreground">{a.detail}</p>
      {a.todo && <p className="mt-2"><span className="font-medium">What to do:</span> {a.todo}</p>}
    </article>
  );
}
