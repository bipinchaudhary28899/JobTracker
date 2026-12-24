// How each place you apply is affecting the search: what comes back from LinkedIn, Naukri and the rest,
// how each one is being used, and what to change. Client-safe and pure; the rows come from
// getShortlistReport() in data.ts.
//
// It keeps to the rules in shortlist.ts: only applications old enough to have had a reply are counted,
// every platform is judged over the same weeks, and a gap is only called real when luck is unlikely.

import {
  BULK, LATE_DAYS, MIN_GROUP, MIN_SETTLED, OTHER_SITES, SETTLE_DAYS,
  count, daysBetween, group, judge, luckText, pctText, platformOf, postingAge, rate, sameWeeks, tooFew, validateRecords,
  type Group, type ShortlistApp,
} from "@/lib/shortlist";

/** What is recorded besides applications. */
export type Outreach = {
  /** People asked for a referral, and their answers. Asks made only by email or WhatsApp aren't counted. */
  asked: number;
  saidYes: number;
  saidNo: number;
  /** On the list, not asked yet. */
  toAsk: number;
  /** Daily tasks and how much of each was done in the last 30 days. Used when the title names a platform. */
  habits: { title: string; unit: string; done: number }[];
  /** Companies on the watchlist. */
  watched: string[];
};

/** good: keep doing it. bad: worth changing. missing: JobTracker can't tell. info: good to know. */
export type Fact = { tone: "good" | "bad" | "info" | "missing"; text: string };
export type PlatformVerdict = "better" | "maybe-better" | "same" | "maybe-worse" | "worse" | "unknown";
export type PlatformCard = {
  name: string;
  /** Every application sent there. The rest of the numbers are about the `counted` ones. */
  sent: number;
  counted: number;
  callbacks: number;
  interviews: number;
  rejected: number;
  silent: number;
  /** The result in a few words. */
  summary: string;
  verdict: PlatformVerdict;
  comparison: string | null;
  facts: Fact[];
  todo: string[];
};
export type PlatformReport = {
  title: string;
  /** The answer in a few words, what it rests on and how far to trust it. The web and the phone show these as they are. */
  headline: string;
  basis: string;
  note: string;
  /** No cards means there is nothing to compare yet. */
  cards: PlatformCard[];
  counted: number;
  callbacks: number;
};

/** Always shown on their own; other sites need enough applications first. */
const MAIN = ["LinkedIn", "Naukri"];
const WATCHLIST_MIN = 10;
const MAX_TODO = 3;

const listText = (xs: string[]) => new Intl.ListFormat("en").format(xs);
const inText = (name: string) => (name === OTHER_SITES ? "company sites and others" : name);
const interviewed = (a: ShortlistApp) => a.reached === "interview" || a.reached === "offer";
/** "1 post", not "1 posts". */
const amount = (n: number, unit: string) => `${n} ${n === 1 && /[^s]s$/i.test(unit) ? unit.slice(0, -1) : unit}`;

// Words that don't tell two companies apart: "Dell Technologies" and "Dell" are one.
const FILLER = /\b(technolog(y|ies)|tech|india|careers|jobs|inc|llp|llc|ltd|limited|pvt|private|software|labs?|group|corp(oration)?|company|services|web|development|cent(re|er)|global|systems|solutions)\b/g;
export function companyKey(name: string) {
  const words = name.toLowerCase().replace(/\(.*?\)/g, " ").replace(/[^a-z0-9]+/g, " ");
  return words.replace(FILLER, "").replace(/ /g, "") || words.replace(/ /g, "");
}

/** Something noticed about one platform, with what to do about it. */
type Finding = Fact & { todo?: string };

function callbackFinding(mine: ShortlistApp[]): Finding | null {
  const back = mine.filter((a) => a.callback);
  if (!back.length) return null;
  const companies = [...new Set(back.map((a) => a.company.trim()))];
  const text = `Called back by ${listText(companies.length > 5 ? [...companies.slice(0, 5), `${companies.length - 5} more`] : companies)}.`;
  if (back.some(interviewed)) return { tone: "good", text };

  const tests = back.filter((a) => a.reached === "assessment").length;
  const messages = back.length - tests;
  const left = back.filter((a) => a.withdrawn).length;
  const far = back.length === 1 ? `It got as far as a ${tests ? "test" : "recruiter's message"}.`
    : !messages ? "All of them got as far as a test."
    : !tests ? "All of them got as far as a recruiter's message."
    : `${tests} got as far as a test and ${messages} a recruiter's message.`;
  const withdrew = !left ? "" : back.length === 1 ? " You withdrew from it." : ` You withdrew from ${left}.`;
  return {
    tone: back.length > 1 ? "bad" : "info", text: `${text} ${far}${withdrew}`,
    todo: back.length > 1 ? "Answer recruiters and finish tests the same day, because that is where these stop." : undefined,
  };
}

function timingFinding(name: string, mine: ShortlistApp[]): Finding | null {
  const aged = mine.flatMap((a) => { const age = postingAge(a); return age === null ? [] : [{ a, age }]; });
  if (tooFew(aged.length, mine.length)) return {
    tone: "missing",
    text: `${aged.length ? `Only ${aged.length}` : "None"} of these ${mine.length} ${aged.length === 1 ? "has its" : "have their"} posting date saved, so this can't tell if you apply too late here.`,
    todo: "Write the posting date in the notes each time, like “Posted 2026-01-31”, so late applications show up.",
  };
  const late = group("late", aged.filter((x) => x.age > LATE_DAYS).map((x) => x.a));
  const early = group("early", aged.filter((x) => x.age <= LATE_DAYS).map((x) => x.a));
  const share = Math.round((late.n / aged.length) * 100);
  if (share < 30) return { tone: "good", text: `You're quick here: ${100 - share}% went in within a week of the job being posted.` };
  const said = `${share}% went in more than a week after the job was posted (${late.n} of ${aged.length}).`;
  const compare = late.n >= MIN_GROUP && early.n >= MIN_GROUP && late.callbacks + early.callbacks > 0;
  if (compare && rate(late) >= rate(early)) return { tone: "info", text: `${said} They did no worse than the fresher ones.` };
  return {
    tone: "bad",
    text: compare ? `${said} ${pctText(late)} of those got a callback, against ${pctText(early)} of the fresher ones.` : said,
    todo: name === OTHER_SITES ? "Sort by newest and skip jobs older than 3 days." : `Sort ${name} by date posted and skip jobs older than 3 days.`,
  };
}

function watchlistFinding(name: string, mine: ShortlistApp[], watched: Set<string>): Finding | null {
  if (watched.size < WATCHLIST_MIN || mine.length < MIN_GROUP) return null;
  const n = mine.filter((a) => watched.has(companyKey(a.company))).length;
  if (n / mine.length >= 0.25) return { tone: "good", text: `${n} of these ${mine.length} went to companies on your watchlist.` };
  return {
    tone: "bad",
    text: n ? `Only ${n} of these ${mine.length} went to a company on your watchlist.` : `None of these ${mine.length} went to a company on your watchlist.`,
    todo: `Start from your watchlist: pick a company, then look for its newest jobs ${name === OTHER_SITES ? "on its own site" : `on ${name}`}.`,
  };
}

function bulkFinding(mine: ShortlistApp[], perDay: Map<string, number>): Finding | null {
  const dated = mine.filter((a) => !a.dateEstimated);
  const busy = (a: ShortlistApp) => (perDay.get(a.dateApplied) ?? 0) >= BULK;
  const worse = group("busy", dated.filter(busy));
  const better = group("quiet", dated.filter((a) => !busy(a)));
  if (worse.n < MIN_GROUP || !["likely", "possible"].includes(judge(worse, better))) return null;
  return {
    tone: "bad",
    text: `On days when you sent ${BULK} or more, ${pctText(worse)} got a callback, against ${pctText(better)} on quieter days.`,
    todo: "Send fewer a day and spend the time on matching the resume to each job.",
  };
}

function oneCompanyFinding(mine: ShortlistApp[]): Finding | null {
  const per = new Map<string, ShortlistApp[]>();
  for (const a of mine) per.set(companyKey(a.company), [...(per.get(companyKey(a.company)) ?? []), a]);
  const top = [...per.values()].sort((x, y) => y.length - x.length)[0];
  if (!top || top.length < MIN_GROUP || top.length / mine.length < 0.2) return null;
  const rejected = top.filter((a) => a.rejected && !a.callback).length;
  return {
    tone: "bad",
    text: `${top.length} of these ${mine.length} went to ${top[0].company} alone, with ${count(top.filter((a) => a.callback).length, "callback")} and ${count(rejected, "rejection")}.`,
    todo: "Keep to the best one or two jobs at each company.",
  };
}

function silenceFinding(mine: ShortlistApp[], rejected: number): Finding | null {
  const waits = mine.flatMap((a) => (a.callback && a.calledBackOn ? [Math.max(0, daysBetween(a.dateApplied, a.calledBackOn))] : []));
  const longest = Math.max(0, ...waits);
  if (longest > SETTLE_DAYS || mine.length < 30) return null;
  const quiet = rejected <= mine.length * 0.05 ? `${rejected ? "almost nobody" : "nobody"} sent a rejection` : null;
  const fast = waits.length >= 3 ? `every callback came within ${longest < 2 ? "a day" : `${longest} days`}` : null;
  if (!quiet) return null;
  const text = fast ? `${fast} and ${quiet}` : quiet;
  return { tone: "info", text: `${text[0].toUpperCase()}${text.slice(1)}, so treat two quiet weeks as a no.` };
}

function referralFinding(o: Outreach, all: ShortlistApp[]): Finding {
  const sent = group("referred", all.filter((a) => a.referred));
  const open = Math.max(0, o.asked - o.saidYes - o.saidNo);
  const people = (n: number) => count(n, "person", "people");
  if (!o.asked) return {
    tone: "missing", text: "No one is recorded as asked for a referral, so this can't tell if the people you know here are helping.",
    todo: o.toAsk ? `Ask the ${people(o.toAsk)} on your list for a referral, a few a day. Start with a line about yourself.` : "Save the people you ask for a referral under Contacts, with what they said.",
  };
  const next = [
    open > 0 && `follow up once with the ${open} who ${open === 1 ? "hasn't" : "haven't"} said yes or no`,
    o.toAsk > 0 && `ask the ${o.toAsk} still on your list`,
  ].filter((x) => x !== false).join(", then ");
  const text = `You asked ${people(o.asked)} for a referral and ${o.saidYes || "nobody"} said yes`;
  return {
    tone: sent.callbacks ? "good" : "bad",
    text: sent.n ? `${text}. ${count(sent.n, "application")} went in with a referral and ${sent.callbacks || "none"} got a callback.`
      : o.saidYes ? `${text}, but no application has gone in with a referral yet.` : `${text}${o.asked > 1 ? " yet" : ""}.`,
    todo: `${next ? `Message a few people a day: ${next}. Start with a line about yourself, and` : "When someone says yes,"} apply through the referral${next ? " when someone says yes" : ""}.`,
  };
}

/** What JobTracker can't see, and where the platform itself shows it. */
function unseenFinding(name: string, habits: Outreach["habits"]): Finding | null {
  const where = name === "LinkedIn" ? "LinkedIn can: on your profile, Analytics shows profile views and search appearances."
    : name === "Naukri" ? "Naukri can: in My Naukri, Profile Performance shows what recruiters did." : null;
  if (!where) return null;
  const did = habits.length ? `You logged ${listText(habits.map((h) => amount(h.done, h.unit)))} in the last 30 days. ` : "";
  return { tone: "missing", text: `${did}JobTracker can't see how often recruiters find you. ${where} Compare it week by week.` };
}

function compare(mine: Group, rest: Group, tries: number): Pick<PlatformCard, "verdict" | "comparison"> {
  if (mine.n < MIN_SETTLED || rest.n < MIN_SETTLED) return { verdict: "unknown", comparison: null };
  const up = judge(rest, mine, tries), down = judge(mine, rest, tries);
  const verdict: PlatformVerdict = up === "likely" ? "better" : down === "likely" ? "worse"
    : up === "possible" ? "maybe-better" : down === "possible" ? "maybe-worse"
    : up === "unknown" && down === "unknown" ? "unknown" : "same";
  const close = Math.abs(rate(mine) - rate(rest)) <= Math.max(rate(mine), rate(rest)) * 0.25;
  const note = {
    better: "That is unlikely to be luck.", worse: "That is unlikely to be luck.",
    same: close ? "That's about the same." : "That gap could easily be luck.",
    "maybe-better": luckText(rest, mine, tries), "maybe-worse": luckText(mine, rest, tries), unknown: "That's too few to judge.",
  }[verdict];
  return { verdict, comparison: `${pctText(mine)} got a callback, against ${pctText(rest)} everywhere else. ${note}` };
}

function summarise(n: number, callbacks: number, interviews: number) {
  if (!n) return "No applications to count yet";
  if (n < MIN_SETTLED && !callbacks) return "Too few to judge yet";
  if (!callbacks) return `No callbacks from ${n} applications`;
  if (!interviews) return `${count(callbacks, "callback")}, no interviews yet`;
  if (interviews < callbacks) return `${callbacks} callbacks, ${interviews} became ${interviews === 1 ? "an interview" : "interviews"}`;
  return callbacks === 1 ? "1 callback, and it became an interview" : `${callbacks} callbacks, ${callbacks === 2 ? "both" : "all"} became interviews`;
}

function headline(cards: PlatformCard[]) {
  const judged = cards.filter((c) => c.counted >= MIN_SETTLED);
  if (judged.length < 2) return "Too early to compare platforms.";
  const is = (c: PlatformCard) => `${c.name} ${c.name === OTHER_SITES ? "are" : "is"}`;
  const best = judged.find((c) => c.verdict === "better");
  const worst = judged.find((c) => c.verdict === "worse");
  const lead = best ? `${is(best)} working better for you than the rest.`
    : worst ? `${is(worst)} working worse for you than the rest.`
    : judged.some((c) => c.callbacks) ? "No platform is clearly better at getting you a callback." : "No platform has brought a callback yet.";
  const from = cards.filter((c) => c.interviews);
  if (from.length !== 1) return lead;
  const n = from[0].interviews;
  return `${lead} ${n === 1 ? "Your one interview" : n === 2 ? "Both interviews" : `All ${n} interviews`} came from ${inText(from[0].name)}.`;
}

export function analysePlatforms(records: ShortlistApp[], o: Outreach, today: string): PlatformReport {
  const { apps: all } = validateRecords(records, today);
  const same = sameWeeks(all.filter((a) => daysBetween(a.dateApplied, today) >= SETTLE_DAYS), today);
  const seen = new Map<string, number>();
  for (const a of same.apps) { const p = platformOf(a.portal); if (p) seen.set(p, (seen.get(p) ?? 0) + 1); }
  /** Sites with only a handful of applications are counted with the others. */
  const label = (a: ShortlistApp) => { const p = platformOf(a.portal); return p && (MAIN.includes(p) || (seen.get(p) ?? 0) >= MIN_GROUP ? p : OTHER_SITES); };
  const habitsOf = (name: string) => o.habits.filter((h) => h.done > 0 && h.title.toLowerCase().includes(name.toLowerCase()));

  const named = same.apps.filter(label);
  const perDay = new Map<string, number>();
  for (const a of all) if (!a.dateEstimated) perDay.set(a.dateApplied, (perDay.get(a.dateApplied) ?? 0) + 1);
  const watched = new Set(o.watched.map(companyKey));

  const others = [...seen].filter(([p, n]) => !MAIN.includes(p) && p !== OTHER_SITES && n >= MIN_GROUP).sort((x, y) => y[1] - x[1]).map(([p]) => p);
  const names = [...MAIN, ...others, OTHER_SITES].filter((name) =>
    all.some((a) => label(a) === name) || habitsOf(name).length > 0 || (name === "LinkedIn" && o.asked > 0));
  const tries = names.filter((name) => named.filter((a) => label(a) === name).length >= MIN_SETTLED).length;

  const cards = names.map((name): PlatformCard => {
    const mine = named.filter((a) => label(a) === name);
    const g = group(name, mine);
    const rejected = mine.filter((a) => a.rejected && !a.callback).length;
    const interviews = mine.filter(interviewed).length;
    const findings = [
      callbackFinding(mine),
      name === "LinkedIn" ? referralFinding(o, all) : null,
      ...(g.n >= MIN_SETTLED ? [timingFinding(name, mine), watchlistFinding(name, mine, watched), bulkFinding(mine, perDay), oneCompanyFinding(mine), silenceFinding(mine, rejected)] : []),
      unseenFinding(name, habitsOf(name)),
    ].filter((x) => x !== null);
    // What is worth changing first, then what's missing, so the advice follows the same order.
    const order: Fact["tone"][] = ["bad", "good", "info", "missing"];
    findings.sort((x, y) => order.indexOf(x.tone) - order.indexOf(y.tone));
    return {
      name, sent: all.filter((a) => label(a) === name).length, counted: g.n, callbacks: g.callbacks, interviews, rejected,
      silent: g.n - g.callbacks - rejected, summary: summarise(g.n, g.callbacks, interviews),
      ...compare(g, group("rest", named.filter((a) => label(a) !== name)), tries),
      facts: findings.map(({ tone, text }) => ({ tone, text })),
      todo: findings.flatMap((f) => (f.todo ? [f.todo] : [])).slice(0, MAX_TODO),
    };
  });
  // Company sites alone leave nothing to compare.
  const shown = cards.some((c) => c.name !== OTHER_SITES) ? cards : [];
  const callbacks = named.filter((a) => a.callback).length;
  const unnamed = same.apps.length - named.length;
  const basis = !named.length ? `Applications count once they are ${SETTLE_DAYS} days old, so companies have had time to reply. None are yet.`
    : same.recent ? `Based on the ${named.length} applications from the last 3 months that are at least ${SETTLE_DAYS} days old, so every platform is judged over the same weeks.`
    : `Based on ${named.length === 1 ? "the one application that is" : `all ${named.length} applications that are`} at least ${SETTLE_DAYS} days old.`;
  return {
    title: MAIN.every((name) => shown.some((c) => c.name === name)) ? `How are ${listText(MAIN)} affecting my search?` : "How is each platform affecting my search?",
    headline: headline(shown),
    basis: !shown.length ? "Pick the platform on each application, such as LinkedIn, Naukri or the company's own site, to see how each one is working for you."
      : !unnamed ? basis : `${basis} Another ${unnamed === 1 ? "1 doesn't say where it was" : `${unnamed} don't say where they were`} sent.`,
    note: `A callback is a recruiter contact, assessment or interview. With ${callbacks || "none"} so far, read the gaps between platforms as hints, not proof.`,
    cards: shown, counted: named.length, callbacks,
  };
}
