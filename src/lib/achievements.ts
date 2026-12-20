// Achievement badges: the catalog and the pure maths that turns tracker data into badges.
// Client-safe (no server imports). The queries that gather the facts are in achievements-server.ts.
//
// Every badge here is backed by data the app already records:
//   applications (date_applied, company, status), status_events (stages an application ever reached),
//   interview_rounds (type, outcome), activities (the heatmap log) and portals (visits).
// Badges are earned once a value reaches a rung's threshold. Count badges also know the day they were
// earned (the day the Nth item happened); record badges (best day, streaks) know it from the scan.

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

type Rung = { at: number; tier: Tier; name?: string };
const r = (at: number, tier: Tier, name?: string): Rung => ({ at, tier, name });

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
  rungs: Rung[];
};

export const SERIES: SeriesDef[] = [
  // ---- Applications
  {
    key: "applications", group: "applications", name: "Applications sent", icon: "applied", shape: "hex",
    description: "Applications that went out (any status from Applied onwards).",
    unit: ["application", "applications"],
    rungs: [
      r(1, "bronze", "First step"), r(10, "bronze", "Warming up"), r(50, "silver", "Momentum"),
      r(100, "silver", "Centurion"), r(250, "gold", "Relentless"), r(500, "gold", "Unstoppable"),
      r(1000, "platinum", "Thousand Club"), r(2500, "platinum", "Legend"), r(5000, "diamond", "Mythic"),
      r(10000, "diamond", "Immortal"),
    ],
  },
  {
    key: "companies", group: "applications", name: "Companies applied to", icon: "company", shape: "hex",
    description: "Different companies you have sent an application to.",
    unit: ["company", "companies"],
    rungs: [r(10, "bronze"), r(25, "bronze"), r(50, "silver"), r(100, "gold"), r(250, "platinum"), r(500, "diamond", "Everywhere")],
  },
  {
    key: "best_day", group: "applications", name: "Applications in one day", icon: "bolt", shape: "hex",
    description: "Your best single day of applying.",
    unit: ["in a day", "in a day"],
    rungs: [r(5, "bronze", "Busy day"), r(10, "silver", "Power day"), r(20, "gold", "Blitz"), r(30, "platinum", "Marathon"), r(50, "diamond", "Overdrive")],
  },
  {
    key: "best_week", group: "applications", name: "Applications in one week", icon: "week", shape: "hex",
    description: "Your best week (Monday to Sunday) of applying.",
    unit: ["in a week", "in a week"],
    rungs: [r(10, "bronze"), r(25, "silver"), r(50, "gold", "Big week"), r(100, "platinum", "Hundred week"), r(200, "diamond", "Storm")],
  },

  // ---- Consistency
  {
    key: "apply_streak", group: "consistency", name: "Daily apply streak", icon: "streak", shape: "round",
    description: "Most days in a row with at least one application.",
    unit: ["day in a row", "days in a row"],
    rungs: [r(3, "bronze", "Spark"), r(7, "silver", "Full week"), r(14, "gold", "Fortnight"), r(30, "platinum", "Month of fire"), r(60, "diamond", "Ironclad"), r(100, "diamond", "Eternal flame")],
  },
  {
    key: "weekday_run", group: "consistency", name: "Every weekday", icon: "weekday", shape: "round",
    description: "Most weekdays in a row with an application (weekends don't break it).",
    unit: ["weekday in a row", "weekdays in a row"],
    rungs: [r(5, "bronze", "Work week"), r(10, "silver", "Two weeks straight"), r(20, "gold", "Month of weekdays"), r(40, "platinum", "Two months straight"), r(65, "diamond", "Quarter straight")],
  },
  {
    key: "week_streak", group: "consistency", name: "Weekly apply streak", icon: "calendar", shape: "round",
    description: "Most weeks in a row with at least one application.",
    unit: ["week in a row", "weeks in a row"],
    rungs: [r(4, "bronze"), r(8, "silver"), r(12, "gold", "Quarter"), r(26, "platinum", "Half year"), r(52, "diamond", "Full year")],
  },
  {
    key: "active_days", group: "consistency", name: "Active days", icon: "activity", shape: "round",
    description: "Days with logged activity that counts toward your heatmap.",
    unit: ["active day", "active days"],
    rungs: [r(7, "bronze"), r(30, "silver"), r(100, "gold"), r(200, "platinum"), r(365, "diamond", "A year of effort")],
  },

  // ---- Responses
  {
    key: "callbacks", group: "responses", name: "Shortlists", icon: "callback", shape: "shield",
    description: "Applications that got a recruiter call, assessment or interview.",
    unit: ["shortlist", "shortlists"],
    rungs: [r(1, "bronze", "First shortlist"), r(5, "silver"), r(10, "silver"), r(25, "gold"), r(50, "platinum"), r(100, "diamond")],
  },
  {
    key: "viewed", group: "responses", name: "Resume views", icon: "viewed", shape: "shield",
    description: "Applications marked Resume Viewed at some point.",
    unit: ["resume view", "resume views"],
    rungs: [r(1, "bronze", "Noticed"), r(10, "silver"), r(25, "gold"), r(50, "platinum"), r(100, "diamond")],
  },
  {
    key: "response_rate", group: "responses", name: "Response rate", icon: "rate", shape: "shield", percent: true,
    description: "Share of applications that got any response (rejections count). Needs 25+ applications.",
    unit: ["% response rate", "% response rate"],
    rungs: [r(10, "bronze"), r(20, "silver"), r(30, "gold"), r(40, "platinum"), r(50, "diamond", "In demand")],
  },

  // ---- Interviews
  {
    key: "interviews", group: "interviews", name: "Interview calls", icon: "interview", shape: "shield",
    description: "Applications that reached an interview.",
    unit: ["interview", "interviews"],
    rungs: [r(1, "bronze", "First interview call"), r(5, "silver"), r(10, "gold"), r(25, "platinum"), r(50, "diamond"), r(100, "diamond", "Interview pro")],
  },
  {
    key: "assessments", group: "interviews", name: "Assessments", icon: "assessment", shape: "shield",
    description: "Applications that sent you an online assessment or take-home.",
    unit: ["assessment", "assessments"],
    rungs: [r(1, "bronze", "First assessment"), r(5, "silver"), r(10, "gold"), r(25, "platinum"), r(50, "diamond")],
  },
  {
    key: "rounds_cleared", group: "interviews", name: "Rounds cleared", icon: "cleared", shape: "shield",
    description: "Interview rounds marked Passed.",
    unit: ["round cleared", "rounds cleared"],
    rungs: [r(1, "bronze", "First round cleared"), r(5, "silver"), r(10, "gold"), r(25, "platinum"), r(50, "diamond"), r(100, "diamond")],
  },
  {
    key: "prep", group: "interviews", name: "Prep sessions", icon: "prep", shape: "round",
    description: "Interview preparation sessions in your activity log.",
    unit: ["prep session", "prep sessions"],
    rungs: [r(5, "bronze"), r(25, "silver"), r(50, "gold"), r(100, "platinum"), r(250, "diamond", "Always ready")],
  },

  // ---- Offers
  {
    key: "offers", group: "offers", name: "Offers received", icon: "offer", shape: "shield",
    description: "Applications that reached Offer Received.",
    unit: ["offer", "offers"],
    rungs: [r(1, "gold", "First offer"), r(2, "platinum", "Options"), r(3, "platinum", "Hat-trick"), r(5, "diamond", "Sought after"), r(10, "diamond", "Kingmaker")],
  },

  // ---- Networking
  {
    key: "outreach", group: "networking", name: "Follow-ups and outreach", icon: "outreach", shape: "round",
    description: "Follow-ups and recruiter outreach in your activity log.",
    unit: ["follow-up", "follow-ups"],
    rungs: [r(10, "bronze"), r(50, "silver"), r(100, "gold"), r(250, "platinum"), r(500, "diamond")],
  },
  {
    key: "portals", group: "networking", name: "Portals explored", icon: "portal", shape: "round",
    description: "Career portals and company boards you have explored.",
    unit: ["portal", "portals"],
    rungs: [r(5, "bronze"), r(10, "silver"), r(25, "gold"), r(50, "platinum"), r(100, "diamond")],
  },
];

// ------------------------------------------------------------------ facts → badges

/** Dated facts gathered from the database (all dates are YYYY-MM-DD in the user's time zone). */
export type AchievementFacts = {
  today: string;
  /** One date per submitted application (date applied, else the day it was logged). */
  applied: string[];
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
  responded: number;
  responseBase: number;
};

export const RESPONSE_RATE_MIN = 25;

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
  /** Value as text ("182", "24%"), or a hint like "Needs 25 applications". */
  display: string | null;
  /** True when `display` is a hint rather than a value (response rate before enough data). */
  percentHint?: boolean;
  badges: BadgeView[];
  /** Progress toward the first unearned rung. */
  next: { threshold: number; title: string; progress: number; remaining: number } | null;
};

export type AchievementsView = {
  locked: boolean;
  series: SeriesView[];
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

function shortLabel(def: SeriesDef, at: number) {
  if (def.percent) return `${at}%`;
  if (at >= 10000) return `${at / 1000}K`;
  if (at >= 1000) return `${(at / 1000).toLocaleString("en-IN", { maximumFractionDigits: 1 })}K`;
  return String(at);
}

function checkpointsFor(key: string, f: AchievementFacts): Checkpoints | null {
  switch (key) {
    case "applications": return counted(f.applied);
    case "companies": return counted(f.companies);
    case "best_day": return bestBucket(f.applied, (d) => d);
    case "best_week": return bestBucket(f.applied, weekStart);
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
    default: return null; // response_rate is a current value, not a history
  }
}

function emptyTiers(): Record<Tier, number> {
  return { bronze: 0, silver: 0, gold: 0, platinum: 0, diamond: 0 };
}

/** Builds every series. With `facts` null (feature locked) nothing is computed: all badges show locked. */
export function buildAchievements(facts: AchievementFacts | null): AchievementsView {
  const byTier = emptyTiers();
  const latest: AchievementsView["summary"]["latest"] = [];
  let earnedCount = 0;
  let total = 0;

  const series = SERIES.map((def): SeriesView => {
    let value: number | null = null;
    let display: string | null = null;
    let percentHint = false;
    let earnedAt: (t: number) => string | null = () => null;
    let isEarned: (t: number) => boolean = () => false;

    if (facts) {
      if (def.key === "response_rate") {
        const enough = facts.responseBase >= RESPONSE_RATE_MIN;
        value = enough ? Math.round((facts.responded / Math.max(facts.responseBase, 1)) * 100) : 0;
        display = enough ? `${value}%` : `Needs ${RESPONSE_RATE_MIN} applications (${facts.responseBase} so far)`;
        percentHint = !enough;
        isEarned = (t) => enough && (value ?? 0) >= t;
      } else {
        const cps = checkpointsFor(def.key, facts) ?? [];
        value = cps.length ? cps[cps.length - 1][1] : 0;
        display = fmt(value);
        isEarned = (t) => (value ?? 0) >= t;
        earnedAt = (t) => cps.find(([, v]) => v >= t)?.[0] ?? null;
      }
    }

    const badges = def.rungs.map((rung): BadgeView => {
      const earned = isEarned(rung.at);
      total++;
      if (earned) {
        earnedCount++;
        byTier[rung.tier]++;
      }
      return {
        id: `${def.key}:${rung.at}`,
        threshold: rung.at,
        tier: rung.tier,
        title: rung.name ?? titleOf(def, rung),
        label: shortLabel(def, rung.at),
        earned,
        earnedAt: earned ? earnedAt(rung.at) : null,
      };
    });
    for (const b of badges) if (b.earned && b.earnedAt) latest.push({ ...b, series: def.name, icon: def.icon, shape: def.shape });

    const nextRung = facts ? def.rungs.find((rung) => !isEarned(rung.at)) : undefined;
    const prevAt = nextRung ? [...def.rungs].reverse().find((rung) => rung.at < nextRung.at && isEarned(rung.at))?.at ?? 0 : 0;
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
      next: nextRung
        ? {
            threshold: nextRung.at,
            title: nextRung.name ?? titleOf(def, nextRung),
            // Progress from the last earned rung, so the bar moves meaningfully on long ladders.
            progress: Math.max(0, Math.min(1, (v - prevAt) / Math.max(nextRung.at - prevAt, 1))),
            remaining: Math.max(nextRung.at - v, 0),
          }
        : null,
    };
  });

  latest.sort((a, b) => (b.earnedAt ?? "").localeCompare(a.earnedAt ?? "") || TIERS.indexOf(b.tier) - TIERS.indexOf(a.tier));
  return { locked: !facts, series, summary: { earned: earnedCount, total, byTier, latest: latest.slice(0, 6) } };
}

export type TopBadge = Pick<BadgeView, "id" | "tier" | "label" | "title" | "earnedAt"> & { series: string; icon: BadgeIcon; shape: BadgeShape };

/** The best earned badge of each series, highest tier (then biggest, then newest) first. */
export function topBadges(view: AchievementsView, n = 6): TopBadge[] {
  const best: { badge: TopBadge; rank: number }[] = [];
  for (const s of view.series) {
    const earned = s.badges.filter((b) => b.earned);
    const b = earned[earned.length - 1];
    if (!b) continue;
    best.push({
      badge: { id: b.id, tier: b.tier, label: b.label, title: b.title, earnedAt: b.earnedAt, series: s.name, icon: s.icon, shape: s.shape },
      // Tier first; within a tier, how far up its ladder the badge sits.
      rank: TIERS.indexOf(b.tier) * 100 + Math.round((earned.length / s.badges.length) * 99),
    });
  }
  return best
    .sort((a, b) => b.rank - a.rank || (b.badge.earnedAt ?? "").localeCompare(a.badge.earnedAt ?? ""))
    .slice(0, n)
    .map((x) => x.badge);
}

/** Everything needed to draw a badge from its id ("rounds_cleared:50"), or null if unknown. */
export function describeBadge(id: string): { tier: Tier; label: string; title: string; icon: BadgeIcon; shape: BadgeShape } | null {
  const [key, at] = id.split(":");
  const def = SERIES.find((s) => s.key === key);
  const rung = def?.rungs.find((r) => r.at === Number(at));
  if (!def || !rung) return null;
  return { tier: rung.tier, label: shortLabel(def, rung.at), title: rung.name ?? titleOf(def, rung), icon: def.icon, shape: def.shape };
}
