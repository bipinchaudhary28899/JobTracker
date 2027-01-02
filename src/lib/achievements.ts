// Achievement badges: the catalog and the pure maths that turns tracker data into badges.
// Client-safe (no server imports). The queries that gather the facts are in achievements-server.ts.
//
// Every badge here is backed by data the app already records:
//   applications (date_applied, company, status), status_events (stages an application ever reached),
//   interview_rounds (type, outcome), activities (the heatmap log) and portals (visits).
// There is one badge per thing worth tracking, and it levels up: it starts bronze and turns silver, gold,
// platinum and then diamond as the value grows. Count badges also know the day they reached a level (the
// day the Nth item happened); record badges (best day, streaks) know it from the scan.
// The number of each level is part of its artwork, so changing one means rendering it again: scripts/badges.

export type Tier = "bronze" | "silver" | "gold" | "platinum" | "diamond";
export const TIERS: Tier[] = ["bronze", "silver", "gold", "platinum", "diamond"];
export const TIER_LABEL: Record<Tier, string> = {
  bronze: "Bronze", silver: "Silver", gold: "Gold", platinum: "Platinum", diamond: "Diamond",
};
/** Accent colour per tier, for progress rings and text next to a badge. */
export const TIER_COLOR: Record<Tier, string> = {
  bronze: "#d08a4f", silver: "#c7d0da", gold: "#f2c230", platinum: "#b9d3ec", diamond: "#62d4ff",
};

export type BadgeShape = "hex" | "shield" | "round";
export type BadgeIcon =
  | "applied" | "company" | "bolt" | "calendar" | "streak" | "weekday" | "week" | "activity"
  | "viewed" | "callback" | "rate" | "assessment" | "interview" | "cleared" | "prep" | "offer"
  | "outreach" | "portal";

export type GroupKey = "applications" | "consistency" | "responses" | "interviews" | "offers" | "networking";
export const GROUPS: { key: GroupKey; label: string; blurb: string }[] = [
  { key: "applications", label: "Applications", blurb: "Every application you send counts." },
  { key: "consistency", label: "Consistency", blurb: "Show up day after day." },
  { key: "responses", label: "Responses", blurb: "Recruiters noticing you." },
  { key: "interviews", label: "Interviews", blurb: "Calls, assessments and rounds cleared." },
  { key: "offers", label: "Offers", blurb: "The ones that count most." },
  { key: "networking", label: "Networking", blurb: "Follow-ups, outreach and portals." },
];

type Rung = { at: number; tier: Tier };
/** The value that reaches each level, in order. Fewer than five means the badge starts at a higher tier. */
const levels = (...at: number[]): Rung[] => at.map((n, i) => ({ at: n, tier: TIERS[TIERS.length - at.length + i] }));

export type SeriesDef = {
  key: string;
  group: GroupKey;
  name: string;
  /** How the value is measured, shown under the series name. */
  description: string;
  icon: BadgeIcon;
  shape: BadgeShape;
  /** Unit for titles: `${n} ${unit}`. */
  unit: [singular: string, plural: string];
  /** Values are percentages (response rate). */
  percent?: boolean;
  /** The badge's levels, lowest first. */
  rungs: Rung[];
};

export const SERIES: SeriesDef[] = [
  // ---- Applications
  {
    key: "applications", group: "applications", name: "Applications", icon: "applied", shape: "hex",
    description: "Applications that went out (any status from Applied onwards). The same job logged twice counts once.",
    unit: ["application", "applications"], rungs: levels(100, 300, 700, 1500, 4000),
  },
  {
    key: "companies", group: "applications", name: "Companies", icon: "company", shape: "hex",
    description: "Different companies you have applied to. Other spellings of one name count as the same company.",
    unit: ["company", "companies"], rungs: levels(60, 200, 400, 900, 2000),
  },
  {
    key: "best_day", group: "applications", name: "Best day", icon: "bolt", shape: "hex",
    description: "Most applications you have sent in one day.",
    unit: ["in a day", "in a day"], rungs: levels(20, 40, 80, 125, 200),
  },
  {
    key: "best_week", group: "applications", name: "Best week", icon: "week", shape: "hex",
    description: "Most applications you have sent in one week (Monday to Sunday).",
    unit: ["in a week", "in a week"], rungs: levels(50, 100, 200, 350, 700),
  },

  // ---- Consistency
  {
    key: "apply_streak", group: "consistency", name: "Daily streak", icon: "streak", shape: "round",
    description: "Most days in a row with at least one application.",
    unit: ["day in a row", "days in a row"], rungs: levels(10, 30, 60, 120, 240),
  },
  {
    key: "weekday_run", group: "consistency", name: "Weekday streak", icon: "weekday", shape: "round",
    description: "Most weekdays in a row with an application (weekends don't break it).",
    unit: ["weekday in a row", "weekdays in a row"], rungs: levels(20, 45, 90, 150, 260),
  },
  {
    key: "week_streak", group: "consistency", name: "Weekly streak", icon: "calendar", shape: "round",
    description: "Most weeks in a row with at least one application.",
    unit: ["week in a row", "weeks in a row"], rungs: levels(8, 20, 40, 75, 150),
  },
  {
    key: "active_days", group: "consistency", name: "Active days", icon: "activity", shape: "round",
    description: "Days with logged activity that counts toward your heatmap.",
    unit: ["active day", "active days"], rungs: levels(60, 150, 300, 450, 700),
  },

  // ---- Responses
  {
    key: "callbacks", group: "responses", name: "Shortlists", icon: "callback", shape: "shield",
    description: "Applications that got a recruiter call, assessment or interview.",
    unit: ["shortlist", "shortlists"], rungs: levels(10, 25, 60, 120, 250),
  },
  {
    key: "viewed", group: "responses", name: "Resume views", icon: "viewed", shape: "shield",
    description: "Applications marked Resume Viewed at some point.",
    unit: ["resume view", "resume views"], rungs: levels(20, 50, 125, 250, 500),
  },
  {
    key: "response_rate", group: "responses", name: "Response rate", icon: "rate", shape: "shield", percent: true,
    description: "The best share of your applications that got any response (rejections count). Needs 50+ applications. Once earned, it stays.",
    unit: ["% response rate", "% response rate"], rungs: levels(15, 25, 35, 45, 60),
  },

  // ---- Interviews
  {
    key: "interviews", group: "interviews", name: "Interviews", icon: "interview", shape: "shield",
    description: "Applications where you attended an interview. One that is only scheduled counts once it's done.",
    unit: ["interview", "interviews"], rungs: levels(3, 10, 25, 50, 100),
  },
  {
    key: "assessments", group: "interviews", name: "Assessments", icon: "assessment", shape: "shield",
    description: "Applications that sent you an online assessment or take-home.",
    unit: ["assessment", "assessments"], rungs: levels(10, 25, 50, 100, 175),
  },
  {
    key: "rounds_cleared", group: "interviews", name: "Rounds cleared", icon: "cleared", shape: "shield",
    description: "Interview rounds marked Passed.",
    unit: ["round cleared", "rounds cleared"], rungs: levels(3, 10, 25, 50, 100),
  },
  {
    key: "prep", group: "interviews", name: "Prep sessions", icon: "prep", shape: "shield",
    description: "Interview preparation sessions of 15 minutes or more. Without the minutes, one a day counts.",
    unit: ["prep session", "prep sessions"], rungs: levels(25, 75, 175, 350, 700),
  },

  // ---- Offers (the first one is already gold)
  {
    key: "offers", group: "offers", name: "Offers", icon: "offer", shape: "shield",
    description: "Applications that reached Offer Received.",
    unit: ["offer", "offers"], rungs: levels(1, 4, 8),
  },

  // ---- Networking
  {
    key: "outreach", group: "networking", name: "Outreach", icon: "outreach", shape: "round",
    description: "Follow-ups and recruiter outreach in your activity log. The same one logged twice in a day counts once.",
    unit: ["follow-up", "follow-ups"], rungs: levels(50, 200, 500, 1000, 2000),
  },
  {
    key: "portals", group: "networking", name: "Portals", icon: "portal", shape: "round",
    description: "Career portals and company boards you have explored.",
    unit: ["portal", "portals"], rungs: levels(25, 75, 150, 250, 500),
  },
];

// ------------------------------------------------------------------ combinations

/** One goal of a combination: a count that reaches `at`, a response rate over enough applications, or Gold in a group. */
type ComboPart =
  | { series: string; at: number; label: string }
  | { rate: number; over: number; label: string }
  | { referrals: number; label: string }
  | { gold: GroupKey; label: string };

export type ComboDef = { key: string; name: string; description: string; tier: Tier; parts: ComboPart[] };

/** Badges for reaching several goals together. They have one level, and every goal is something the app records. */
export const COMBOS: ComboDef[] = [
  {
    key: "job_search_warrior", name: "Job Search Warrior", tier: "gold",
    description: "Apply widely and keep showing up.",
    parts: [{ series: "applications", at: 100, label: "Applications" }, { series: "active_days", at: 30, label: "Active days" }],
  },
  {
    key: "interview_ready", name: "Interview Ready", tier: "gold",
    description: "Take the tests, and prepare for what comes after them.",
    parts: [{ series: "assessments", at: 10, label: "Assessments" }, { series: "prep", at: 10, label: "Prep sessions" }],
  },
  {
    key: "networking_champion", name: "Networking Champion", tier: "gold",
    description: "Reach out and follow up, and have people refer you.",
    parts: [{ series: "outreach", at: 50, label: "Outreach" }, { referrals: 10, label: "Referrals received" }],
  },
  {
    key: "complete_candidate", name: "The Complete Candidate", tier: "gold",
    description: "Get the interviews, and clear the rounds.",
    parts: [{ series: "interviews", at: 10, label: "Interviews" }, { series: "rounds_cleared", at: 5, label: "Rounds cleared" }],
  },
  {
    key: "career_strategist", name: "Career Strategist", tier: "gold",
    description: "Hear back from 30% of your applications, with 100 or more sent. Once earned, it stays.",
    parts: [{ series: "applications", at: 100, label: "Applications" }, { rate: 30, over: 100, label: "Best response rate" }],
  },
  {
    key: "all_rounder", name: "All-Rounder", tier: "diamond",
    description: "Reach Gold or higher with a badge in every part of your search.",
    parts: GROUPS.map((g) => ({ gold: g.key, label: g.label })),
  },
];

/**
 * Where a badge's artwork lives. 256 px suits anything up to about 128 px on screen. The level's number is
 * in the address because it's in the picture: when a level changes, browsers load its new artwork at once.
 */
export const badgeArt = (key: string, tier: Tier, px: 256 | 512 = 256) => {
  const at = SERIES.find((s) => s.key === key)?.rungs.find((r) => r.tier === tier)?.at;
  return `/badges/${px}/${key}-${tier}.webp${at ? `?n=${at}` : ""}`;
};

/** "applications:250" → "applications". */
export const badgeKey = (id: string) => id.split(":")[0];

// ------------------------------------------------------------------ facts → badges

/** Dated facts gathered from the database (all dates are YYYY-MM-DD in the user's time zone). */
export type AchievementFacts = {
  today: string;
  /** One date per submitted application (date applied, else the day it was logged). */
  applied: string[];
  /** The same without repeats of one job (achievement-rules.ts). */
  sent: string[];
  /** One date per distinct company: the first application to it. */
  companies: string[];
  callbacks: string[];
  viewed: string[];
  assessments: string[];
  interviews: string[];
  offers: string[];
  roundsCleared: string[];
  prep: string[];
  outreach: string[];
  portals: string[];
  /** Distinct days with heatmap-counted activity. */
  activeDays: string[];
  /** One date per referral someone gave. */
  referrals: string[];
  /** Applications that count toward the response rate, and the day each got its first response. */
  responses: { applied: string; responded: string | null }[];
};

export const RESPONSE_RATE_MIN = 50;

export type BadgeView = {
  id: string;
  threshold: number;
  tier: Tier;
  title: string;
  /** Short label printed on the badge ("250", "30%"). */
  label: string;
  earned: boolean;
  earnedAt: string | null;
};

export type SeriesView = {
  key: string;
  group: GroupKey;
  name: string;
  description: string;
  icon: BadgeIcon;
  shape: BadgeShape;
  /** Null while the feature is locked (values are not computed for free plans). */
  value: number | null;
  /** Value as text ("182", "24%"; "24% (now 20%)" for a best that is above today's), or a hint like "Needs 50 applications". */
  display: string | null;
  /** True when `display` is a hint rather than a value (response rate before enough data). */
  percentHint?: boolean;
  /** Every level of the badge, lowest first. */
  badges: BadgeView[];
  /** The level the badge is at now (the highest one reached), or null before the first. */
  current: BadgeView | null;
  /** It got to that level in the last week. */
  fresh: boolean;
  /** Progress from the current level toward the next. */
  next: { threshold: number; title: string; progress: number; remaining: number } | null;
};

/** One goal of a combination, and how far along it is. */
export type ComboPartView = { label: string; goal: string; /** "81 of 100", "Bronze, needs Gold", or the value once it's done. */ status: string; done: boolean; progress: number };

export type ComboView = {
  key: string;
  name: string;
  description: string;
  tier: Tier;
  parts: ComboPartView[];
  earned: boolean;
  /** The day the last of its goals was reached. */
  earnedAt: string | null;
  fresh: boolean;
};

export type AchievementsView = {
  locked: boolean;
  series: SeriesView[];
  /** Badges for several goals together. Not part of `summary`, which counts the badges with levels. */
  combos: ComboView[];
  /** `earned` of `total` badges, how many are at each level now, and the latest to be earned or levelled up. */
  summary: { earned: number; total: number; byTier: Record<Tier, number>; latest: (BadgeView & { series: string; icon: BadgeIcon; shape: BadgeShape })[] };
};

/** A value over time: first date each running value was reached. Non-decreasing. */
type Checkpoints = [date: string, value: number][];

const counted = (dates: string[]): Checkpoints => [...dates].sort().map((d, i) => [d, i + 1]);

function addDays(iso: string, n: number) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const weekday = (iso: string) => new Date(iso + "T00:00:00Z").getUTCDay(); // 0 Sun … 6 Sat
const weekStart = (iso: string) => addDays(iso, -((weekday(iso) + 6) % 7));

/** Best count inside one bucket (day or week), tracked as the dates go by. */
function bestBucket(dates: string[], bucket: (d: string) => string): Checkpoints {
  const per = new Map<string, number>();
  const out: Checkpoints = [];
  let best = 0;
  for (const d of [...dates].sort()) {
    const k = bucket(d);
    const n = (per.get(k) ?? 0) + 1;
    per.set(k, n);
    if (n > best) out.push([d, (best = n)]);
  }
  return out;
}

/** Longest run of consecutive steps (days, weeks, weekdays), tracked as the dates go by. */
function longestRun(steps: string[], prevStep: (d: string) => string): Checkpoints {
  const out: Checkpoints = [];
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const d of [...new Set(steps)].sort()) {
    run = prev !== null && prevStep(d) === prev ? run + 1 : 1;
    prev = d;
    if (run > best) out.push([d, (best = run)]);
  }
  return out;
}

/**
 * The best response rate so far, tracked day by day once there are enough applications. The rate itself
 * falls whenever applications are still waiting for an answer, and that shouldn't take a badge away.
 */
function bestRate(apps: AchievementFacts["responses"], min = RESPONSE_RATE_MIN): Checkpoints {
  const per = new Map<string, { sent: number; back: number }>();
  const on = (d: string) => per.get(d) ?? per.set(d, { sent: 0, back: 0 }).get(d)!;
  for (const a of apps) {
    on(a.applied).sent++;
    // An answer can't come before the application, whatever the dates say.
    if (a.responded) on(a.responded > a.applied ? a.responded : a.applied).back++;
  }
  const out: Checkpoints = [];
  let sent = 0;
  let back = 0;
  let best = 0;
  for (const [d, n] of [...per].sort(([a], [b]) => a.localeCompare(b))) {
    sent += n.sent;
    back += n.back;
    if (sent < min) continue;
    const rate = Math.round((back / sent) * 100);
    if (rate > best) out.push([d, (best = rate)]);
  }
  return out;
}

const prevWeekday = (iso: string) => {
  let d = addDays(iso, -1);
  while (weekday(d) === 0 || weekday(d) === 6) d = addDays(d, -1);
  return d;
};

const fmt = (n: number) => n.toLocaleString("en-IN");

function titleOf(def: SeriesDef, rung: Rung) {
  if (def.percent) return `${rung.at}% response rate`;
  return `${fmt(rung.at)} ${rung.at === 1 ? def.unit[0] : def.unit[1]}`;
}

/** The number on the badge itself (it's part of the artwork). */
const shortLabel = (def: SeriesDef, at: number) => (def.percent ? `${at}%` : String(at));

function checkpointsFor(key: string, f: AchievementFacts): Checkpoints | null {
  switch (key) {
    case "applications": return counted(f.sent);
    case "companies": return counted(f.companies);
    case "best_day": return bestBucket(f.sent, (d) => d);
    case "best_week": return bestBucket(f.sent, weekStart);
    case "apply_streak": return longestRun(f.applied, (d) => addDays(d, -1));
    case "weekday_run": return longestRun(f.applied.filter((d) => weekday(d) !== 0 && weekday(d) !== 6), prevWeekday);
    case "week_streak": return longestRun(f.applied.map(weekStart), (w) => addDays(w, -7));
    case "active_days": return counted(f.activeDays);
    case "callbacks": return counted(f.callbacks);
    case "viewed": return counted(f.viewed);
    case "interviews": return counted(f.interviews);
    case "assessments": return counted(f.assessments);
    case "rounds_cleared": return counted(f.roundsCleared);
    case "prep": return counted(f.prep);
    case "offers": return counted(f.offers);
    case "outreach": return counted(f.outreach);
    case "portals": return counted(f.portals);
    case "response_rate": return bestRate(f.responses);
    default: return null;
  }
}

function emptyTiers(): Record<Tier, number> {
  return { bronze: 0, silver: 0, gold: 0, platinum: 0, diamond: 0 };
}

const FRESH_DAYS = 7;

const isFresh = (earnedAt: string | null, today: string) => !!earnedAt && earnedAt > addDays(today, -FRESH_DAYS);

/** Works out one goal: what to show, and the day it was reached. `series` are the finished level badges. */
function comboPart(part: ComboPart, facts: AchievementFacts, series: SeriesView[]): { view: ComboPartView; on: string | null } {
  if ("gold" in part) {
    const gold = TIERS.indexOf("gold");
    const group = series.filter((s) => s.group === part.gold);
    const level = Math.max(...group.map((s) => (s.current ? TIERS.indexOf(s.current.tier) : -1)));
    // The first day any badge of the group was Gold or higher.
    const on = group.flatMap((s) => s.badges.filter((b) => b.earnedAt && TIERS.indexOf(b.tier) >= gold).map((b) => b.earnedAt!)).sort()[0] ?? null;
    const now = level < 0 ? "None yet" : TIER_LABEL[TIERS[level]];
    return {
      view: { label: part.label, goal: "Gold", status: level >= gold ? now : `${now}, needs Gold`, done: level >= gold, progress: Math.min(1, (level + 1) / (gold + 1)) },
      on,
    };
  }
  const [cps, at] = "rate" in part
    ? [bestRate(facts.responses, part.over), part.rate]
    : "referrals" in part ? [counted(facts.referrals), part.referrals] : [checkpointsFor(part.series, facts) ?? [], part.at];
  const value = cps.at(-1)?.[1] ?? 0;
  const text = (n: number) => ("rate" in part ? `${n}%` : fmt(n));
  const waiting = "rate" in part && facts.responses.length < part.over;
  return {
    view: {
      label: part.label, goal: text(at), done: value >= at,
      status: waiting ? `Needs ${part.over} applications` : value >= at ? text(value) : `${text(value)} of ${text(at)}`, progress: Math.min(1, value / at),
    },
    on: cps.find(([, v]) => v >= at)?.[0] ?? null,
  };
}

function buildCombo(def: ComboDef, facts: AchievementFacts | null, series: SeriesView[]): ComboView {
  const { key, name, description, tier } = def;
  const parts = facts ? def.parts.map((p) => comboPart(p, facts, series)) : [];
  const earned = parts.length > 0 && parts.every((p) => p.view.done);
  const earnedAt = earned ? parts.map((p) => p.on ?? "").sort().at(-1) || null : null;
  return {
    key, name, description, tier, earned, earnedAt,
    // Locked: the goals without anyone's numbers.
    parts: facts ? parts.map((p) => p.view) : def.parts.map((p) => {
      const goal = "gold" in p ? "Gold" : "rate" in p ? `${p.rate}%` : fmt("referrals" in p ? p.referrals : p.at);
      return { label: p.label, goal, status: `Goal: ${goal}`, done: false, progress: 0 };
    }),
    fresh: !!facts && isFresh(earnedAt, facts.today),
  };
}

/** Builds every badge. With `facts` null (feature locked) nothing is computed: all badges show locked. */
export function buildAchievements(facts: AchievementFacts | null): AchievementsView {
  const byTier = emptyTiers();
  const latest: AchievementsView["summary"]["latest"] = [];
  const series = SERIES.map((def): SeriesView => {
    let value: number | null = null;
    let display: string | null = null;
    let percentHint = false;
    let earnedAt: (t: number) => string | null = () => null;
    let isEarned: (t: number) => boolean = () => false;

    if (facts) {
      const cps = checkpointsFor(def.key, facts) ?? [];
      value = cps.length ? cps[cps.length - 1][1] : 0;
      display = def.percent ? `${value}%` : fmt(value);
      isEarned = (t) => (value ?? 0) >= t;
      earnedAt = (t) => cps.find(([, v]) => v >= t)?.[0] ?? null;
      if (def.key === "response_rate") {
        const base = facts.responses.length;
        percentHint = base < RESPONSE_RATE_MIN;
        if (percentHint) display = `Needs ${RESPONSE_RATE_MIN} applications (${base} so far)`;
        else {
          const current = Math.round((facts.responses.filter((r) => r.responded).length / base) * 100);
          if (current < value) display += ` (now ${current}%)`;
        }
      }
    }

    const badges = def.rungs.map((rung): BadgeView => {
      const earned = isEarned(rung.at);
      return {
        id: `${def.key}:${rung.at}`,
        threshold: rung.at,
        tier: rung.tier,
        title: titleOf(def, rung),
        label: shortLabel(def, rung.at),
        earned,
        earnedAt: earned ? earnedAt(rung.at) : null,
      };
    });
    const current = badges.findLast((b) => b.earned) ?? null;
    if (current) byTier[current.tier]++;
    if (current?.earnedAt) latest.push({ ...current, series: def.name, icon: def.icon, shape: def.shape });

    const nextRung = facts ? def.rungs.find((rung) => !isEarned(rung.at)) : undefined;
    const prevAt = current && nextRung && current.threshold < nextRung.at ? current.threshold : 0;
    const v = value ?? 0;
    return {
      key: def.key,
      group: def.group,
      name: def.name,
      description: def.description,
      icon: def.icon,
      shape: def.shape,
      value,
      display,
      percentHint,
      badges,
      current,
      fresh: !!facts && isFresh(current?.earnedAt ?? null, facts.today),
      next: nextRung
        ? {
            threshold: nextRung.at,
            title: titleOf(def, nextRung),
            // Measured from the current level, so the bar starts empty after each one.
            progress: Math.max(0, Math.min(1, (v - prevAt) / Math.max(nextRung.at - prevAt, 1))),
            remaining: Math.max(nextRung.at - v, 0),
          }
        : null,
    };
  });

  latest.sort((a, b) => (b.earnedAt ?? "").localeCompare(a.earnedAt ?? "") || TIERS.indexOf(b.tier) - TIERS.indexOf(a.tier));
  const earned = series.filter((s) => s.current).length;
  return { locked: !facts, series, combos: COMBOS.map((c) => buildCombo(c, facts, series)), summary: { earned, total: series.length, byTier, latest: latest.slice(0, 6) } };
}

export type TopBadge = Pick<BadgeView, "id" | "tier" | "label" | "title" | "earnedAt"> & { series: string; icon: BadgeIcon; shape: BadgeShape };

/** The student's badges at their current level: highest first, then furthest along, then newest. */
export function topBadges(view: AchievementsView, n = 6): TopBadge[] {
  return view.series
    .flatMap((s) => (s.current ? [{ s, b: s.current, rank: TIERS.indexOf(s.current.tier) + (s.next?.progress ?? 1) * 0.99 }] : []))
    .sort((a, b) => b.rank - a.rank || (b.b.earnedAt ?? "").localeCompare(a.b.earnedAt ?? ""))
    .slice(0, n)
    .map(({ s, b }) => ({ id: b.id, tier: b.tier, label: b.label, title: b.title, earnedAt: b.earnedAt, series: s.name, icon: s.icon, shape: s.shape }));
}

/**
 * Everything needed to draw a badge from its id ("rounds_cleared:50"), or null if there's no such badge.
 * Older share links can hold levels that no longer exist; they show the highest current level that
 * number reaches, and nothing when it is below the first one.
 */
export function describeBadge(id: string): { tier: Tier; label: string; title: string; icon: BadgeIcon; shape: BadgeShape } | null {
  const def = SERIES.find((s) => s.key === badgeKey(id));
  const at = Number(id.split(":")[1]);
  const rung = def?.rungs.findLast((r) => r.at <= at);
  if (!def || !rung) return null;
  return { tier: rung.tier, label: shortLabel(def, rung.at), title: titleOf(def, rung), icon: def.icon, shape: def.shape };
}
