// The year wrap (/wrap): a 30-second video of the student's year. Client-safe: the maths, the words and the
// scene plan. The numbers come from src/lib/wrap-server.ts and the drawing is in src/components/wrap/.

/** The music is 128 beats a minute, so its 16 bars last exactly 30 seconds. Scenes change on a bar. */
export const BEAT = 60 / 128;
export const BAR = BEAT * 4;
export const LENGTH = BAR * 16;

export type WrapMetric = "applications" | "companies" | "best_day" | "interviews" | "active_days" | "streak";
export type WrapRow = { metric: WrapMetric; value: number; above: number | null; at_or_above: number | null; people: number | null };

export const METRIC_LABEL: Record<WrapMetric, string> = {
  applications: "Applications sent",
  companies: "Companies applied to",
  best_day: "Most applications in a day",
  interviews: "Interviews reached",
  active_days: "Active days",
  streak: "Most active days in a row",
};
/** How the comparison scene ends the sentence "Top 2% of JobTracker users worldwide ...". */
const FOR: Record<WrapMetric, string> = {
  applications: "for applications sent",
  companies: "for companies applied to",
  best_day: "for applications in one day",
  interviews: "for interviews reached",
  active_days: "for days spent on the hunt",
  streak: "for active days in a row",
};

/** Where the student stands on one number. `top` is the share of people at or above them, so ties never flatter. */
export type Standing = { metric: WrapMetric; label: string; phrase: string; value: number; place: number; people: number; top: number; ahead: number };

export function standing(r: WrapRow): Standing | null {
  if (r.above === null || r.at_or_above === null || !r.people || r.value <= 0) return null;
  return {
    metric: r.metric, label: METRIC_LABEL[r.metric], phrase: FOR[r.metric], value: r.value,
    place: r.above + 1, people: r.people,
    top: Math.max(1, Math.ceil((r.at_or_above / r.people) * 100)),
    ahead: Math.floor(((r.people - r.at_or_above) / r.people) * 100),
  };
}

export type WrapData = {
  year: number;
  firstName: string;
  numbers: Record<WrapMetric, number>;
  /** The day most applications went out ("12 Mar"). */
  bestDayOn: string;
  /** Applications sent per month, January first. */
  months: number[];
  /** Days of the year (0 = 1 January) with activity that counts. */
  activeOn: number[];
  daysInYear: number;
  shortlists: number;
  roundsCleared: number;
  offers: number;
  /** Applications a week, from the first one of the year to its end (or today). */
  perWeek: number;
  /** Best first. Empty when too few people used JobTracker that year. */
  standings: Standing[];
};

/** The first day of December the wrap is up. It goes away when the year ends. */
export const WRAP_FROM = 25;

/** The year being wrapped on this day (the student's own date), or null outside the last week of December. */
export function wrapYear(today: string) {
  const [y, m, d] = today.split("-").map(Number);
  return m === 12 && d >= WRAP_FROM ? y : null;
}

/** Best standing first; between equals, the order of METRIC_LABEL. */
export const rankStandings = (rows: WrapRow[]) =>
  (Object.keys(METRIC_LABEL) as WrapMetric[])
    .flatMap((k) => { const r = rows.find((x) => x.metric === k); const s = r && standing(r); return s ? [s] : []; })
    .sort((a, b) => a.top - b.top);

const dayOfYear = (iso: string) => Math.round((Date.parse(iso) - Date.parse(`${iso.slice(0, 4)}-01-01`)) / 86_400_000);
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const monthName = (i: number) => MONTHS[i];

/** Puts the year together from the database's totals and the student's dated facts (YYYY-MM-DD, any year). */
export function buildWrap(input: {
  year: number; today: string; name: string; rows: WrapRow[];
  applied: string[]; activeDays: string[]; shortlists: string[]; roundsCleared: string[]; offers: string[];
}): WrapData | null {
  const { year, rows } = input;
  const inYear = (ds: string[]) => ds.filter((d) => d.startsWith(`${year}-`));
  const numbers = Object.fromEntries((Object.keys(METRIC_LABEL) as WrapMetric[]).map((k) => [k, rows.find((r) => r.metric === k)?.value ?? 0])) as Record<WrapMetric, number>;
  const applied = inYear(input.applied).sort();
  if (!applied.length || !numbers.applications) return null;

  const months = Array<number>(12).fill(0);
  const perDay = new Map<string, number>();
  for (const d of applied) {
    months[Number(d.slice(5, 7)) - 1]++;
    perDay.set(d, (perDay.get(d) ?? 0) + 1);
  }
  const [best] = [...perDay].reduce((a, b) => (b[1] > a[1] ? b : a));
  const end = input.today < `${year}-12-31` ? input.today : `${year}-12-31`;
  const weeks = Math.max(1, (dayOfYear(end) - dayOfYear(applied[0]) + 1) / 7);
  return {
    year,
    firstName: input.name.trim().split(/\s+/)[0] || "You",
    numbers,
    bestDayOn: `${Number(best.slice(8))} ${MONTHS[Number(best.slice(5, 7)) - 1].slice(0, 3)}`,
    months,
    activeOn: [...new Set(inYear(input.activeDays))].map(dayOfYear).sort((a, b) => a - b),
    daysInYear: dayOfYear(`${year}-12-31`) + 1,
    shortlists: inYear(input.shortlists).length,
    roundsCleared: inYear(input.roundsCleared).length,
    offers: inYear(input.offers).length,
    perWeek: Math.round((applied.length / weeks) * 10) / 10,
    standings: rankStandings(rows),
  };
}

// ------------------------------------------------------------------ words

// The video is one template for everyone: the same scenes, movement and music file, with the student's numbers and
// the quotes that suit them drawn in by their own browser. No video is ever rendered or stored on the server.

/** The three quotes, picked by the numbers. The second is shown a word per beat, so it has at most three words. */
export function quotesFor(d: Pick<WrapData, "year" | "numbers" | "shortlists" | "offers">): [string, string, string] {
  const n = d.numbers;
  return [
    d.offers ? "You only needed one yes."
      : n.interviews ? "Every no got you closer."
      : d.shortlists ? "They are starting to notice."
      : n.applications < 10 ? "Every big thing starts small."
      : "It only takes one yes.",
    n.streak >= 14 ? "Discipline beats luck." : n.active_days >= 60 ? "Effort adds up." : "Keep showing up.",
    d.offers ? `Go bigger in ${d.year + 1}.` : `${d.year + 1} is yours.`,
  ];
}

/** Up to three results, biggest step first and never a zero. Without any reply yet, it's about the work put in. */
export function doorsFor(d: WrapData): { title: [string, string]; list: { value: number; label: string }[] } {
  const s = (n: number, one: string, many: string) => ({ value: n, label: n === 1 ? one : many });
  const some = (xs: { value: number; label: string }[]) => xs.filter((x) => x.value > 0).slice(0, 3);
  const results = some([
    s(d.offers, "offer", "offers"),
    s(d.numbers.interviews, "interview", "interviews"),
    s(d.shortlists, "shortlist", "shortlists"),
    s(d.roundsCleared, "round cleared", "rounds cleared"),
  ]);
  if (results.length) return { title: ["And it", "paid off"], list: results };
  return {
    title: ["You put in", "the work"],
    list: some([
      s(d.numbers.companies, "company applied to", "companies applied to"),
      s(d.numbers.best_day > 1 ? d.numbers.best_day : 0, "", "applications in one day"),
      s(d.numbers.streak > 1 ? d.numbers.streak : 0, "", "days in a row"),
      s(d.numbers.active_days, "active day", "active days"),
    ]),
  };
}

export type Compare =
  | { kind: "top"; s: Standing }
  | { kind: "ahead"; s: Standing }
  | { kind: "pace"; perWeek: number }
  | { kind: "shots"; n: number };

/** Being ahead of fewer people than this isn't something to put in someone's video; the page still lists their place. */
const AHEAD_MIN = 20;

/**
 * What the comparison scene says: a top place, else how many people they're ahead of. When neither is worth
 * showing (or too few people to compare), their own pace, or how many times they tried.
 */
export function compareFor(d: WrapData): Compare {
  const best = d.standings[0];
  if (best && best.top <= 50) return { kind: "top", s: best };
  if (best) {
    const ahead = d.standings.reduce((a, b) => (b.ahead > a.ahead ? b : a));
    if (ahead.ahead >= AHEAD_MIN) return { kind: "ahead", s: ahead };
  }
  return d.perWeek >= 1 ? { kind: "pace", perWeek: d.perWeek } : { kind: "shots", n: d.numbers.applications };
}

// ------------------------------------------------------------------ scenes

export const SCENES = [
  { key: "intro", label: "Intro", bars: 2 },
  { key: "applications", label: "Applications", bars: 2 },
  { key: "quote", label: "Quote", bars: 1 },
  { key: "months", label: "Best month", bars: 2 },
  { key: "days", label: "Active days", bars: 2 },
  { key: "words", label: "Quote", bars: 1 },
  { key: "doors", label: "Results", bars: 2 },
  { key: "compare", label: "How you compare", bars: 2 },
  { key: "summary", label: "Summary", bars: 2 },
] as const;
export type SceneKey = (typeof SCENES)[number]["key"];

/** Each scene with its start and length in seconds. */
export const TIMELINE = SCENES.reduce<{ key: SceneKey; label: string; start: number; length: number }[]>((out, s) => {
  const prev = out[out.length - 1];
  return [...out, { key: s.key, label: s.label, start: prev ? prev.start + prev.length : 0, length: s.bars * BAR }];
}, []);

export const sceneAt = (t: number) => Math.max(0, TIMELINE.findLastIndex((s) => t >= s.start - 1e-6));

/** For people who ask for less motion: each scene as it looks when everything in it has arrived. */
export const stillAt = (t: number) => { const s = TIMELINE[sceneAt(t)]; return s.start + s.length - 0.05; };
