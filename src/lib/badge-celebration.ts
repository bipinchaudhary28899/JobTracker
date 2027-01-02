// Which badges have a celebration coming: earned or levelled up since the last one was shown. Pure and
// client-safe; badge-celebration-server.ts reads and saves what was shown (users.badges_celebrated).
import { type AchievementsView, type BadgeShape, COMBOS, SERIES, type Tier, TIER_LABEL, TIERS } from "@/lib/achievements";

/** The number of the highest level already celebrated, per badge. Combinations have one level: 1. */
export type Celebrated = Record<string, number>;

/** `at` is the level's number, which is part of its picture's address. Combinations have none. */
type Level = { tier: Tier; at: number | null };

export type BadgeCelebration = {
  key: string;
  name: string;
  shape: BadgeShape | "crest";
  /** The level it was at, or null for a badge that wasn't earned before. */
  from: Level | null;
  to: Level;
  /** What the level is called: "Gold", or "Earned" for a combination. */
  word: string;
  /** What was reached, and what comes next. */
  detail: string;
  /** The badge's levels, lowest first, for the level bar. Empty for a combination. */
  tiers: Tier[];
};

export type DueBadges = {
  /** What to play, best first. */
  show: BadgeCelebration[];
  /** How many more there are after those (an import can earn many at once). */
  more: number;
  /** Every due level, to save as celebrated once it starts. */
  levels: Celebrated;
};

export const NOTHING_DUE: DueBadges = { show: [], more: 0, levels: {} };
const MOST = 4;

/** Where every badge is now. */
export function celebratedNow(view: AchievementsView): Celebrated {
  return Object.fromEntries([
    ...view.series.flatMap((s) => (s.current ? [[s.key, s.current.threshold] as const] : [])),
    ...view.combos.filter((c) => c.earned).map((c) => [c.key, 1] as const),
  ]);
}

/**
 * Compares by the level's number, not its name: a badge that drops and comes back isn't celebrated again,
 * and when a level gets harder, reaching its new number is.
 */
export function dueBadges(view: AchievementsView, seen: Celebrated): DueBadges {
  if (view.locked) return NOTHING_DUE;
  const levels = Object.fromEntries(Object.entries(celebratedNow(view)).filter(([key, at]) => at > (seen[key] ?? 0)));
  const all: BadgeCelebration[] = [
    ...view.series.filter((s) => s.key in levels).map((s) => {
      const now = s.current!;
      const from = s.badges.findLast((b) => b.threshold <= (seen[s.key] ?? 0));
      const next = s.next && s.badges.find((b) => b.threshold === s.next!.threshold);
      return {
        key: s.key, name: s.name, shape: s.shape, word: TIER_LABEL[now.tier], tiers: s.badges.map((b) => b.tier),
        from: from ? { tier: from.tier, at: from.threshold } : null,
        to: { tier: now.tier, at: now.threshold },
        detail: `${now.title}. ${next ? `Next: ${TIER_LABEL[next.tier]} at ${next.title}.` : "That's the highest level."}`,
      };
    }),
    ...view.combos.filter((c) => c.key in levels).map((c) => ({
      key: c.key, name: c.name, shape: "crest" as const, word: "Earned", tiers: [], from: null, to: { tier: c.tier, at: null },
      detail: c.parts.length > 2 ? `Gold in all ${c.parts.length} categories.` : `${c.parts.map((p) => `${p.goal} ${p.label.toLowerCase()}`).join(" and ")}.`,
    })),
  ];
  all.sort((a, b) => TIERS.indexOf(b.to.tier) - TIERS.indexOf(a.to.tier));
  return { show: all.slice(0, MOST), more: Math.max(all.length - MOST, 0), levels };
}

const KEYS = new Set([...SERIES, ...COMBOS].map((b) => b.key));

/** The levels an app says it has shown, or null when they aren't badge levels. */
export function readLevels(input: unknown): Celebrated | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const entries = Object.entries(input);
  return entries.every(([k, n]) => KEYS.has(k) && Number.isInteger(n) && n > 0 && n < 1e6) ? Object.fromEntries(entries) : null;
}
