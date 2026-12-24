import { CircleCheck, CircleHelp, Info, TriangleAlert } from "lucide-react";
import type { Fact, PlatformCard, PlatformReport, PlatformVerdict } from "@/lib/platforms";
import { VisibilityBlock } from "@/components/visibility-block";
import { cn } from "@/lib/utils";

const GOOD = "text-emerald-700 dark:text-emerald-400";
const CHANGE = "text-amber-700 dark:text-amber-400";
const TONES: Record<Fact["tone"], { icon: typeof Info; tone: string; label: string }> = {
  bad: { icon: TriangleAlert, tone: CHANGE, label: "Worth changing" },
  good: { icon: CircleCheck, tone: GOOD, label: "Going well" },
  info: { icon: Info, tone: "text-muted-foreground", label: "Good to know" },
  missing: { icon: CircleHelp, tone: "text-muted-foreground", label: "Can't tell from here" },
};
const VERDICTS: Record<PlatformVerdict, { label: string; tone: string }> = {
  better: { label: "Working better", tone: GOOD },
  "maybe-better": { label: "Maybe better", tone: GOOD },
  same: { label: "No clear difference", tone: "text-muted-foreground" },
  "maybe-worse": { label: "Maybe worse", tone: CHANGE },
  worse: { label: "Working worse", tone: "text-rose-600 dark:text-rose-400" },
  unknown: { label: "Too early to tell", tone: "text-muted-foreground" },
};

/** Analytics → what LinkedIn, Naukri and the other platforms are each bringing in, and what to change on them. */
export function PlatformReportCard({ report: r }: { report: PlatformReport }) {
  return (
    <section className="surface rounded-xl border border-border p-5" aria-labelledby="platforms-title">
      <h2 id="platforms-title" className="font-semibold">{r.title}</h2>
      {!r.cards.length ? (
        <p className="mt-1 text-sm text-muted-foreground">{r.basis}</p>
      ) : (
        <>
          <p className="mt-3 text-lg font-semibold text-balance">{r.headline}</p>
          <p className="mt-1 text-sm text-muted-foreground">{r.basis}</p>
          <div className="mt-4 grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
            {r.cards.map((c, i) => <Platform key={c.name} card={c} wide={i === r.cards.length - 1 && i % 2 === 0} />)}
          </div>
          <p className="mt-4 border-t border-border pt-3 text-xs text-muted-foreground">{r.note}</p>
        </>
      )}
    </section>
  );
}

/** `wide`: the last card when it has the row to itself. */
function Platform({ card: c, wide }: { card: PlatformCard; wide: boolean }) {
  const v = VERDICTS[c.verdict];
  const figures = [
    { label: "Called back", n: c.callbacks }, { label: "Interviews", n: c.interviews },
    { label: "Rejected", n: c.rejected }, { label: "No answer", n: c.silent },
  ];
  return (
    <article className={cn("flex flex-col rounded-lg border border-border p-4 text-sm", wide && "lg:col-span-2")} aria-label={c.name}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="text-base font-semibold">{c.name}</h3>
        <span className={cn("text-xs font-medium", v.tone)}>{v.label}</span>
      </div>
      <p className="mt-0.5 font-medium">{c.summary}</p>
      <div className={cn("flex flex-1 flex-col", wide && "lg:grid lg:grid-cols-2 lg:gap-x-8")}>
        <div>
          {c.counted > 0 && (
            <>
              <dl className="mt-3 grid grid-cols-4 gap-2 border-y border-border py-2.5">
                {figures.map((x) => (
                  <div key={x.label} className="flex flex-col-reverse justify-end">
                    <dt className="text-xs text-muted-foreground">{x.label}</dt>
                    <dd className="text-lg font-semibold tabular-nums">{x.n}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-2 text-xs text-muted-foreground">{c.sent} sent in all, {c.counted === c.sent ? "all" : c.counted} counted here.</p>
            </>
          )}
          {c.comparison && <p className="mt-3">{c.comparison}</p>}
        </div>
        <div className="flex flex-1 flex-col">
          <ul className="mt-3 space-y-2.5">
            {c.facts.map((f) => {
              const t = TONES[f.tone];
              return (
                <li key={f.text} className="flex gap-2.5">
                  <t.icon className={cn("mt-0.5 size-4 shrink-0", t.tone)} role="img" aria-label={t.label} />
                  <span className="min-w-0 text-muted-foreground">{f.text}</span>
                </li>
              );
            })}
          </ul>
          {c.visibility && <VisibilityBlock view={c.visibility} />}
          {c.todo.length > 0 && (
            <div className="mt-auto pt-4">
              <h4 className="font-medium">What to do</h4>
              <ul className="mt-1.5 list-disc space-y-1.5 pl-4 marker:text-muted-foreground">
                {c.todo.map((t) => <li key={t}>{t}</li>)}
              </ul>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
