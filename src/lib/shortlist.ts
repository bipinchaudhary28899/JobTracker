// Works out why applications aren't being shortlisted, from the student's own results.
// Client-safe and pure: the rows come from getShortlistReport() in data.ts.
//
// Each possible cause splits applications into a "better" and a "worse" group (applied early vs
// late, asks for my experience vs more) and compares callback rates. Callbacks are rare, so a gap
// can easily be luck: a cause is only "likely" when Fisher's exact test says luck is improbable. A
// big gap that isn't proven is "possible", with the odds of luck stated. A cause is never named
// when too few applications carry the detail it needs.

import { roleGroup } from "@/lib/tracks";

export const STAGES = ["contacted", "assessment", "interview", "offer"] as const;
export type Reached = (typeof STAGES)[number];

export type ShortlistApp = {
  company: string;
  title: string;
  roleCategory: string | null;
  location: string | null;
  workMode: string | null;
  /** Followed up before any callback. */
  followedUp: boolean;
  dateApplied: string;
  /** The notes say the apply date wasn't known, so another date (usually the rejection email's) stands in. */
  dateEstimated: boolean;
  callback: boolean;
  /** The furthest it got after a callback; null without one. */
  reached: Reached | null;
  /** The day of the first callback. */
  calledBackOn: string | null;
  rejected: boolean;
  withdrawn: boolean;
  portal: string | null;
  jobUrl: string | null;
  /** Posting date from the company's job board, when the job came from Job Finder. */
  boardPosted: string | null;
  /** The "posted ..." part of the notes, if any. */
  postedNote: string | null;
  experienceMin: number | null;
  experienceMax: number | null;
  salaryMaxLpa: number | null;
  techStack: string[];
  resume: string | null;
  referred: boolean;
  /** The level picked on the application, when there is one. */
  jobLevel?: string | null;
  /** The experiment group it belongs to (migration 024). */
  armId?: string | null;
};

export type ShortlistMe = {
  track: string;
  location: string | null;
  /** Skills of the student's career track, to recognise them in job titles. */
  trackSkills: string[];
  /** Resumes stored with their source text, and how many of those texts differ. */
  resumesStored: number;
  resumesDistinct: number;
  experienceYears: number | null;
  expectedCtcLpa: number | null;
  skills: string[];
  /** Source text of the latest resume, searched for skills missing from the profile. */
  resumeText: string | null;
};

export type Verdict = "likely" | "possible" | "unlikely" | "unknown";
export type Group = { label: string; n: number; callbacks: number };
export type Cause = {
  key: "timing" | "skills" | "experience" | "seniority" | "role" | "location" | "pay" | "resume" | "source" | "referral" | "followup" | "repeat" | "volume";
  question: string;
  verdict: Verdict;
  /** The result in a few words, for the collapsed row. */
  summary: string;
  finding: string;
  groups: Group[];
  /** How many of the counted applications had the detail this check needs. */
  known: number;
  action: string;
  /** For a comparison: how often luck alone would give the gap, and how many callbacks were in it. */
  luck?: number;
  callbacksCompared?: number;
};
/** Something in the records that couldn't be trusted, and what was done about it. */
export type DataCheck = { n: number; problem: string; done: string };
export type ShortlistReport = {
  /** The answer in a few words, what it rests on and how far to trust it. The web and the phone show these as they are. */
  headline: string;
  basis: string;
  note: string;
  total: number;
  checks: DataCheck[];
  /** Old enough to have had a reply; everything below counts only these. */
  settled: number;
  callbacks: number;
  rejected: number;
  silent: number;
  enough: boolean;
  causes: Cause[];
  /** What else decides who gets shortlisted, and how to check it by hand. */
  unseen: { name: string; check: string }[];
};

export const SETTLE_DAYS = 14;
export const MIN_SETTLED = 20;
export const MIN_GROUP = 10;
export const LATE_DAYS = 7;
export const BULK = 20;
/** How far back platforms are compared. See sameWeeks(). */
export const RECENT_DAYS = 90;

const DAY = 86400_000;
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
const isoDate = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null;
};
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

type PostingFields = Pick<ShortlistApp, "dateApplied" | "dateEstimated" | "jobUrl" | "boardPosted" | "postedNote">;
// Naukri job ids start with the day the job was created: ...-161125012345 is 16 Nov 2025.
const naukriDay = (url: string | null) =>
  url && /^https?:\/\/([\w-]+\.)*naukri\.com\//i.test(url) ? url.match(/-(\d{2})(\d{2})(\d{2})\d{6}(?!\d)/) : null;

/** Days the job had been open when applied to, or null when either date is missing or can't be right. */
export function postingAge(a: PostingFields): number | null {
  if (a.dateEstimated) return null;
  const check = (posted: string | null) => {
    if (!posted) return null;
    const age = daysBetween(posted, a.dateApplied);
    // A day early is a time-zone difference. Over a year is a job link reused for a new opening.
    return age < -1 || age > 365 ? null : Math.max(0, age);
  };
  const board = check(a.boardPosted);
  if (board !== null) return board;

  const note = a.postedNote?.toLowerCase() ?? "";
  if (/^posted (on )?(the )?same day/.test(note)) return 0;
  const iso = note.match(/^posted:? (?:on )?(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return check(isoDate(+iso[1], +iso[2], +iso[3]));
  const dm = note.match(/^posted:? (?:on )?(\d{1,2}) ([a-z]{3})/);
  if (dm && MONTHS.includes(dm[2])) {
    const year = +a.dateApplied.slice(0, 4);
    const month = MONTHS.indexOf(dm[2]) + 1;
    return check(isoDate(year, month, +dm[1])) ?? check(isoDate(year - 1, month, +dm[1]));
  }

  const id = naukriDay(a.jobUrl);
  return id ? check(isoDate(2000 + +id[3], +id[2], +id[1])) : null;
}

/** "Node.js", "NodeJS" and "node" are one skill. */
export const skillKey = (s: string) => {
  const k = s.toLowerCase().replace(/[\s.\-_/]/g, "");
  return k.length > 4 && k.endsWith("js") ? k.slice(0, -2) : k;
};

/** The job's own link, for spotting the same job twice. Null for general pages such as a careers home page. */
function jobLink(url: string | null) {
  if (!url) return null;
  try {
    const u = new URL(url);
    const id = `${u.pathname}${u.search}`;
    if (!/\d{4}|[0-9a-f]{8}-[0-9a-f]{4}/i.test(id)) return null;
    // Some sites keep the job id in the query, so only drop it when the path already has one.
    return `${u.hostname.replace(/^www\./, "")}${/\d{4}/.test(u.pathname) ? u.pathname : id}`.toLowerCase().replace(/\/$/, "");
  } catch {
    return null;
  }
}

/** A location that names a place, rather than only "India", "Hybrid" or "Multiple locations". */
const namesPlace = (location: string | null) =>
  /[a-z]{3}/i.test((location ?? "").replace(/\b(pan[\s-]?india|india|hybrid|remote|on[\s-]?site|in[\s-]?office|work from (home|office)|wfh|wfo|multiple|various|any(where)?|all|locations?|cities|city|days?|week|month|flexible)\b/gi, " "));

/**
 * Checks every record before it is counted. A value that can't be right is treated as not recorded,
 * so it can't tilt a comparison; only future-dated and duplicate records are dropped altogether.
 */
export function validateRecords<T extends ShortlistApp>(all: T[], today: string): { apps: T[]; checks: DataCheck[] } {
  const n = { future: 0, duplicate: 0, estimated: 0, posting: 0, experience: 0, salary: 0, location: 0 };
  const apps: T[] = [];
  const seen = new Map<string, T>();
  for (const raw of all) {
    if (daysBetween(raw.dateApplied, today) < -1 || Number.isNaN(Date.parse(raw.dateApplied))) { n.future++; continue; }
    const a = { ...raw };

    const { experienceMin: lo, experienceMax: hi } = a;
    if ((lo !== null && (lo < 0 || lo > 40)) || (hi !== null && (hi < 0 || hi > 40)) || (lo !== null && hi !== null && lo > hi)) {
      n.experience++;
      a.experienceMin = a.experienceMax = null;
    }
    // Rupees typed in a lakhs field, or a monthly figure.
    if (a.salaryMaxLpa !== null && (a.salaryMaxLpa < 1 || a.salaryMaxLpa > 300)) { n.salary++; a.salaryMaxLpa = null; }
    if (a.location && a.workMode !== "Remote" && !/remote|work from home/i.test(a.location) && !namesPlace(a.location)) { n.location++; a.location = null; }
    a.techStack = [...new Map(a.techStack.filter((x) => x.trim()).map((x) => [skillKey(x), x.trim()])).values()];

    const key = jobLink(a.jobUrl);
    const first = key ? seen.get(key) : undefined;
    if (first) {
      n.duplicate++;
      // One job, one result: keep the furthest it got.
      first.callback ||= a.callback;
      if (a.reached && (!first.reached || STAGES.indexOf(a.reached) > STAGES.indexOf(first.reached))) first.reached = a.reached;
      first.calledBackOn ??= a.calledBackOn;
      first.rejected ||= a.rejected;
      first.referred ||= a.referred;
      first.followedUp ||= a.followedUp;
      first.armId ??= a.armId;
      continue;
    }
    if (key) seen.set(key, a);
    if (a.dateEstimated) n.estimated++;
    else if ((a.boardPosted || a.postedNote || naukriDay(a.jobUrl)) && postingAge(a) === null) n.posting++;
    apps.push(a);
  }
  const checks: DataCheck[] = [
    { n: n.future, problem: "apply date in the future", done: "left out" },
    { n: n.duplicate, problem: "same job link recorded twice", done: "counted once" },
    { n: n.estimated, problem: "apply date marked as unknown in the notes", done: "left out of the timing checks" },
    { n: n.posting, problem: "posting date after you applied, or over a year before", done: "treated as not known" },
    { n: n.experience, problem: "experience range that can't be right", done: "treated as not known" },
    { n: n.salary, problem: "salary that can't be in LPA", done: "treated as not known" },
    { n: n.location, problem: "location without a city, such as “India” or “Hybrid”", done: "left out of the location check" },
  ].filter((c) => c.n > 0);
  return { apps, checks };
}

/** Chance of the worse group doing this badly if the two groups were really the same (one-sided Fisher). */
export function chanceOfGap(worse: Group, better: Group): number {
  const n = worse.n + better.n;
  const hits = worse.callbacks + better.callbacks;
  const lnFact = [0];
  for (let i = 1; i <= n; i++) lnFact[i] = lnFact[i - 1] + Math.log(i);
  const lnChoose = (a: number, b: number) => lnFact[a] - lnFact[b] - lnFact[a - b];
  let p = 0;
  for (let k = Math.max(0, hits - better.n); k <= worse.callbacks; k++) {
    p += Math.exp(lnChoose(worse.n, k) + lnChoose(better.n, hits - k) - lnChoose(n, hits));
  }
  return Math.min(1, p);
}

export const rate = (g: Group) => (g.n ? g.callbacks / g.n : 0);
export const pctText = (g: Group) => {
  const v = rate(g) * 100;
  return `${v > 0 && v < 10 ? v.toFixed(1).replace(/\.0$/, "") : Math.round(v)}%`;
};
const hits = (apps: ShortlistApp[]) => apps.filter((a) => a.callback).length;
export const group = (label: string, apps: ShortlistApp[]): Group => ({ label, n: apps.length, callbacks: hits(apps) });
export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** "1 post", not "1 posts". */
export const amount = (n: number, unit: string) => `${n} ${n === 1 && /[^s]s$/i.test(unit) ? unit.slice(0, -1) : unit}`;
export const listText = (xs: string[]) => new Intl.ListFormat("en").format(xs);

/** How often luck alone would give this gap. Picking the best of several groups gives luck several tries. */
export const luck = (worse: Group, better: Group, tries: number) => Math.min(1, chanceOfGap(worse, better) * tries);

export const luckText = (worse: Group, better: Group, tries = 1) =>
  `With so few callbacks, luck alone would give a gap this big about ${Math.max(5, Math.round(luck(worse, better, tries) * 20) * 5)}% of the time.`;

/** The wording a gap between the two groups has earned. */
export function judge(worse: Group, better: Group, tries = 1): Verdict {
  if (worse.n < MIN_GROUP && better.n >= 30) return "unlikely"; // hardly ever happens, so it can't be the main cause
  if (worse.n < MIN_GROUP || better.n < MIN_GROUP) return "unknown";
  if (worse.callbacks + better.callbacks < 3) return "unknown";
  if (rate(worse) >= rate(better)) return "unlikely";
  const p = luck(worse, better, tries);
  if (p < 0.05) return "likely";
  return rate(worse) <= rate(better) / 2 && p < 0.5 ? "possible" : "unlikely";
}

type Base = Pick<Cause, "key" | "question" | "known" | "groups">;
const unknown = (base: Base, summary: string, finding: string, action: string): Cause => ({ ...base, verdict: "unknown", summary, finding, action });

/** A cause judged by comparing two groups. `worseIs` and `betterIs` complete "3% of ... got a callback". */
function compared(base: Base, worse: Group, better: Group, o: {
  worseIs: string; betterIs: string; action: string; intro?: string; tries?: number;
}): Cause {
  const intro = o.intro ? `${o.intro} ` : "";
  if (!worse.n) return { ...base, verdict: "unlikely", summary: "Doesn't apply to you", finding: `${intro}None were ${o.worseIs}.`, action: o.action };
  if (!better.n) return unknown(base, "Nothing to compare", `${intro}All ${worse.n} were ${o.worseIs}, so there is nothing to compare with.`, o.action);
  const verdict = judge(worse, better, o.tries);
  let finding = `${intro}${pctText(better)} of ${o.betterIs} got a callback (${better.callbacks} of ${better.n}), against ${pctText(worse)} of ${o.worseIs} (${worse.callbacks} of ${worse.n}).`;
  if (verdict === "possible") finding += ` ${luckText(worse, better, o.tries)}`;
  if (verdict === "unknown") finding += " That is too few to judge.";
  return {
    ...base, verdict, summary: `${pctText(better)} vs ${pctText(worse)} called back`, finding, action: o.action,
    luck: luck(worse, better, o.tries ?? 1), callbacksCompared: worse.callbacks + better.callbacks,
  };
}

/**
 * A suspect rests only on the callbacks whose details were recorded. When several weren't, they could
 * belong to either group, so the report says so and "likely" is softened to "possible".
 */
function allowForGaps(c: Cause, callbacks: number): Cause {
  const missed = callbacks - (c.callbacksCompared ?? callbacks);
  if (missed <= 0 || (c.verdict !== "likely" && c.verdict !== "possible")) return c;
  return {
    ...c, verdict: missed >= callbacks * 0.2 ? "possible" : c.verdict,
    finding: `${c.finding} ${missed} of your ${callbacks} callbacks ${missed === 1 ? "isn't" : "aren't"} in this comparison because the detail wasn't recorded, so filling ${missed === 1 ? "it" : "those"} in could change the result.`,
  };
}

/** Too few applications carry the detail to say anything about all of them. */
export const tooFew = (known: number, settled: number) => known < MIN_SETTLED || known < settled * 0.2;
const recorded = (known: number, settled: number) => `Recorded on ${known} of ${settled}`;

/** For causes with no natural "worse" side (platform, role): the best group against all the others. */
function bestAgainstRest(base: Omit<Base, "groups" | "known">, apps: ShortlistApp[], labelOf: (a: ShortlistApp) => string | null, o: {
  noun: string; action: (best: string) => string; missing: string; intro?: string;
}): Cause {
  const labelled = apps.flatMap((a) => { const l = labelOf(a); return l ? [{ a, l }] : []; });
  const groups = [...new Set(labelled.map((x) => x.l))]
    .map((l) => group(l, labelled.filter((x) => x.l === l).map((x) => x.a))).sort((x, y) => y.n - x.n);
  const full = { ...base, known: labelled.length, groups: groups.slice(0, 6) };
  const big = groups.filter((g) => g.n >= MIN_SETTLED).sort((x, y) => rate(y) - rate(x));
  if (!big.length || groups.length < 2 || tooFew(labelled.length, apps.length)) return unknown(
    full, "Not enough to compare", `This compares one ${o.noun} with the rest, and needs at least ${MIN_SETTLED} applications in it.`, o.missing,
  );
  const best = big[0];
  const rest = group("rest", labelled.filter((x) => x.l !== best.label).map((x) => x.a));
  return compared(full, rest, best, { intro: o.intro, worseIs: "all the others", betterIs: `${best.label} applications`, action: o.action(best.label), tries: big.length });
}

function timing(apps: ShortlistApp[]): Cause {
  const aged = apps.flatMap((a) => { const age = postingAge(a); return age === null ? [] : [{ a, age }]; });
  const pick = (lo: number, hi: number) => aged.filter((x) => x.age >= lo && x.age <= hi).map((x) => x.a);
  const early = group("early", pick(0, LATE_DAYS));
  const late = group("late", pick(LATE_DAYS + 1, Infinity));
  const base: Base = {
    key: "timing", question: "Am I applying too late?", known: aged.length,
    groups: [
      group("0–1 days after posting", pick(0, 1)), group("2–7 days", pick(2, 7)),
      group("8–30 days", pick(8, 30)), group("Over 30 days", pick(31, Infinity)),
    ],
  };
  if (tooFew(aged.length, apps.length)) return unknown(
    base, recorded(aged.length, apps.length), `The posting date is known for ${aged.length} of ${count(apps.length, "application")}, too few to judge.`,
    "Write “Posted 2026-01-31” in an application's notes, with the date the job went up. Naukri links and jobs from Job Finder are read automatically.",
  );
  return compared(base, late, early, {
    intro: `Of ${aged.length} with a known posting date, ${Math.round((late.n / aged.length) * 100)}% went in more than a week after the job was posted.`,
    worseIs: "those sent more than a week after posting", betterIs: "those sent within a week",
    action: "Sort job searches by newest and skip anything older than 3 days, unless someone there can refer you.",
  });
}

export const wordIn = (text: string, word: string) =>
  new RegExp(`(^|[^a-z0-9])${word.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9])`).test(text.toLowerCase());
// Skill names that are also everyday words in job titles.
export const AMBIGUOUS = new Set(["go", "express", "swift", "excel"]);

/** Whether a skill is on the student's profile or in their latest resume. */
export function knowsSkill(me: ShortlistMe) {
  const mine = new Set(me.skills.map(skillKey));
  return (s: string) => mine.has(skillKey(s)) || (me.resumeText !== null && wordIn(me.resumeText, s));
}

function skills(apps: ShortlistApp[], me: ShortlistMe): Cause {
  const listed = apps.filter((a) => a.techStack.length > 0);
  const has = knowsSkill(me);
  const missing = new Map<string, { label: string; n: number }>();
  const good: ShortlistApp[] = [];
  const poor: ShortlistApp[] = [];
  for (const a of listed) {
    const gaps = a.techStack.filter((s) => !has(s));
    for (const s of gaps) {
      const m = missing.get(skillKey(s)) ?? { label: s, n: 0 };
      m.n++;
      missing.set(skillKey(s), m);
    }
    (gaps.length / a.techStack.length > 0.4 ? poor : good).push(a);
  }
  const better = group("Most skills match", good);
  const worse = group("Many skills missing", poor);
  const base: Base = { key: "skills", question: "Does my resume match the job's requirements?", known: listed.length, groups: [better, worse] };
  if (!me.skills.length && !me.resumeText) return unknown(
    { ...base, groups: [] }, "Your skills aren't saved", "There are no skills on your profile and no resume source to compare jobs with.",
    "Add your skills in Profile, or upload a resume with its LaTeX source.",
  );
  const top = [...missing.values()].sort((x, y) => y.n - x.n).slice(0, 4);
  const gapText = top.length ? ` Asked for most but not on your resume or profile: ${top.map((m) => `${m.label} (${m.n})`).join(", ")}.` : "";
  if (tooFew(listed.length, apps.length)) {
    // Titles are a rough stand-in: they show the wrong stack, not a missing must-have.
    const named = apps.map((a) => me.trackSkills.filter((s) => !AMBIGUOUS.has(s.toLowerCase()) && wordIn(a.title, s.replace(/\.js$/i, "")))).filter((x) => x.length);
    const fits = named.filter((x) => x.some(has)).length;
    const titles = named.length ? ` Going by titles alone, ${fits} of the ${named.length} that name a skill name one you have, so ${fits / named.length >= 0.8 ? "you are mostly picking the right kind of job" : "many are for a different stack"}. Titles don't show the other must-haves.` : "";
    return unknown(
      base, recorded(listed.length, apps.length),
      `The skills a job asks for are saved on ${listed.length} of ${count(apps.length, "application")}, too few to judge.${titles}${gapText}`,
      `Fill in the job's required skills under Tech stack each time you apply. It takes about ${Math.max(MIN_SETTLED, Math.ceil(apps.length * 0.2)) - listed.length} more to answer this.`,
    );
  }
  const c = compared(base, worse, better, {
    worseIs: "jobs where many of the skills are missing", betterIs: "jobs where most skills match",
    action: "Before applying, put the job's must-have skills that you really have near the top of the resume. Skip jobs where most are missing.",
  });
  return { ...c, finding: c.finding + gapText };
}

function experience(apps: ShortlistApp[], me: ShortlistMe): Cause {
  const key = "experience" as const;
  const question = "Are the jobs outside my experience range?";
  const years = me.experienceYears;
  if (years === null) return unknown({ key, question, known: 0, groups: [] }, "Not on your profile", "Your years of experience aren't on your profile.", "Add your years of experience in Profile.");
  const known = apps.filter((a) => a.experienceMin !== null || a.experienceMax !== null);
  const over = known.filter((a) => (a.experienceMin ?? 0) > years);
  const under = known.filter((a) => a.experienceMax !== null && a.experienceMax < years);
  const outside = new Set([...over, ...under]);
  const better = group("In your range", known.filter((a) => !outside.has(a)));
  const worse = group("outside", [...outside]);
  const base: Base = {
    key, question, known: known.length,
    groups: [better, group(`Asks for more than ${years} years`, over), group(`Asks for less than ${years} years`, under)],
  };
  if (tooFew(known.length, apps.length)) return unknown(
    base, recorded(known.length, apps.length), `The experience asked for is saved on ${known.length} of ${count(apps.length, "application")}, too few to judge.`,
    "Fill in the experience range when you add an application.",
  );
  return compared(base, worse, better, {
    worseIs: `jobs whose range doesn't include your ${years} years`, betterIs: "jobs in your range",
    action: "Keep to jobs whose range includes your years of experience.",
  });
}

function seniority(apps: ShortlistApp[]): Cause {
  const senior = (a: ShortlistApp) => /\b(senior|sr|lead|staff|principal|architect|manager|iii|iv)\b|\b(sde|engineer|developer)[\s-]*[34]\b/i.test(a.title);
  const worse = group("Senior or lead titles", apps.filter(senior));
  const better = group("Other titles", apps.filter((a) => !senior(a)));
  return compared({ key: "seniority", question: "Are the titles too senior for me?", known: apps.length, groups: [better, worse] }, worse, better, {
    worseIs: "senior or lead roles", betterIs: "other roles", action: "Apply to fewer senior and lead roles, and more at your own level.",
  });
}

const role = (apps: ShortlistApp[], me: ShortlistMe) =>
  bestAgainstRest({ key: "role", question: "Am I going for the wrong kind of role?" }, apps, (a) => roleGroup(me.track, a.roleCategory, a.title), {
    noun: "kind of role", missing: "Set the role category on each application.",
    action: (best) => `Send more ${best} applications, and lead with that work on the resume.`,
  });

// Cities that recruiters treat as one place.
const AREAS = [
  ["delhi", "ncr", "noida", "gurgaon", "gurugram", "ghaziabad", "faridabad"], ["bengaluru", "bangalore"], ["mumbai", "thane"],
  ["hyderabad", "secunderabad"], ["chennai", "madras"], ["kolkata", "calcutta"], ["kochi", "cochin"], ["chandigarh", "mohali", "panchkula"],
];

function location(apps: ShortlistApp[], me: ShortlistMe): Cause {
  const key = "location" as const;
  const question = "Am I too far from the job?";
  const home = me.location?.toLowerCase().trim();
  if (!home) return unknown({ key, question, known: 0, groups: [] }, "Not on your profile", "Your location isn't on your profile.", "Add your location in Profile.");
  const names = AREAS.find((x) => x.some((c) => wordIn(home, c))) ?? [home.split(",")[0].trim()];
  const known = apps.filter((a) => a.location || a.workMode === "Remote");
  const remote = known.filter((a) => a.workMode === "Remote" || /remote|work from home/i.test(a.location ?? ""));
  const near = known.filter((a) => !remote.includes(a) && names.some((c) => wordIn(a.location!, c)));
  const far = known.filter((a) => !remote.includes(a) && !near.includes(a));
  const base: Base = { key, question, known: known.length, groups: [group("Your area", near), group("Remote", remote), group("Another city", far)] };
  if (tooFew(known.length, apps.length)) return unknown(base, recorded(known.length, apps.length), `The location is saved on ${known.length} of ${count(apps.length, "application")}, too few to judge.`, "Fill in the location when you add an application.");
  return compared(base, group("far", far), group("near", [...near, ...remote]), {
    worseIs: "jobs in another city", betterIs: "jobs near you or remote",
    action: "Put “open to relocating to …” at the top of the resume and in your Naukri and LinkedIn profiles, so a recruiter filtering by city still sees you.",
  });
}

function resume(apps: ShortlistApp[], me: ShortlistMe): Cause {
  const linked = apps.filter((a) => a.resume);
  const groups = [...new Set(linked.map((a) => a.resume!))].map((n) => group(n, linked.filter((a) => a.resume === n))).sort((x, y) => y.n - x.n);
  const base: Base = { key: "resume", question: "Is my resume too generic?", known: linked.length, groups: groups.slice(0, 5) };
  const same = me.resumesStored >= 5 && me.resumesDistinct <= me.resumesStored / 2;
  const copies = same ? `You have ${me.resumesStored} resumes saved, but only ${count(me.resumesDistinct, "different text")} between them, so most companies get the same resume under another name. ` : "";
  const summary = same ? `${me.resumesStored} resumes, ${count(me.resumesDistinct, "real version")}` : recorded(linked.length, apps.length);
  const tested = groups.filter((g) => g.n >= MIN_GROUP);
  if (tooFew(linked.length, apps.length) || tested.length < 2) return unknown(
    base, summary,
    `${copies}The resume that was sent is recorded on ${linked.length} of ${count(apps.length, "application")}${groups.length === 1 ? ", all the same one" : ""}. Comparing needs two versions with at least ${MIN_GROUP} applications each.`,
    "Make two or three clearly different versions, for example frontend, backend and full stack. Pick the one you sent on each application, and compare them here after about 30 each.",
  );
  const order = [...tested].sort((x, y) => rate(x) - rate(y));
  const [worse, better] = [order[0], order[order.length - 1]];
  return compared(base, worse, better, {
    intro: copies.trim(), worseIs: `applications with ${worse.label}`, betterIs: `applications with ${better.label}`,
    tries: tested.length, action: `Use ${better.label} as your starting point for new applications.`,
  });
}

const PLATFORMS = ["Naukri", "LinkedIn", "Instahyre", "Indeed", "Wellfound", "Foundit", "Hirist", "Cutshort", "Internshala"];
export const OTHER_SITES = "Company sites and others";
/** The job site an application went through ("LinkedIn Easy Apply" and "LinkedIn Jobs" are one), or null when not recorded. */
export const platformOf = (portal: string | null) =>
  portal && (PLATFORMS.find((k) => portal.toLowerCase().includes(k.toLowerCase())) ?? OTHER_SITES);

/**
 * Platforms are compared over the same recent weeks. Someone who used LinkedIn in spring and Naukri in autumn
 * would otherwise be comparing two periods of their search, not two platforms. When the recent weeks hold too
 * little to go on, everything is used.
 */
export function sameWeeks(settled: ShortlistApp[], today: string): { apps: ShortlistApp[]; recent: boolean } {
  const apps = settled.filter((a) => daysBetween(a.dateApplied, today) <= RECENT_DAYS);
  const recent = apps.length >= MIN_SETTLED && (hits(apps) >= 3 || hits(apps) === hits(settled));
  return { apps: recent ? apps : settled, recent };
}

const source = (apps: ShortlistApp[], recent: boolean) =>
  bestAgainstRest(
    { key: "source", question: "Am I applying in the wrong places?" }, apps, (a) => platformOf(a.portal),
    {
      noun: "platform", missing: "Pick the platform on every application.",
      intro: recent ? "Counting the last 3 months only, so every platform is judged over the same weeks." : undefined,
      action: (best) => `${best} is giving you the most callbacks for your effort. The companies differ from place to place, so don't drop the others on this alone.`,
    },
  );

function referral(apps: ShortlistApp[]): Cause {
  const yes = group("Referred", apps.filter((a) => a.referred));
  const no = group("Applied cold", apps.filter((a) => !a.referred));
  const base: Base = { key: "referral", question: "Is it because I have no referral?", known: apps.length, groups: [yes, no] };
  if (yes.n < MIN_GROUP) return unknown(
    base, `${yes.n} of ${apps.length} referred`, `${yes.n === 0 ? `None of the ${apps.length}` : `Only ${yes.n} of ${apps.length}`} had a referral, too few to compare.`,
    `Ask for a referral at the companies you want most and record it under Referrals. ${MIN_GROUP} referred applications are enough to start comparing.`,
  );
  return compared(base, no, yes, { worseIs: "cold applications", betterIs: "referred applications", action: "Ask two or more people for a referral before you apply." });
}

function followup(apps: ShortlistApp[]): Cause {
  const yes = group("Followed up", apps.filter((a) => a.followedUp));
  const no = group("Never followed up", apps.filter((a) => !a.followedUp));
  const base: Base = { key: "followup", question: "Is it because I don't follow up?", known: apps.length, groups: [yes, no] };
  if (yes.n < MIN_GROUP) return unknown(
    base, `${yes.n} of ${apps.length} followed up`, `${yes.n === 0 ? `None of the ${apps.length} have` : `Only ${yes.n} of ${apps.length} have`} a follow-up logged, too few to compare.`,
    "A week after applying, message the recruiter or someone on the team, and log it as a follow-up on that application.",
  );
  return compared(base, no, yes, { worseIs: "those left alone", betterIs: "those you followed up on", action: "Follow up a week after applying." });
}

function repeat(apps: ShortlistApp[], all: ShortlistApp[]): Cause {
  const key = (a: ShortlistApp) => a.company.toLowerCase().replace(/[^a-z0-9]/g, "");
  const per = new Map<string, number>();
  for (const a of all) per.set(key(a), (per.get(key(a)) ?? 0) + 1);
  const often = (a: ShortlistApp) => per.get(key(a))! >= 3;
  const worse = group("3 or more at that company", apps.filter(often));
  const better = group("1 or 2 at that company", apps.filter((a) => !often(a)));
  return compared({ key: "repeat", question: "Am I applying to the same companies too often?", known: apps.length, groups: [better, worse] }, worse, better, {
    worseIs: "those sent to a company you applied to three or more times", betterIs: "the others",
    action: "Pick the one or two best-fitting jobs at each company.",
  });
}

function volume(apps: ShortlistApp[], all: ShortlistApp[]): Cause {
  const perDay = new Map<string, number>();
  const dated = apps.filter((a) => !a.dateEstimated);
  for (const a of all) if (!a.dateEstimated) perDay.set(a.dateApplied, (perDay.get(a.dateApplied) ?? 0) + 1);
  const bulk = (a: ShortlistApp) => perDay.get(a.dateApplied)! >= BULK;
  const worse = group(`${BULK} or more that day`, dated.filter(bulk));
  const better = group(`Fewer than ${BULK} that day`, dated.filter((a) => !bulk(a)));
  return compared({ key: "volume", question: "Am I sending too many at once?", known: dated.length, groups: [better, worse] }, worse, better, {
    worseIs: `those sent on days with ${BULK} or more`, betterIs: "those sent on quieter days",
    action: "Send fewer a day and spend the time saved on matching the resume to each job.",
  });
}

function pay(apps: ShortlistApp[], me: ShortlistMe): Cause {
  const key = "pay" as const;
  const question = "Am I asking for more than they pay?";
  const ask = me.expectedCtcLpa;
  if (ask === null) return unknown({ key, question, known: 0, groups: [] }, "Not on your profile", "Your expected CTC isn't on your profile.", "Add your expected CTC in Profile.");
  const known = apps.filter((a) => a.salaryMaxLpa !== null);
  const better = group(`Pays ${ask} LPA or more`, known.filter((a) => a.salaryMaxLpa! >= ask));
  const worse = group(`Tops out below ${ask} LPA`, known.filter((a) => a.salaryMaxLpa! < ask));
  const base: Base = { key, question, known: known.length, groups: [better, worse] };
  if (tooFew(known.length, apps.length)) return unknown(
    base, recorded(known.length, apps.length),
    `The salary range is saved on ${known.length} of ${count(apps.length, "application")}, as most jobs don't show one.${known.length ? ` ${worse.n} of those ${known.length} top out below the ${ask} LPA you ask for.` : ""}`,
    "Fill in the salary range when the job shows it.",
  );
  return compared(base, worse, better, {
    worseIs: `jobs that top out below ${ask} LPA`, betterIs: "jobs that pay it", action: "Skip jobs whose top salary is below what you ask for.",
  });
}

/** Suspects first, the one least likely to be luck on top; the rest keep their order. */
const strength = (c: Cause) => (c.verdict === "likely" ? 0 : c.verdict === "possible" ? 1 : 2) + (c.verdict === "likely" || c.verdict === "possible" ? Math.min(c.luck ?? 0, 0.99) : 0);

const NAMES: Record<Cause["key"], string> = {
  timing: "applying late", skills: "missing skills", experience: "experience range", seniority: "senior titles", role: "kind of role",
  location: "distance from the job", pay: "salary expectation", resume: "the resume", source: "where you apply",
  referral: "no referral", followup: "no follow-up", repeat: "repeat applications", volume: "applying in bulk",
};

/** Real factors that no tracker can see, with how to check each one. */
const UNSEEN = [
  { name: "Notice period", check: "Many Indian jobs filter for people who can join soon. State your notice period in the profile, and say if it can be shortened." },
  { name: "Competition", check: "LinkedIn shows how many people applied. Past a few hundred, a referral matters more than another application." },
  { name: "Software that can't read the resume", check: "Copy all the text out of your PDF and paste it into a note. If it's jumbled or missing parts, screening software may see the same." },
  { name: "Answers on the form", check: "Current salary, years with a skill and relocation are often used as filters. Make sure they agree with the resume." },
  { name: "Job already filled or on hold", check: "Reposted and month-old listings are the usual signs. Nothing you change will get a reply from these." },
  { name: "Outdated Naukri or LinkedIn profile", check: "Recruiters search these directly. Keep the headline, skills and last-updated date current." },
];

function headline(causes: Cause[]) {
  const named = (verdict: Verdict) => causes.filter((c) => c.verdict === verdict).map((c) => NAMES[c.key]);
  const likely = named("likely"), possible = named("possible");
  if (likely.length) return `Most likely: ${listText(likely)}`;
  if (possible.length) return `Nothing proven yet. Main ${possible.length > 1 ? "suspects" : "suspect"}: ${listText(possible)}`;
  return "No single cause stands out yet";
}

export function analyseShortlisting(records: ShortlistApp[], me: ShortlistMe, today: string): ShortlistReport {
  const { apps: all, checks } = validateRecords(records, today);
  // Recent applications may still get a reply. Counting only their early callbacks would flatter
  // them, so they're left out whatever happened to them.
  const apps = all.filter((a) => daysBetween(a.dateApplied, today) >= SETTLE_DAYS);
  const callbacks = hits(apps);
  const rejected = apps.filter((a) => a.rejected && !a.callback).length;
  const enough = apps.length >= MIN_SETTLED;
  const same = sameWeeks(apps, today);
  const causes = !enough ? [] : [
    timing(apps), skills(apps, me), resume(apps, me), referral(apps), experience(apps, me), seniority(apps), role(apps, me),
    location(apps, me), source(same.apps, same.recent), pay(apps, me), followup(apps), volume(apps, all), repeat(apps, all),
  ].map((c) => allowForGaps(c, c.key === "source" ? hits(same.apps) : callbacks)).sort((x, y) => strength(x) - strength(y));
  return {
    headline: headline(causes),
    basis: enough ? `Based on all ${apps.length} applications that are at least ${SETTLE_DAYS} days old, whatever date range is chosen above.`
      : `This needs ${MIN_SETTLED} applications that are at least ${SETTLE_DAYS} days old, so companies have had time to reply. You have ${apps.length}.`,
    note: `A callback is a recruiter contact, assessment or interview. These are patterns in your own applications, not reasons companies gave. With ${causes.length} factors checked, one can look like a cause by luck.`,
    total: records.length, checks, settled: apps.length, callbacks, rejected, silent: apps.length - callbacks - rejected, enough, causes, unseen: UNSEEN,
  };
}
