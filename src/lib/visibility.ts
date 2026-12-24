// How often people find the student on LinkedIn and Naukri. Only those sites know, so the counts are copied in
// about once a week, by the student or by their AI agent. This works out what changed, what was done in between
// and, after a few weeks, whether busier weeks bring more people in. Client-safe and pure: visibility-server.ts
// stores the counts (migration 021) and analysePlatforms() puts the result in the platform's card.

import { z } from "zod";
import { amount, count, daysBetween, listText } from "@/lib/shortlist";

export type CountDef = {
  key: string;
  platform: string;
  label: string;
  /** How many days the site counts back. Null where the site doesn't say, and then weeks aren't compared. */
  days: number | null;
  hint: string;
};

export const COUNTS: CountDef[] = [
  { key: "linkedin_profile_viewers", platform: "LinkedIn", label: "Profile viewers", days: 90, hint: "The last 90 days, or up to a year with LinkedIn Premium." },
  { key: "linkedin_search_appearances", platform: "LinkedIn", label: "Search appearances", days: null, hint: "How many people found you through a search." },
  { key: "linkedin_post_impressions", platform: "LinkedIn", label: "Post impressions", days: 7, hint: "How often your posts were seen in the last 7 days." },
  { key: "naukri_search_appearances", platform: "Naukri", label: "Search appearances", days: null, hint: "How often you came up when recruiters searched." },
  { key: "naukri_recruiter_actions", platform: "Naukri", label: "Recruiter actions", days: null, hint: "How often recruiters opened your profile, resume or contact details." },
];

/** `main` is the count that busy and quiet weeks are compared on. */
const SITES: Record<string, { title: string; who: string; purpose: string; where: string; url: string; main: string }> = {
  LinkedIn: {
    title: "How often people find you",
    who: "people",
    purpose: "your posts, comments and requests bring people to your profile",
    where: "On your LinkedIn profile, scroll down to Analytics.",
    url: "https://www.linkedin.com/in/me/",
    main: "linkedin_profile_viewers",
  },
  Naukri: {
    title: "How often recruiters find you",
    who: "recruiters",
    purpose: "your applications and profile updates bring recruiters to you",
    where: "On Naukri's home page, look under Profile performance.",
    url: "https://www.naukri.com/mnjuser/homepage",
    main: "naukri_recruiter_actions",
  },
};
export const COUNTED_SITES = Object.keys(SITES);

// ---- What may be saved

const BAD = "Use a whole number, like 1250.";
/** "4,321" is fine, because that is how the sites show it. An empty box means no number. */
const tidy = (v: unknown) => {
  if (typeof v !== "string") return v;
  const s = v.replace(/[,\s]/g, "");
  return !s ? null : /^\d+$/.test(s) ? Number(s) : v;
};
const Count = z.preprocess(tidy, z.number(BAD).int(BAD).min(0, BAD).max(100_000_000, "That number is too big.").nullable());
export const CountsSchema = z.strictObject(Object.fromEntries(COUNTS.map((c) => [c.key, Count.optional()])));

// ---- What the counts say

export type Reading = { key: string; day: string; value: number };
/** What was done on one platform: daily tasks that name it, and the days applications were sent there. */
export type Effort = { tasks: { unit: string | null; day: string; done: number }[]; applied: string[] };

export type VisibilityRow = {
  key: string;
  label: string;
  period: string | null;
  hint: string;
  value: string | null;
  /** "+18", against the day named in `read`. */
  change: string | null;
  trend: "up" | "down" | "same" | null;
};
export type Visibility = {
  site: string;
  title: string;
  /** "Read on 21 Dec, compared with 14 Dec". Null before the first entry. */
  read: string | null;
  /** The newest numbers are more than a week old. */
  due: boolean;
  rows: VisibilityRow[];
  text: string;
  /** Where the site shows the numbers. */
  where: string;
  url: string;
  today: string;
  /** The days with numbers, newest first: for the trend, and so a day can be corrected. */
  entries: { day: string; values: Record<string, number> }[];
};

/** Entries closer together than this belong to the same week. */
const WEEK = 6;
/** A longer gap says little about any one week. */
const MAX_GAP = 28;
const MIN_WEEKS = 4;
const MAX_WEEKS = 12;
const MAX_ENTRIES = 60;

const num = (n: number) => n.toLocaleString("en-US");
const isoBefore = (day: string, n: number) => new Date(Date.parse(day) - n * 86400_000).toISOString().slice(0, 10);
const dayText = (day: string, today: string) =>
  new Date(day).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC", ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }) });

/** "logged 80 requests and 1 post, and sent 3 applications there", for the days after `from` up to `to`. */
function doneBetween(e: Effort, from: string, to: string) {
  const inside = (day: string) => day > from && day <= to;
  const units = new Map<string, number>();
  for (const t of e.tasks) if (t.unit && inside(t.day)) units.set(t.unit, (units.get(t.unit) ?? 0) + t.done);
  const sent = e.applied.filter(inside).length;
  const parts = [
    units.size ? `logged ${listText([...units].map(([unit, n]) => amount(n, unit)))}` : null,
    sent ? `sent ${count(sent, "application")} there` : null,
  ].filter((x) => x !== null);
  return parts.join(", and ");
}

/** About a week between two entries: how many days a week the student was active there, and how far the count moved. */
type Week = { active: number; moved: number };

/** Null when nothing is recorded about what the student does there. */
function weeksOf(mine: Reading[], e: Effort): Week[] | null {
  const days = new Set([...e.tasks.map((t) => t.day), ...e.applied]);
  // Weeks before they started logging aren't quiet weeks: nothing is known about them.
  const known = (e.tasks.length ? e.tasks.map((t) => t.day) : e.applied).reduce<string | null>((a, b) => (a && a < b ? a : b), null);
  if (!known) return null;
  const weeks: Week[] = [];
  let end = mine[0];
  for (const r of mine.slice(1)) {
    const gap = daysBetween(r.day, end.day);
    if (gap < WEEK) continue;
    if (r.day < isoBefore(known, 1)) break;
    const active = [...days].filter((d) => d > r.day && d <= end.day).length;
    if (gap <= MAX_GAP) weeks.push({ active: Math.round((active / gap) * 7), moved: ((end.value - r.value) / gap) * 7 });
    end = r;
  }
  return weeks.slice(0, MAX_WEEKS);
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b), mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

const usual = (weeks: Week[]) => Math.round(median(weeks.map((w) => w.active)));

/** Busy and quiet weeks, told apart where the days active drop the most. Null when the weeks were too alike. */
function split(weeks: Week[]) {
  let best: { busy: Week[]; quiet: Week[]; drop: number; smaller: number } | null = null;
  for (const from of new Set(weeks.map((w) => w.active))) {
    const busy = weeks.filter((w) => w.active >= from), quiet = weeks.filter((w) => w.active < from);
    const smaller = Math.min(busy.length, quiet.length);
    // 6 days against 5 isn't a busy week against a quiet one.
    if (smaller < 2 || usual(busy) - usual(quiet) < 2) continue;
    const drop = from - Math.max(...quiet.map((w) => w.active));
    if (!best || drop > best.drop || (drop === best.drop && smaller > best.smaller)) best = { busy, quiet, drop, smaller };
  }
  return best;
}

/** How often luck alone would put the busy weeks this far ahead: every way of picking that many weeks is tried (rank sums). */
export function chanceAhead(busy: number[], quiet: number[]) {
  const all = [...busy, ...quiet];
  const ranks = all.map((x) => all.filter((y) => y < x).length + all.filter((y) => y === x).length / 2);
  const target = ranks.slice(0, busy.length).reduce((a, b) => a + b, 0);
  let ahead = 0, tried = 0;
  const pick = (from: number, left: number, sum: number) => {
    if (!left) { tried++; if (sum >= target - 1e-9) ahead++; return; }
    for (let i = from; i <= all.length - left; i++) pick(i + 1, left - 1, sum + ranks[i]);
  };
  pick(0, busy.length, 0);
  return ahead / tried;
}

type Compared = { finding: { tone: "good" | "info"; text: string } | null; soon: string | null };

function compareWeeks(site: string, def: CountDef, mine: Reading[], e: Effort): Compared {
  const nothing: Compared = { finding: null, soon: null };
  // Only a long running total can be compared by how far it moves from week to week.
  if (!def.days || def.days < 30 || mine.length < 2) return nothing;
  const weeks = weeksOf(mine, e);
  if (!weeks) return nothing;
  const left = MIN_WEEKS - weeks.length;
  if (left > 0) return { finding: null, soon: `${left} more weekly ${left === 1 ? "entry" : "entries"} and this can compare your busy weeks with your quiet ones.` };
  const s = split(weeks);
  if (!s) return { finding: null, soon: "You've been about equally active there every week, so there are no quiet weeks to compare with yet." };

  const middle = (ws: Week[]) => ({ days: usual(ws), moved: Math.round(median(ws.map((w) => w.moved))) });
  const busy = middle(s.busy), quiet = middle(s.quiet);
  const moved = (n: number) => (!n ? "stayed about level" : `${n < 0 ? "fell" : "grew"} by about ${num(Math.abs(n))} a week`);
  const text = `Your ${def.label.toLowerCase()} ${moved(busy.moved)} when you were active on ${site} ${count(busy.days, "day")} a week, and ${moved(quiet.moved)} ${quiet.days ? `when it was ${count(quiet.days, "day")}` : "in weeks you weren't"}.`;
  if (busy.moved <= quiet.moved) return { finding: { tone: "info", text: `${text} So being there more often hasn't brought more so far.` }, soon: null };
  const sure = chanceAhead(s.busy.map((w) => w.moved), s.quiet.map((w) => w.moved)) < 0.05;
  return { finding: { tone: sure ? "good" : "info", text: `${text} ${sure ? "That is unlikely to be luck." : `With ${weeks.length} weeks so far, that could still be luck.`}` }, soon: null };
}

/** Null for a platform that shows no such counts. `finding` belongs with the other things noticed about the platform. */
export function visibilityOf(site: string, readings: Reading[], e: Effort, today: string): { view: Visibility; finding: Compared["finding"] } | null {
  const s = SITES[site];
  if (!s) return null;
  const defs = COUNTS.filter((c) => c.platform === site);
  const saved = readings.filter((r) => r.day <= today && defs.some((c) => c.key === r.key)).sort((a, b) => b.day.localeCompare(a.day));
  const of = (key: string) => saved.filter((r) => r.key === key);
  const newest = saved[0]?.day ?? null;
  /** The entry to compare the newest with: about a week older, so adding one today doesn't hide the week's change. */
  const before = ([latest, ...older]: Reading[]) => older.find((r) => daysBetween(r.day, latest.day) >= WEEK) ?? older.at(-1);

  const fromOf = (mine: Reading[]) => (mine.length > 1 && mine[0].day === newest ? before(mine)! : null);
  /** The day the newest numbers are compared with. A count entered on other days names its own. */
  const base = defs.map((c) => fromOf(of(c.key))?.day).find(Boolean) ?? null;

  const rows = defs.map((c): VisibilityRow => {
    const mine = of(c.key), [latest] = mine;
    const row = { key: c.key, label: c.label, period: c.days ? `Last ${c.days} days` : null, hint: c.hint, value: latest ? num(latest.value) : null };
    // Left out of the newest entry: say how old it is instead of comparing it.
    if (latest && latest.day !== newest) return { ...row, change: `Read on ${dayText(latest.day, today)}`, trend: null };
    const from = fromOf(mine);
    if (!from) return { ...row, change: null, trend: null };
    const by = latest.value - from.value;
    const change = by ? `${by > 0 ? "+" : "−"}${num(Math.abs(by))}` : "No change";
    return { ...row, change: from.day === base ? change : `${change} since ${dayText(from.day, today)}`, trend: by > 0 ? "up" : by < 0 ? "down" : "same" };
  });

  const { finding, soon } = compareWeeks(site, defs.find((c) => c.key === s.main)!, of(s.main), e);
  const text = () => {
    if (!newest) {
      const did = doneBetween(e, isoBefore(today, 30), today);
      return `${did ? `You ${did} in the last 30 days. ` : ""}Only ${site} knows how many ${s.who} found you. Add its numbers about once a week to see if ${s.purpose}.`;
    }
    if (!base) return "Add them again in about a week to see what changed.";
    const between = `between ${dayText(base, today)} and ${dayText(newest, today)}`;
    const did = doneBetween(e, base, newest);
    return [`You ${did || "logged nothing there"} ${between}.`, soon].filter(Boolean).join(" ");
  };

  const byDay = new Map<string, Record<string, number>>();
  for (const r of saved) byDay.set(r.day, { ...byDay.get(r.day), [r.key]: r.value });
  return {
    finding,
    view: {
      site, title: s.title, read: newest && `Read on ${dayText(newest, today)}${base ? `, compared with ${dayText(base, today)}` : ""}`,
      due: newest !== null && daysBetween(newest, today) > 7, rows, text: text(), where: s.where, url: s.url, today,
      entries: [...byDay].slice(0, MAX_ENTRIES).map(([day, values]) => ({ day, values })),
    },
  };
}
