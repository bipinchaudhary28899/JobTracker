// Finds what the student's rejections have in common, and which of five things they point to: how the resume
// presents them, seniority, years of experience, the wrong kind of role, or interviews.
// Client-safe and pure: the rows come from getShortlistReport() in data.ts.
//
// Companies rarely give a reason, so each rejection is checked for signs. Counting signs isn't enough: one
// company with many rejections would drown out the rest, and a sign that is just as common among the jobs that
// did call back explains nothing. A cause therefore has to hold without the biggest company, show up at
// several companies, and go with fewer callbacks.

import {
  AMBIGUOUS, count, daysBetween, group, judge, knowsSkill, MIN_GROUP, MIN_SETTLED, pctText, rate, SETTLE_DAYS, validateRecords, wordIn,
  type ShortlistApp, type ShortlistMe, type Verdict,
} from "@/lib/shortlist";
import { roundMeta } from "@/lib/tracks";

export type RejectionApp = ShortlistApp & {
  jobLevel: string | null;
  /** Type of the last interview round that wasn't cancelled. Weak topics are Interview intelligence's job. */
  lastRound: string | null;
};

export type RejectionKey = "positioning" | "seniority" | "experience" | "role" | "interview";
export type RejectionCause = {
  key: RejectionKey;
  name: string;
  verdict: Verdict;
  /** The result in a few words, for the collapsed row. */
  summary: string;
  finding: string;
  action: string;
  /** Parts of `checked`, for the bars. */
  parts: { label: string; n: number }[];
  /** Rejections that show this sign, out of those with the detail needed to tell. */
  n: number;
  checked: number;
  /** A few of the rejections, one per company first. */
  examples: string[];
};
export type RejectionReport = {
  headline: string;
  basis: string;
  note: string;
  enough: boolean;
  total: number;
  /** How far the rejected applications got. */
  stages: { label: string; n: number }[];
  /** Said when one company makes up much of the list. */
  concentration: string | null;
  /** Rejections with too little recorded to check any of the job-fit causes. */
  unclear: number;
  causes: RejectionCause[];
};

export const MIN_REJECTIONS = 5;
/** Years are rounded on profiles and in postings, so half a year either way is not a mismatch. */
const SLACK = 0.5;

type Side = "over" | "under" | "fits" | null; // the job asks for more than I have, for less, or fits
const side = (min: number | null, max: number | null, years: number): Side =>
  min === null && max === null ? null : min !== null && min > years + SLACK ? "over" : max !== null && max < years - SLACK ? "under" : "fits";

/** The usual years for a title's level, or null when the title doesn't show one. */
export function levelYears(title: string, jobLevel: string | null): [number, number] | null {
  const t = title.toLowerCase();
  const grade = (n: string) => new RegExp(`\\b(sde|swe|engineer|developer|analyst|designer|consultant|specialist|scientist)[\\s-]*(${n})\\b`).test(t);
  if (/\b(staff|principal|architect|director|head of|engineering manager)\b|\blead\b(?! gen)/.test(t) || grade("4|iv")) return [8, 40];
  if (/\b(senior|sr)\b/.test(t) || grade("3|iii")) return [5, 12];
  if (/\bintern(ship)?\b/.test(t)) return [0, 1];
  if (grade("2|ii")) return [2, 6];
  if (/\b(junior|jr|trainee|graduate|fresher|entry[\s-]level)\b/.test(t) || grade("1|i")) return [0, 3];
  const saved: Record<string, [number, number]> = { Intern: [0, 1], Junior: [0, 3], "Mid-level": [2, 6], Senior: [5, 12], Lead: [8, 40] };
  return (jobLevel && saved[jobLevel]) || null;
}

type Signs = { stated: Side; level: Side; stack: "fits" | "other" | null; fits: boolean };

function readSigns(a: RejectionApp, me: ShortlistMe, knows: (s: string) => boolean, isSkill: (s: string) => boolean, today: string): Signs {
  // Judge an old application by the experience the student had then.
  const years = me.experienceYears === null ? null : Math.max(0, me.experienceYears - daysBetween(a.dateApplied, today) / 365);
  const stated = years === null ? null : side(a.experienceMin, a.experienceMax, years);
  const usual = levelYears(a.title, a.jobLevel);
  // Titles mean different things at different companies, so years stated by the job win over the usual ones.
  const level = years === null || !usual ? null : stated === "fits" ? "fits" : side(usual[0], usual[1], years);

  // Only real skills count: "Full Stack" in the tech stack says nothing about a match, even with those words on the resume.
  const named = a.techStack.filter(isSkill);
  const inTitle = me.trackSkills.filter((s) => !AMBIGUOUS.has(s.toLowerCase()) && wordIn(a.title, s.replace(/\.js$/i, "")));
  let stack: Signs["stack"] = null;
  if (me.skills.length || me.resumeText) {
    if (named.length >= 2) stack = named.filter((s) => !knows(s)).length / named.length > 0.4 ? "other" : "fits";
    else if (inTitle.length) stack = inTitle.some(knows) ? "fits" : "other";
  }
  const checks = [stated, level, stack];
  return { stated, level, stack, fits: checks.includes("fits") && checks.every((c) => c === null || c === "fits") };
}

const companyKey = (a: ShortlistApp) => a.company.toLowerCase().replace(/[^a-z0-9]/g, "");
const companies = (apps: ShortlistApp[]) => new Set(apps.map(companyKey)).size;
const list = (xs: string[]) => new Intl.ListFormat("en").format(xs);
const share = (n: number, of: number) => (of ? n / of : 0);
const pct = (n: number, of: number) => `${Math.round(share(n, of) * 100)}%`;

function examplesOf(apps: RejectionApp[]) {
  const seen = new Set<string>();
  const first = apps.filter((a) => !seen.has(companyKey(a)) && seen.add(companyKey(a)));
  return [...first, ...apps.filter((a) => !first.includes(a))].slice(0, 4).map((a) => `${a.company}: ${a.title}`);
}

type Row = { a: RejectionApp; s: Signs };
type Top = { key: string; name: string; n: number } | null;

/** The share of rejections with a sign, taking the lower of "all" and "all but the biggest company". */
function steadyShare(hit: Row[], checked: Row[], top: Top) {
  const all = share(hit.length, checked.length);
  if (!top) return { value: all, text: "" };
  const without = (rows: Row[]) => rows.filter((r) => companyKey(r.a) !== top.key).length;
  const [h, c] = [without(hit), without(checked)];
  if (c < MIN_REJECTIONS) return { value: all, text: c ? ` Nearly all of these are ${top.name}, so it may only describe ${top.name}.` : "" };
  return { value: Math.min(all, share(h, c)), text: ` Without ${top.name} it is ${h} of ${c}.` };
}

/** Seniority, experience and role: does the job not fit, and do such jobs really do worse? */
function mismatch(o: {
  key: RejectionKey; name: string; screened: Row[]; settled: Row[]; top: Top;
  known: (s: Signs) => boolean; bad: (s: Signs) => boolean; parts: (rows: Row[]) => RejectionCause["parts"];
  isWhat: string; detail: string; fix: string; action: (rows: Row[]) => string;
}): RejectionCause {
  const checked = o.screened.filter((r) => o.known(r.s));
  const hit = checked.filter((r) => o.bad(r.s));
  const base = { key: o.key, name: o.name, n: hit.length, checked: checked.length, parts: o.parts(checked), examples: examplesOf(hit.map((r) => r.a)) };
  if (checked.length < MIN_REJECTIONS || checked.length < o.screened.length * 0.2) return {
    ...base, verdict: "unknown", summary: `Known for ${checked.length} of ${o.screened.length}`,
    finding: `${o.detail} is known for only ${checked.length} of the ${o.screened.length} rejections that came before any callback, too few to see a pattern.${hit.length ? ` ${hit.length} of those ${checked.length} ${hit.length === 1 ? "was" : "were"} ${o.isWhat}.` : ""}`,
    action: o.fix,
  };
  const steady = steadyShare(hit, checked, o.top);
  const tested = o.settled.filter((r) => o.known(r.s));
  const worse = group("", tested.filter((r) => o.bad(r.s)).map((r) => r.a));
  const better = group("", tested.filter((r) => !o.bad(r.s)).map((r) => r.a));
  const comparable = worse.n >= MIN_GROUP && better.n >= MIN_GROUP && worse.callbacks + better.callbacks >= 3;
  const where = companies(hit.map((r) => r.a));
  const noWorse = comparable && rate(worse) >= rate(better);
  const gap = comparable ? judge(worse, better) : "possible"; // with nothing to compare, the share alone can only make a suspect

  let verdict: Verdict = "unlikely";
  if (hit.length >= 3 && steady.value >= 0.25 && gap !== "unlikely") verdict = "possible";
  if (verdict === "possible" && hit.length >= 5 && where >= 3 && steady.value >= 0.4 && gap === "likely") verdict = "likely";

  const versus = `${pctText(worse)} of all your applications like that got a callback (${worse.callbacks} of ${worse.n}), against ${pctText(better)} of the rest (${better.callbacks} of ${better.n})`;
  const test = !hit.length ? ""
    : !comparable ? " There are too few callbacks to check whether such jobs really do worse."
    : noWorse ? ` But this isn't what decides it: ${versus}.`
    : ` ${versus}.${gap === "likely" ? "" : gap === "unlikely" ? " That difference is too small to mean much." : " That difference could still be luck."}`;
  return {
    ...base, verdict, summary: `${hit.length} of ${checked.length} rejections`,
    finding: `${hit.length} of the ${checked.length} rejections where this can be checked were ${o.isWhat}${hit.length ? `, at ${count(where, "company", "companies")}` : ""}.${hit.length ? steady.text : ""}${test}`,
    action: o.action(hit),
  };
}

const split = (of: (s: Signs) => Side, over: string, under: string) => (rows: Row[]) => [
  { label: over, n: rows.filter((r) => of(r.s) === "over").length },
  { label: under, n: rows.filter((r) => of(r.s) === "under").length },
  { label: "Fits", n: rows.filter((r) => of(r.s) === "fits").length },
];
const mostly = (rows: Row[], of: (s: Signs) => Side) => (rows.filter((r) => of(r.s) === "over").length * 2 >= rows.length ? "over" : "under");

/**
 * What is left when the job fits on paper and still says no before talking to the student. That is elimination,
 * not proof (applying late looks the same from here), so this is never more than "possible".
 */
function positioning(screened: Row[], settled: Row[], top: Top): RejectionCause {
  const checked = screened.filter((r) => r.s.stated || r.s.level || r.s.stack);
  const hit = checked.filter((r) => r.s.fits);
  const base = {
    key: "positioning" as const, name: "Resume positioning", n: hit.length, checked: checked.length, examples: examplesOf(hit.map((r) => r.a)),
    parts: [{ label: "Job fitted, still a no", n: hit.length }, { label: "Job didn't fit", n: checked.length - hit.length }],
  };
  const action = "Rewrite the top third of the resume for the job: its title in your headline, its must-have skills that you really have, and two results with numbers. Send that version to the next 20 jobs that fit, pick it on each application, and compare callbacks.";
  if (checked.length < MIN_REJECTIONS || checked.length < screened.length * 0.2) return {
    ...base, verdict: "unknown", summary: `Known for ${checked.length} of ${screened.length}`,
    finding: `This looks at jobs that fitted you and still said no without a callback. Whether the job fitted can be told for only ${checked.length} of ${screened.length}.`,
    action: "Fill in the experience range and tech stack when you add an application.",
  };
  const steady = steadyShare(hit, checked, top);
  const fitting = group("", settled.filter((r) => r.s.fits).map((r) => r.a));
  const where = companies(hit.map((r) => r.a));
  // When one in ten or more of the fitting jobs call back, the resume is getting through.
  const working = fitting.n >= MIN_SETTLED && rate(fitting) >= 0.1;
  const verdict: Verdict = hit.length >= 3 && steady.value >= 0.3 && !working ? "possible" : "unlikely";
  const thin = hit.filter((r) => [r.s.stated, r.s.level, r.s.stack].filter(Boolean).length === 1).length;
  const calls = fitting.n >= MIN_GROUP ? ` Of all your applications to jobs that fit, ${pctText(fitting)} got a callback (${fitting.callbacks} of ${fitting.n}).` : "";
  return {
    ...base, verdict, summary: `${hit.length} of ${checked.length} jobs fitted`,
    finding: `${hit.length} of ${checked.length} rejections came from jobs that fitted your level, experience and skills as far as they are recorded${hit.length ? `, at ${count(where, "company", "companies")}` : ""}, and said no on the application alone.${hit.length ? steady.text : ""}${calls}${verdict === "unlikely" ? "" : " When the job fits, what is left is how the resume and form present you, or things such as applying late or without a referral."}${thin ? ` For ${thin} of the ${hit.length} only one of level, experience and skills is recorded, so some may not have fitted after all.` : ""}`,
    action,
  };
}

function interviews(rejected: RejectionApp[], all: RejectionApp[]): RejectionCause {
  const lost = rejected.filter((a) => a.callback);
  const talked = lost.filter((a) => a.reached === "interview" || a.reached === "offer");
  const tests = lost.filter((a) => a.reached === "assessment");
  const reached = all.filter((a) => a.callback).length;
  const portion = share(lost.length, rejected.length);
  const verdict: Verdict = lost.length >= 3 && portion >= 0.4 ? "likely" : lost.length >= 2 && portion >= 0.2 ? "possible" : rejected.length >= 10 && portion < 0.2 ? "unlikely" : "unknown";
  const tally = (xs: string[]) => {
    const n = new Map<string, number>();
    for (const x of xs) n.set(x, (n.get(x) ?? 0) + 1);
    return [...n].sort((x, y) => y[1] - x[1]).map(([x]) => x);
  };
  const rounds = tally(lost.flatMap((a) => (a.lastRound ? [roundMeta(a.lastRound).label] : []))).slice(0, 3);
  const before = rejected.length - lost.length;
  return {
    key: "interview", name: "Interview performance", verdict, n: lost.length, checked: rejected.length,
    summary: `${lost.length} of ${rejected.length} after a callback`,
    finding: `${before} of ${rejected.length} rejections came before anyone spoke to you or tested you, and ${lost.length} after a callback. ${count(reached, "application")} in all got a callback.`
      + (rounds.length ? ` Last round before the no: ${list(rounds)}.` : "")
      + (verdict === "unlikely" ? ` Interviews aren't where most applications end.${reached < 10 ? " There are too few of them to say how well they go." : ""}` : verdict === "unknown" ? " That is too few to see a pattern." : ""),
    action: verdict === "likely" || verdict === "possible"
      ? `Practise ${tests.length > talked.length ? "timed online assessments" : "the rounds you last lost on"} before sending more applications, and note the questions after every round.`
      : "After each round, record the outcome, topics and questions, so a pattern can show up here.",
    parts: [
      { label: "Before any callback", n: before }, { label: "After recruiter contact", n: lost.length - talked.length - tests.length },
      { label: "After an assessment", n: tests.length }, { label: "After an interview", n: talked.length },
    ],
    examples: examplesOf(lost),
  };
}

const ORDER: Record<Verdict, number> = { likely: 0, possible: 1, unknown: 2, unlikely: 3 };

export function analyseRejections(records: RejectionApp[], me: ShortlistMe, today: string): RejectionReport {
  const { apps: all } = validateRecords(records, today);
  const rejected = all.filter((a) => a.rejected).sort((x, y) => y.dateApplied.localeCompare(x.dateApplied));
  const enough = rejected.length >= MIN_REJECTIONS;
  const knows = knowsSkill(me);
  const isSkill = knowsSkill({ ...me, skills: [...me.skills, ...me.trackSkills], resumeText: null });
  const row = (a: RejectionApp): Row => ({ a, s: readSigns(a, me, knows, isSkill, today) });
  const screened = rejected.filter((a) => !a.callback).map(row);
  // Callback rates count only applications old enough to have had a reply.
  const settled = all.filter((a) => daysBetween(a.dateApplied, today) >= SETTLE_DAYS).map(row);

  const per = new Map<string, NonNullable<Top>>();
  for (const a of rejected) {
    const c = per.get(companyKey(a)) ?? { key: companyKey(a), name: a.company, n: 0 };
    c.n++;
    per.set(c.key, c);
  }
  const biggest = [...per.values()].sort((x, y) => y.n - x.n)[0];
  const top: Top = biggest && biggest.n >= 3 && biggest.n >= rejected.length * 0.3 ? biggest : null;

  const noYears = me.experienceYears === null;
  const causes = !enough ? [] : [
    positioning(screened, settled, top),
    mismatch({
      key: "seniority", name: "Seniority", screened, settled, top, known: (s) => s.level !== null, bad: (s) => s.level === "over" || s.level === "under",
      parts: split((s) => s.level, "Too senior for you", "Too junior for you"), isWhat: "at a level that doesn't match your years when you applied",
      detail: "The job's level", fix: noYears ? "Add your years of experience in Profile." : "Pick the job level when the title doesn't show it.",
      action: (hit) => mostly(hit, (s) => s.level) === "over"
        ? "Apply at your own level first. For a senior role, apply only when the years it states include yours."
        : "Stop applying below your level: companies often turn down people with more experience than the role needs. Go for the next level up.",
    }),
    mismatch({
      key: "experience", name: "Years of experience", screened, settled, top, known: (s) => s.stated !== null, bad: (s) => s.stated === "over" || s.stated === "under",
      parts: split((s) => s.stated, "Asked for more", "Asked for less"), isWhat: "outside the years the job asked for",
      detail: "The experience asked for", fix: noYears ? "Add your years of experience in Profile." : "Fill in the experience range when you add an application, also on past rejections if the job page is still up.",
      action: (hit) => mostly(hit, (s) => s.stated) === "over" ? "Skip jobs whose minimum is more than half a year above your experience, unless someone refers you." : "Skip jobs whose maximum is below your experience.",
    }),
    mismatch({
      key: "role", name: "Role mismatch", screened, settled, top, known: (s) => s.stack !== null, bad: (s) => s.stack === "other",
      parts: (rows) => [{ label: "Different skills", n: rows.filter((r) => r.s.stack === "other").length }, { label: "Your skills", n: rows.filter((r) => r.s.stack === "fits").length }],
      isWhat: "for jobs built on skills that aren't on your resume or profile", detail: "What skills the job wanted",
      fix: me.skills.length || me.resumeText ? "Fill in the job's required skills under Tech stack when you add an application." : "Add your skills in Profile.",
      action: () => "Apply only where most of the must-have skills are ones you have. If you do have them, add them to your resume and profile.",
    }),
    interviews(rejected, all),
  ].sort((x, y) => ORDER[x.verdict] - ORDER[y.verdict] || (ORDER[x.verdict] < 2 ? share(y.n, y.checked) - share(x.n, x.checked) : 0));

  const named = (v: Verdict) => causes.filter((c) => c.verdict === v).map((c) => c.name.toLowerCase());
  const [likely, possible] = [named("likely"), named("possible")];
  const unclear = screened.filter((r) => !r.s.stated && !r.s.level && !r.s.stack).length;
  return {
    headline: likely.length ? `Most likely: ${list(likely)}`
      : possible.length ? `Nothing proven yet. Your rejections point to: ${list(possible)}`
      : "No clear pattern in your rejections yet",
    basis: enough ? `Based on all ${rejected.length} rejections, from ${count(per.size, "company", "companies")}, whatever date range is chosen above.`
      : `This needs ${MIN_REJECTIONS} rejections to look for a pattern. You have ${rejected.length}.`,
    note: "Companies rarely say why, so these are patterns, not their reasons. Applications that never got a reply aren't rejections. One rejection can count under more than one cause.",
    enough, total: rejected.length, unclear, causes,
    stages: [
      { label: "Before any callback", n: screened.length },
      { label: "After a callback or assessment", n: rejected.filter((a) => a.callback && a.reached !== "interview" && a.reached !== "offer").length },
      { label: "After an interview", n: rejected.filter((a) => a.callback && (a.reached === "interview" || a.reached === "offer")).length },
    ],
    concentration: enough && top
      ? `${top.n} of ${rejected.length} rejections (${pct(top.n, rejected.length)}) are from ${top.name}. Each cause below is also checked without ${top.name}, so one company doesn't decide the answer.${top.n >= 5 ? ` At ${top.name}, pick the one or two best-fitting jobs instead of applying widely.` : ""}`
      : null,
  };
}
