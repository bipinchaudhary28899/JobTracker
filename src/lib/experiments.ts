// Application experiments: the student sends some applications one way and some another, and this says which way
// brings more callbacks. Client-safe and pure; experiments-server.ts stores them (migration 024).
//
// Callbacks are rare, so an early lead means little and checking every day makes a lucky one look real. A group is
// called the winner only once every group has reached its target and luck is unlikely; until then it is just ahead.

import { z } from "zod";
import { rateRange } from "@/lib/conversion";
import { MIN_GROUP, SETTLE_DAYS, count, daysBetween, judge, luckText, pctText, rate, validateRecords, type Group, type ShortlistApp } from "@/lib/shortlist";

export const MAX_GROUPS = 4;
const blank = (v: unknown) => (v === "" || v === undefined ? null : v);

export const ExperimentSchema = z.object({
  name: z.string().trim().min(1, "Give the experiment a name.").max(120),
  target: z.coerce.number().int().min(MIN_GROUP, `At least ${MIN_GROUP} in each group.`).max(1000, "At most 1,000 in each group."),
  groups: z.array(z.object({
    label: z.string().trim().min(1, "Name every group.").max(80),
    details: z.preprocess(blank, z.string().trim().max(300).nullable()),
  })).min(2, "An experiment needs at least two groups.").max(MAX_GROUPS, `At most ${MAX_GROUPS} groups.`),
}).refine((v) => new Set(v.groups.map((g) => g.label.toLowerCase())).size === v.groups.length, { message: "Each group needs its own name.", path: ["groups"] });
export type ExperimentInput = z.input<typeof ExperimentSchema>;

export const TEMPLATES: { title: string; name: string; groups: { label: string; details: string }[] }[] = [
  {
    title: "Resume and referral", name: "Existing resume, matched resume or referral",
    groups: [
      { label: "Existing resume", details: "Send the usual resume as it is." },
      { label: "Matched resume", details: "Match the resume to the job description first." },
      { label: "Referral", details: "Apply through someone who works there." },
    ],
  },
  {
    title: "Resume only", name: "Existing resume or matched resume",
    groups: [
      { label: "Existing resume", details: "Send the usual resume as it is." },
      { label: "Matched resume", details: "Match the resume to the job description first." },
    ],
  },
  {
    title: "Speed", name: "New jobs or older ones",
    groups: [
      { label: "Posted in the last day", details: "Apply the day the job goes up or the day after." },
      { label: "Posted 3 or more days ago", details: "Apply to jobs that have been open a while." },
    ],
  },
  { title: "My own", name: "", groups: [{ label: "", details: "" }, { label: "", details: "" }] },
];

export type StoredExperiment = {
  id: string; name: string; status: "running" | "ended"; target: number; startedOn: string; endedOn: string | null; conclusion: string | null;
  arms: { id: string; label: string; details: string | null; assigned: number }[];
};
export type ExperimentGroup = {
  id: string; label: string; details: string | null;
  /** In the group, old enough to count, and too new. Applications not sent yet are only in `assigned`. */
  assigned: number; counted: number; waiting: number;
  callbacks: number; interviews: number;
  /** Percent, with the range the true rate is likely to be in. Null until something counts. */
  rate: number | null; low: number | null; high: number | null;
};
export type ExperimentVerdict = "early" | "ahead" | "winner" | "even";
export type ExperimentResult = Omit<StoredExperiment, "arms"> & {
  groups: ExperimentGroup[];
  verdict: ExperimentVerdict;
  headline: string;
  detail: string;
  /** Which group the next application should go to, while it runs. */
  next: { id: string; label: string } | null;
  /** Callback rate so far in each group, week by week of applying. */
  trend: { week: string; rates: (number | null)[] }[];
};
export type ExperimentsReport = {
  /** The callback rate so far on everything, in percent: what a group has to beat. */
  usual: number | null;
  running: number;
  experiments: ExperimentResult[];
};

/** A group's trend starts once it has this many counted. */
const TREND_FROM = 5;

/**
 * About how high a group's rate must be for a target this size to show a real difference from `usual`
 * (both in percent). Arcsine approximation: 5% two-sided, 80% power.
 */
export function smallestVisible(usual: number, perGroup: number): number {
  const a = Math.asin(Math.sqrt(Math.min(1, Math.max(0, usual / 100)))) + Math.sqrt(15.7 / perGroup) / 2;
  return a >= Math.PI / 2 ? 100 : Math.sin(a) ** 2 * 100;
}

/** What a target can and can't show, for the form. */
export function targetAdvice(usual: number | null, perGroup: number): string {
  if (!Number.isFinite(perGroup) || perGroup < MIN_GROUP) return `Use at least ${MIN_GROUP} in each group.`;
  // Without a rate of their own yet, 3% is a common one for cold applications.
  const from = usual === null || usual <= 0 ? 3 : usual;
  const to = Math.ceil(smallestVisible(from, perGroup));
  return `With ${perGroup} in each group, a real improvement shows up reliably only if it lifts callbacks from ${from.toFixed(1).replace(/\.0$/, "")}% to about ${to}% or more. Smaller gains need more applications.`;
}

const monday = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
};

function judgeGroups(e: StoredExperiment, groups: ExperimentGroup[]): Pick<ExperimentResult, "verdict" | "headline" | "detail"> {
  const g: Group[] = groups.map((x) => ({ label: x.label, n: x.counted, callbacks: x.callbacks }));
  const counted = g.reduce((n, x) => n + x.n, 0), callbacks = g.reduce((n, x) => n + x.callbacks, 0);
  const waiting = groups.reduce((n, x) => n + x.waiting, 0);
  const best = [...g].sort((x, y) => rate(y) - rate(x) || y.n - x.n)[0];
  const others = g.filter((x) => x !== best);
  const rest: Group = { label: "rest", n: others.reduce((n, x) => n + x.n, 0), callbacks: others.reduce((n, x) => n + x.callbacks, 0) };
  const against = others.length === 1 ? others[0].label : "the other groups";
  const full = g.every((x) => x.n >= e.target);
  const left = g.filter((x) => x.n < e.target).map((x) => `${e.target - x.n} more for ${x.label}`);
  const wait = `${left.length ? `Still to count: ${new Intl.ListFormat("en").format(left)}.` : ""}${waiting ? ` ${count(waiting, "application")} ${waiting === 1 ? "is" : "are"} under ${SETTLE_DAYS} days old and will count later.` : ""}`.trim();
  const ended = e.status === "ended";

  if (!counted) return {
    verdict: "early", headline: ended ? "Ended before anything counted" : "Nothing to count yet",
    detail: `Applications count once they are ${SETTLE_DAYS} days old. ${wait}`.trim(),
  };
  const numbers = `${best.label} got ${pctText(best)} (${best.callbacks} of ${best.n}), against ${pctText(rest)} for ${against} (${rest.callbacks} of ${rest.n}).`;
  if (g.some((x) => x.n < MIN_GROUP) || callbacks < 3) return {
    verdict: "early", headline: ended ? "Ended too early to tell" : "Too early to tell",
    detail: `${count(callbacks, "callback")} from ${counted} counted so far. ${!full || ended ? wait : "Every group has reached its target, but it takes at least 3 callbacks to compare them. Raise the target to go on."}`.trim(),
  };
  const v = judge(rest, best, g.length);
  if (v === "likely" && full) return { verdict: "winner", headline: `${best.label} works better`, detail: `${numbers} That is unlikely to be luck.` };
  if (v === "likely" || v === "possible") return {
    verdict: "ahead", headline: `${best.label} is ahead, but it isn't proven`,
    detail: `${numbers} ${v === "possible" ? luckText(rest, best, g.length) : "Early leads often fade, so wait for every group to reach its target."} ${wait}`.trim(),
  };
  return {
    verdict: full || ended ? "even" : "early", headline: full || ended ? "No clear difference" : "No difference so far",
    detail: `${numbers} That gap could easily be luck. ${wait}`.trim(),
  };
}

export function analyseExperiments(stored: StoredExperiment[], records: ShortlistApp[], today: string): ExperimentsReport {
  const { apps } = validateRecords(records, today);
  const settled = (a: ShortlistApp) => daysBetween(a.dateApplied, today) >= SETTLE_DAYS;
  const old = apps.filter(settled);
  const experiments = stored.map((e): ExperimentResult => {
    const { arms, ...rest } = e;
    const groups = arms.map((arm): ExperimentGroup => {
      const mine = apps.filter((a) => a.armId === arm.id);
      const ok = mine.filter(settled);
      const callbacks = ok.filter((a) => a.callback).length;
      const range = ok.length ? rateRange(callbacks, ok.length) : null;
      return {
        ...arm, counted: ok.length, waiting: mine.length - ok.length, callbacks,
        interviews: ok.filter((a) => a.reached === "interview" || a.reached === "offer").length,
        rate: ok.length ? (callbacks / ok.length) * 100 : null, low: range?.low ?? null, high: range?.high ?? null,
      };
    });
    const inIt = old.filter((a) => arms.some((x) => x.id === a.armId));
    // Weeks before any group has enough to draw are left out: one callback from one application reads as 100%.
    const trend = [...new Set(inIt.map((a) => monday(a.dateApplied)))].sort().map((week) => ({
      week,
      rates: arms.map((arm) => {
        const upTo = inIt.filter((a) => a.armId === arm.id && monday(a.dateApplied) <= week);
        return upTo.length >= TREND_FROM ? (upTo.filter((a) => a.callback).length / upTo.length) * 100 : null;
      }),
    })).filter((t) => t.rates.some((x) => x !== null));
    // The emptiest group, so they fill evenly and cover the same weeks.
    const next = e.status === "running" ? groups.filter((g) => g.assigned < e.target).sort((x, y) => x.assigned - y.assigned)[0] : undefined;
    return { ...rest, groups, ...judgeGroups(e, groups), next: next ? { id: next.id, label: next.label } : null, trend };
  });
  return {
    usual: old.length ? (old.filter((a) => a.callback).length / old.length) * 100 : null,
    running: experiments.filter((e) => e.status === "running").length, experiments,
  };
}
