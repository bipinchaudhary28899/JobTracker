// What gets callbacks: the student's own questions about companies, roles, resumes, referrals, speed, skills and
// level, each answered from their applications. Client-safe and pure; the rows come from getShortlistReport().
//
// shortlist.ts looks for what is going wrong, this looks for what is working. Both keep to the same rules: only
// applications old enough to have had a reply count, and a lead is called real only when luck is unlikely.

import { companyKey } from "@/lib/platforms";
import {
  AMBIGUOUS, MIN_GROUP, MIN_SETTLED, SETTLE_DAYS,
  count, daysBetween, group, judge, luckText, pctText, postingAge, rate, skillKey, tooFew, validateRecords, wordIn,
  type Group, type ShortlistApp,
} from "@/lib/shortlist";
import { getTrack, roleGroup } from "@/lib/tracks";

/** clear: unlikely to be luck. lead: ahead, not proven. even: no real difference. unknown: can't tell. record: counts, not a comparison. */
export type AnswerVerdict = "clear" | "lead" | "even" | "unknown" | "record";
export type ConversionAnswer = {
  key: "company" | "role" | "resume" | "referral" | "speed" | "stack" | "level";
  question: string;
  verdict: AnswerVerdict;
  /** The answer in a few words. */
  answer: string;
  detail: string;
  groups: Group[];
  /** How many of the counted applications had the detail this needs. */
  known: number;
  todo: string | null;
};
export type ConversionReport = {
  headline: string;
  basis: string;
  note: string;
  /** Every application sent, and the ones old enough to count. */
  sent: number;
  settled: number;
  callbacks: number;
  /** The callback rate in percent, and the range the true rate is likely to be in. */
  rate: number;
  low: number;
  high: number;
  enough: boolean;
  answers: ConversionAnswer[];
};

const listText = (xs: string[]) => new Intl.ListFormat("en").format(xs);
const plain = (v: number) => (v > 0 && v < 10 ? v.toFixed(1).replace(/\.0$/, "") : String(Math.round(v)));

/** The range the true rate is likely to be in (95% Wilson interval), in percent. */
export function rateRange(callbacks: number, n: number): { low: number; high: number } {
  if (!n) return { low: 0, high: 100 };
  const z = 1.96, p = callbacks / n, d = 1 + (z * z) / n;
  const mid = (p + (z * z) / (2 * n)) / d;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return { low: Math.max(0, mid - half) * 100, high: Math.min(1, mid + half) * 100 };
}

type Base = Pick<ConversionAnswer, "key" | "question" | "groups" | "known">;
type Counted = { settled: number; callbacks: number };

/** Callbacks whose details weren't recorded could belong to any group, so a result that leaves many out is only a lead. */
function gapText(known: number, all: Counted) {
  const missed = all.callbacks - known;
  return missed > 0 ? ` ${missed} of your ${all.callbacks} callbacks ${missed === 1 ? "isn't" : "aren't"} in this, because the detail wasn't recorded.` : "";
}

/** Compares `a` with `b`. The labels complete "Backend got..." and "8% of ... were called back". */
function versus(base: Base, a: Group, b: Group, all: Counted, o: {
  tries: number; aIs: string; bIs: string; win: string; lose: string; even: string; todoWin: string | null; todoLose: string | null; todoUnknown: string;
}): ConversionAnswer {
  const up = judge(b, a, o.tries), down = judge(a, b, o.tries);
  const numbers = `${pctText(a)} of ${o.aIs} got a callback (${a.callbacks} of ${a.n}), against ${pctText(b)} of ${o.bIs} (${b.callbacks} of ${b.n}).`;
  const gap = gapText(a.callbacks + b.callbacks, all);
  const holes = all.callbacks - a.callbacks - b.callbacks >= all.callbacks * 0.2;
  if (Math.min(a.n, b.n) < MIN_GROUP || (up === "unknown" && down === "unknown")) return {
    ...base, verdict: "unknown", answer: "Can't tell yet", detail: `${numbers} That is too few to judge.${gap}`, todo: o.todoUnknown,
  };
  for (const [v, worse, better, text, todo] of [[up, b, a, o.win, o.todoWin], [down, a, b, o.lose, o.todoLose]] as const) {
    if (v === "likely" && !holes) return { ...base, verdict: "clear", answer: text, detail: `${numbers} That is unlikely to be luck.${gap}`, todo };
    if (v === "likely" || v === "possible") return {
      ...base, verdict: "lead", answer: `${text}, but it isn't proven`, detail: `${numbers}${v === "possible" ? ` ${luckText(worse, better, o.tries)}` : ""}${gap}`, todo,
    };
  }
  return { ...base, verdict: "even", answer: o.even, detail: `${numbers} That gap could easily be luck.${gap}`, todo: null };
}

/** The best group against all the others. An application can carry several labels (skills). */
function bestOf(base: Omit<Base, "groups" | "known">, apps: ShortlistApp[], labelsOf: (a: ShortlistApp) => string[], all: Counted, o: {
  noun: string; missing: string; min?: number; todo: (best: string) => string;
}): ConversionAnswer {
  const labelled = apps.map((a) => ({ a, labels: labelsOf(a) })).filter((x) => x.labels.length > 0);
  const groups = [...new Set(labelled.flatMap((x) => x.labels))]
    .map((l) => group(l, labelled.filter((x) => x.labels.includes(l)).map((x) => x.a)))
    .sort((x, y) => y.n - x.n);
  const known = labelled.length;
  const min = o.min ?? MIN_SETTLED;
  const big = groups.filter((g) => g.n >= min);
  // The biggest groups, best first, so the bars read as a ranking. One callback from a handful isn't a high rate.
  const small = (g: Group) => (g.n < MIN_GROUP ? 1 : 0);
  const best = [...big].sort((x, y) => rate(y) - rate(x) || y.n - x.n)[0] as Group | undefined;
  const common = groups.slice(0, 6);
  // The one being named always has a bar, even when others are more common.
  if (best && !common.includes(best)) common[5] = best;
  const shown = common.sort((x, y) => small(x) - small(y) || rate(y) - rate(x) || y.n - x.n);
  const full: Base = { ...base, known, groups: shown };
  if (tooFew(known, apps.length)) return {
    ...full, verdict: "unknown", answer: "Not recorded often enough", todo: o.missing,
    detail: `The ${o.noun} is known for ${known} of ${count(apps.length, "application")}, too few to judge.`,
  };
  if (!best || groups.length < 2) return {
    ...full, verdict: "unknown", answer: "Nothing to compare yet", todo: o.missing,
    detail: `This compares one ${o.noun} with the rest, and needs at least ${min} applications in it.`,
  };
  const rest = group("rest", labelled.filter((x) => !x.labels.includes(best.label)).map((x) => x.a));
  return versus(full, best, rest, all, {
    tries: big.length, aIs: `${best.label} applications`, bIs: "the others", win: `${best.label} is ahead`, lose: `${best.label} is behind`,
    even: `No ${o.noun} clearly does better`, todoWin: o.todo(best.label), todoLose: null,
    todoUnknown: `Keep recording the ${o.noun}. Each new callback makes this clearer.`,
  });
}

function company(apps: ShortlistApp[], all: Counted): ConversionAnswer {
  const per = new Map<string, ShortlistApp[]>();
  for (const a of apps) per.set(companyKey(a.company), [...(per.get(companyKey(a.company)) ?? []), a]);
  const groups = [...per.values()].map((xs) => group(xs[0].company.trim(), xs));
  const replied = groups.filter((g) => g.callbacks > 0).sort((x, y) => y.callbacks - x.callbacks || rate(y) - rate(x));
  const quiet = groups.filter((g) => !g.callbacks && g.n >= 5).sort((x, y) => y.n - x.n);
  const base: Base = {
    key: "company", question: "Which companies respond most?", known: apps.length,
    groups: [...replied.slice(0, 5), ...quiet.slice(0, replied.length > 4 ? 1 : 3)],
  };
  const many = `You applied to ${count(groups.length, "company", "companies")}, mostly once or twice each, so one company's rate can't be judged on its own.`;
  const silent = quiet.length ? ` Most applications without a callback: ${listText(quiet.slice(0, 3).map((g) => `${g.label} (${g.n})`))}.` : "";
  const todo = quiet.length ? `Keep to the best one or two jobs at each company. ${quiet[0].label} has had ${quiet[0].n} without a callback.` : null;
  if (!replied.length) return { ...base, verdict: "record", answer: "None have called back yet", detail: `${many}${silent}`, todo };
  const top = replied[0];
  const ties = replied.filter((g) => g.callbacks === top.callbacks).length;
  return {
    ...base, verdict: "record", todo,
    answer: top.callbacks > 1 && ties === 1 ? `${top.label}, with ${top.callbacks} callbacks from ${count(top.n, "application")}`
      : `${count(all.callbacks, "callback")} from ${count(replied.length, "company", "companies")}`,
    detail: `${many}${silent}`,
  };
}

function referral(apps: ShortlistApp[], all: Counted): ConversionAnswer {
  const yes = group("With a referral", apps.filter((a) => a.referred));
  const no = group("Without", apps.filter((a) => !a.referred));
  const base: Base = { key: "referral", question: "Are referrals improving conversion?", known: apps.length, groups: [yes, no] };
  const todo = "When someone refers you, record it under Referrals and apply through their link, so it counts here.";
  if (yes.n < MIN_GROUP) return {
    ...base, verdict: "unknown", answer: yes.n ? `Only ${yes.n} referred so far` : "None sent with a referral yet", todo,
    detail: `${yes.n ? `${yes.n} of ${count(apps.length, "application")}` : `None of your ${count(apps.length, "application")}`} went in with a referral${yes.callbacks ? `, and ${yes.callbacks} got a callback` : ""}. ${MIN_GROUP} are enough to start comparing.`,
  };
  return versus(base, yes, no, all, {
    tries: 1, aIs: "referred applications", bIs: "the others", win: "Yes, referrals do better", lose: "No, referrals do worse", even: "No clear difference",
    todoWin: "Ask two or more people for a referral before you apply.", todoLose: "Check that referrers submitted you for the right job.", todoUnknown: todo,
  });
}

function speed(apps: ShortlistApp[], all: Counted): ConversionAnswer {
  const aged = apps.flatMap((a) => { const age = postingAge(a); return age === null ? [] : [{ a, age }]; });
  const pick = (lo: number, hi: number) => aged.filter((x) => x.age >= lo && x.age <= hi).map((x) => x.a);
  // Only the day of posting is known, not the hour, so "24 hours" is the same day or the next.
  const fast = group("Same or next day", pick(0, 1));
  const base: Base = {
    key: "speed", question: "Does applying within 24 hours help?", known: aged.length,
    groups: [fast, group("2 to 7 days after", pick(2, 7)), group("Over a week after", pick(8, Infinity))],
  };
  const todo = "Save the posting date when you apply, like “Posted 2026-01-31” in the notes. Naukri links are read automatically.";
  if (tooFew(aged.length, apps.length)) return {
    ...base, verdict: "unknown", answer: "Not recorded often enough", todo,
    detail: `The posting date is known for ${aged.length} of ${count(apps.length, "application")}, too few to judge.`,
  };
  const r = versus(base, fast, group("later", pick(2, Infinity)), all, {
    tries: 1, aIs: "those sent the same or next day", bIs: "those sent later", win: "Yes, quick ones do better", lose: "No, later ones do better",
    even: "No clear difference", todoWin: "Sort by newest and apply the day a job goes up.", todoLose: "Don't rush. Use the time to match the resume to the job.",
    todoUnknown: todo,
  });
  return { ...r, detail: `${r.detail} Sites show the day a job was posted, not the hour.` };
}

/** "MERN" names four skills at once. */
const BUNDLES: [RegExp, string[]][] = [
  [/\bmern\b/i, ["MongoDB", "Express", "React", "Node.js"]], [/\bmean\b/i, ["MongoDB", "Express", "Angular", "Node.js"]],
];

/** The skills a job asks for: the recorded ones, else those its title names. */
export function skillsOf(a: Pick<ShortlistApp, "techStack" | "title">, known: string[]): string[] {
  const label = new Map(known.map((s) => [skillKey(s), s]));
  if (a.techStack.length) return [...new Set(a.techStack.map((s) => label.get(skillKey(s)) ?? s))];
  const named = known.filter((s) => !AMBIGUOUS.has(s.toLowerCase()) && (wordIn(a.title, s) || wordIn(a.title, s.replace(/\.js$/i, "")) || wordIn(a.title, s.replace(/\.js$/i, "js"))));
  return [...new Set([...named, ...BUNDLES.flatMap(([re, skills]) => (re.test(a.title) ? skills : []))])];
}

function stack(apps: ShortlistApp[], track: string, all: Counted): ConversionAnswer {
  const t = getTrack(track);
  const listed = apps.filter((a) => a.techStack.length > 0).length;
  const r = bestOf(
    { key: "stack", question: track === "software" ? "Which tech stacks bring interviews?" : "Which skills bring interviews?" }, apps, (a) => skillsOf(a, t.skills), all,
    {
      noun: "skill", min: MIN_GROUP, todo: (best) => `Send more ${best} applications, and put that work near the top of the resume.`,
      missing: `Fill in the skills each job asks for under ${t.skillLabel}.`,
    },
  );
  const titles = r.known - listed;
  return titles > 0 ? { ...r, detail: `${r.detail} ${titles} of these ${r.known} go by the job title, because the skills weren't recorded.` } : r;
}

export type Level = 1 | 2 | 3;
/** The level a job is at: from its title, else from the level picked on the application. */
export function levelOf(a: Pick<ShortlistApp, "title" | "jobLevel">): Level | null {
  const t = a.title;
  const job = "(?:sde|swe|sdet|mts|engineer|developer|programmer|analyst|designer|development|software)";
  // "Developer 3-5 yrs" is experience, not a level.
  const has = (x: string) => new RegExp(`\\b${job}[\\s,(-]*(?:level\\s*)?${x}\\b(?!\\s*(?:-|–|to|\\+)?\\s*\\d*\\+?\\s*(?:years?|yrs?)\\b)`, "i").test(t);
  // "SDE 2" outranks "Senior" in the same title: the number is the company's own level.
  if (has("(?:iii|3|iv|4)")) return 3;
  if (has("(?:ii|2)")) return 2;
  if (has("(?:i|1)")) return 1;
  if (/\b(senior|sr|lead|staff|principal|architect|engineering manager)\b/i.test(t)) return 3;
  if (/\b(intern|internship|graduate|trainee|fresher|junior|jr|entry[\s-]level)\b/i.test(t)) return 1;
  const picked: Record<string, Level> = { Intern: 1, Junior: 1, "Mid-level": 2, Senior: 3, Lead: 3 };
  return (a.jobLevel && picked[a.jobLevel]) || null;
}

function level(apps: ShortlistApp[], track: string, all: Counted): ConversionAnswer {
  // No-break spaces, so a line never ends in "SDE".
  const names = track === "software" ? ["SDE\u00a01", "SDE\u00a02", "SDE\u00a03 or senior"] : ["Junior", "Mid-level", "Senior"];
  const at = (l: Level | null) => apps.filter((a) => levelOf(a) === l);
  const [one, two, three, none] = [group(names[0], at(1)), group(names[1], at(2)), group(names[2], at(3)), group("No level in the title", at(null))];
  const base: Base = {
    key: "level", question: `Are ${names[0]} or ${names[1]} applications doing better?`, known: one.n + two.n + three.n, groups: [one, two, three, none],
  };
  // This compares two levels only, so the callbacks at other levels aren't missing from it.
  const r = versus(base, two, one, { ...all, callbacks: one.callbacks + two.callbacks }, {
    tries: 2, aIs: `${names[1]} applications`, bIs: `${names[0]} ones`, win: `${names[1]} does better`, lose: `${names[0]} does better`, even: "No clear difference",
    todoWin: `Put more of your applications into ${names[1]} jobs.`, todoLose: `Put more of your applications into ${names[0]} jobs.`,
    todoUnknown: "Give it time: this needs at least 3 callbacks between the two.",
  });
  const elsewhere = three.callbacks + none.callbacks;
  const where = [three.callbacks ? `${three.callbacks} from ${names[2]} titles` : "", none.callbacks ? `${none.callbacks} from titles without a level` : ""].filter(Boolean);
  return elsewhere ? { ...r, detail: `${r.detail} Your other callbacks: ${listText(where)}.` } : r;
}

function headline(answers: ConversionAnswer[], callbacks: number) {
  const of = (v: AnswerVerdict) => answers.filter((a) => a.verdict === v);
  const lower = (s: string) => (/^(Yes|No), /.test(s) ? s.replace(/^(Yes|No), /, "") : s).replace(/, but it isn't proven$/, "");
  const clear = of("clear"), lead = of("lead");
  if (clear.length) return `Your results show it: ${listText(clear.map((a) => lower(a.answer)))}.`;
  if (lead.length) return `Nothing is proven yet. ${lead.length > 1 ? "Leads" : "One lead"} so far: ${listText(lead.map((a) => lower(a.answer)))}.`;
  return callbacks ? "Nothing clearly brings more callbacks yet." : "No callbacks to learn from yet.";
}

export function analyseConversion(records: ShortlistApp[], track: string, today: string): ConversionReport {
  const { apps } = validateRecords(records, today);
  const old = apps.filter((a) => daysBetween(a.dateApplied, today) >= SETTLE_DAYS);
  const g = group("all", old);
  const all: Counted = { settled: g.n, callbacks: g.callbacks };
  const enough = g.n >= MIN_SETTLED;
  const answers = !enough ? [] : [
    company(old, all),
    bestOf({ key: "role", question: "Which roles get the most callbacks?" }, old, (a) => [roleGroup(track, a.roleCategory, a.title)], all, {
      noun: "role", missing: "Set the role category on each application.",
      todo: (best) => `Send more ${best} applications, and lead with that work on the resume.`,
    }),
    level(old, track, all), stack(old, track, all), speed(old, all), referral(old, all),
    bestOf({ key: "resume", question: "Does one resume version do better?" }, old, (a) => (a.resume ? [a.resume] : []), all, {
      noun: "resume version", min: MIN_GROUP, todo: (best) => `Start from ${best} for new applications.`,
      missing: "Pick the resume you sent on each application. An experiment below is the quickest way to compare two versions.",
    }),
  ];
  const { low, high } = rateRange(g.callbacks, g.n);
  return {
    headline: headline(answers, g.callbacks),
    basis: enough ? `Counting the ${g.n} applications that are at least ${SETTLE_DAYS} days old, so companies have had time to reply.`
      : `This needs ${MIN_SETTLED} applications that are at least ${SETTLE_DAYS} days old, so companies have had time to reply. You have ${g.n}.`,
    note: `A callback is a recruiter contact, assessment or interview. With ${count(g.callbacks, "callback")} so far, your real rate is probably between ${plain(low)}% and ${plain(high)}%.`,
    sent: apps.length, settled: g.n, callbacks: g.callbacks, rate: rate(g) * 100, low, high, enough, answers,
  };
}
