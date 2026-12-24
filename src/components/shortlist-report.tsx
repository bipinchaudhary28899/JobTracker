import { ChevronDown, CircleAlert, CircleCheck, CircleHelp, TriangleAlert } from "lucide-react";
import { MIN_SETTLED, SETTLE_DAYS, type Cause, type ShortlistReport, type Verdict } from "@/lib/shortlist";
import { cn } from "@/lib/utils";

const VERDICTS: Record<Verdict, { label: string; icon: typeof CircleHelp; tone: string }> = {
  likely: { label: "Likely cause", icon: CircleAlert, tone: "text-rose-600 dark:text-rose-400" },
  possible: { label: "Possible cause", icon: TriangleAlert, tone: "text-amber-700 dark:text-amber-400" },
  unknown: { label: "Can't tell yet", icon: CircleHelp, tone: "text-muted-foreground" },
  unlikely: { label: "No clear sign", icon: CircleCheck, tone: "text-emerald-700 dark:text-emerald-400" },
};

const NAMES: Record<Cause["key"], string> = {
  timing: "applying late", skills: "missing skills", experience: "experience range", seniority: "senior titles", role: "kind of role",
  location: "distance from the job", pay: "salary expectation", resume: "the resume", source: "where you apply",
  referral: "no referral", followup: "no follow-up", repeat: "repeat applications", volume: "applying in bulk",
};
const SECTIONS: { verdicts: Verdict[]; title: string; note: string }[] = [
  { verdicts: ["likely", "possible"], title: "Suspects", note: "Your results differ here. Act on these first." },
  { verdicts: ["unknown"], title: "Can't tell yet", note: "Could matter, but the details needed to check aren't recorded." },
  { verdicts: ["unlikely"], title: "No clear sign", note: "Your results don't point here." },
];

/** Real factors that no tracker can see, with how to check each one. */
const UNSEEN = [
  { name: "Notice period", check: "Many Indian jobs filter for people who can join soon. State your notice period in the profile, and say if it can be shortened." },
  { name: "Competition", check: "LinkedIn shows how many people applied. Past a few hundred, a referral matters more than another application." },
  { name: "Software that can't read the resume", check: "Copy all the text out of your PDF and paste it into a note. If it's jumbled or missing parts, screening software may see the same." },
  { name: "Answers on the form", check: "Current salary, years with a skill and relocation are often used as filters. Make sure they agree with the resume." },
  { name: "Job already filled or on hold", check: "Reposted and month-old listings are the usual signs. Nothing you change will get a reply from these." },
  { name: "Outdated Naukri or LinkedIn profile", check: "Recruiters search these directly. Keep the headline, skills and last-updated date current." },
];
const list = (causes: Cause[]) => new Intl.ListFormat("en").format(causes.map((c) => NAMES[c.key]));

function headline(r: ShortlistReport) {
  const likely = r.causes.filter((c) => c.verdict === "likely");
  const possible = r.causes.filter((c) => c.verdict === "possible");
  if (likely.length) return `Most likely: ${list(likely)}`;
  if (possible.length) return `Nothing proven yet. Main ${possible.length > 1 ? "suspects" : "suspect"}: ${list(possible)}`;
  return "No single cause stands out yet";
}

/** Analytics → what is keeping applications from being shortlisted, and what would settle it. */
export function ShortlistReportCard({ report: r }: { report: ShortlistReport }) {
  const parts = [
    { label: "Never replied", n: r.silent },
    { label: "Rejected without a callback", n: r.rejected },
    { label: "Got a callback", n: r.callbacks },
  ];
  return (
    <section className="surface rounded-xl border border-border p-5" aria-labelledby="shortlist-title">
      <h2 id="shortlist-title" className="font-semibold">Why am I not getting shortlisted?</h2>
      {!r.enough ? (
        <p className="mt-1 text-sm text-muted-foreground">
          This needs {MIN_SETTLED} applications that are at least {SETTLE_DAYS} days old, so companies have had time to reply. You have {r.settled}.
        </p>
      ) : (
        <>
          <p className="mt-3 text-lg font-semibold text-balance">{headline(r)}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Based on all {r.settled} applications that are at least {SETTLE_DAYS} days old, whatever date range is chosen above.
          </p>
          <dl className="mt-4 grid grid-cols-3 gap-3 border-y border-border py-3">
            {parts.map((x) => (
              <div key={x.label} className="flex flex-col-reverse justify-end">
                <dt className="text-xs text-muted-foreground">{x.label}</dt>
                <dd className="text-xl font-semibold tabular-nums">
                  {x.n} <span className="text-xs font-normal text-muted-foreground">{Math.round((x.n / r.settled) * 100)}%</span>
                </dd>
              </div>
            ))}
          </dl>
          {SECTIONS.map((x) => {
            const causes = r.causes.filter((c) => x.verdicts.includes(c.verdict));
            return causes.length > 0 && (
              <div key={x.title} className="mt-5">
                <h3 className="text-sm font-semibold">{x.title} <span className="font-normal text-muted-foreground">{causes.length}</span></h3>
                <p className="text-xs text-muted-foreground">{x.note}</p>
                <ul className="mt-1 divide-y divide-border">{causes.map((c) => <CauseRow key={c.key} cause={c} />)}</ul>
              </div>
            );
          })}
          <div className="mt-5">
            <h3 className="text-sm font-semibold">Not visible to JobTracker <span className="font-normal text-muted-foreground">{UNSEEN.length}</span></h3>
            <p className="text-xs text-muted-foreground">These also decide who gets shortlisted. Here is how to check each one yourself.</p>
            <dl className="mt-3 grid gap-x-8 gap-y-3 pb-4 text-sm md:grid-cols-2">
              {UNSEEN.map((u) => (
                <div key={u.name}>
                  <dt className="font-medium">{u.name}</dt>
                  <dd className="text-muted-foreground">{u.check}</dd>
                </div>
              ))}
            </dl>
          </div>
          <details className="border-t border-border py-3 text-sm">
            <summary className="cursor-pointer font-medium">
              Data check: {r.total} records checked, {r.checks.length ? `${r.checks.reduce((t, c) => t + c.n, 0)} with something to set aside` : "nothing wrong found"}
            </summary>
            <ul className="mt-2 space-y-1 text-muted-foreground">
              {r.checks.map((c) => <li key={c.problem}><span className="font-medium tabular-nums text-foreground">{c.n}</span> with {c.problem}: {c.done}.</li>)}
              <li>
                <span className="font-medium tabular-nums text-foreground">{r.total - r.settled}</span> not counted in total, mostly because they are under {SETTLE_DAYS} days old and could still get a reply.
              </li>
            </ul>
          </details>
          <p className="border-t border-border pt-3 text-xs text-muted-foreground">
            A callback is a recruiter contact, assessment or interview. These are patterns in your own applications, not reasons companies gave.
            With {r.causes.length} factors checked, one can look like a cause by luck.
          </p>
        </>
      )}
    </section>
  );
}

function CauseRow({ cause: c }: { cause: Cause }) {
  const v = VERDICTS[c.verdict];
  const groups = c.groups.filter((g) => g.n > 0);
  const top = Math.max(...groups.map((g) => g.callbacks / g.n), 0);
  return (
    <li>
      <details className="group" open={c.verdict === "likely" || c.verdict === "possible"}>
        <summary className="flex cursor-pointer list-none flex-wrap [&::-webkit-details-marker]:hidden items-center gap-x-3 gap-y-1 py-3 text-sm">
          <span className="min-w-0 basis-full font-medium sm:flex-1 sm:basis-0">{c.question}</span>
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
          {groups.length > 1 && (
            <ul className="space-y-2">
              {groups.map((g) => (
                <li key={g.label} className="flex items-center gap-3 text-xs">
                  <span className="w-32 shrink-0 truncate sm:w-44" title={g.label}>{g.label}</span>
                  <span className="h-1.5 min-w-8 flex-1 overflow-hidden rounded-full bg-secondary" aria-hidden>
                    <span className="block h-full rounded-full bg-primary" style={{ width: `${top ? (g.callbacks / g.n / top) * 100 : 0}%` }} />
                  </span>
                  <span className="shrink-0 whitespace-nowrap tabular-nums text-muted-foreground">{g.callbacks} of {g.n} called back</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </details>
    </li>
  );
}
