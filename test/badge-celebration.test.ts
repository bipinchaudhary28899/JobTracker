// Run with: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { type AchievementFacts, buildAchievements, COMBOS, SERIES, TIERS } from "../src/lib/achievements";
import { celebratedNow, dueBadges, readLevels } from "../src/lib/badge-celebration";

const none: AchievementFacts = {
  today: "2026-12-30", applied: [], sent: [], companies: [], callbacks: [], viewed: [], assessments: [], interviews: [], offers: [],
  roundsCleared: [], prep: [], outreach: [], portals: [], activeDays: [], referrals: [], responses: [],
};
const days = (n: number) => Array.from({ length: n }, (_, i) => new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10));
const at = (key: string, i: number) => SERIES.find((s) => s.key === key)!.rungs[i].at;
const view = (facts: Partial<AchievementFacts>) => buildAchievements({ ...none, ...facts });
const portals = (n: number) => view({ portals: days(n) });

test("a first badge is new, and the next level goes up from the one shown before", () => {
  const first = dueBadges(portals(at("portals", 0)), {});
  assert.deepEqual(first.show.map((b) => [b.key, b.from, b.to.tier]), [["portals", null, "bronze"]]);
  assert.deepEqual(first.levels, { portals: at("portals", 0) });
  const [up] = dueBadges(portals(at("portals", 1)), first.levels).show;
  assert.deepEqual(up.from, { tier: "bronze", at: at("portals", 0) });
  assert.deepEqual(up.to, { tier: "silver", at: at("portals", 1) });
  assert.match(up.detail, /^75 portals\. Next: Gold at 150 portals\.$/);
});

test("nothing plays twice, even if the number drops and comes back", () => {
  const silver = celebratedNow(portals(at("portals", 1)));
  assert.equal(dueBadges(portals(at("portals", 1)), silver).show.length, 0);
  assert.equal(dueBadges(portals(at("portals", 0)), silver).show.length, 0);
  assert.equal(dueBadges(portals(at("portals", 2) - 1), silver).show.length, 0);
});

test("a level that got harder is celebrated when its new number is reached", () => {
  const [b] = dueBadges(portals(at("portals", 1)), { portals: at("portals", 1) - 1 }).show;
  assert.deepEqual([b.from?.tier, b.to.tier], ["bronze", "silver"]);
});

// The numbers went up in January 2027 (applications were 50 / 150 / 350 / 750 / 2000). Everyone is re-ranked by the
// new ones. Nobody has anything saved at that point, so the first visit saves where they are now and plays nothing.
for (const [who, before, now, climbsTo, plays] of [
  ["drops a level, then climbs back", 879, "gold", 1500, ["gold", "platinum"]],
  ["loses the badge, then earns it again", 60, null, 100, [null, "bronze"]],
  ["keeps their level, then goes up", 320, "silver", 700, ["silver", "gold"]],
] as const) {
  test(`re-ranked by the new numbers: someone who ${who}`, () => {
    const applications = (n: number) => view({ sent: days(n) });
    const only = (n: number, seen: Record<string, number>) => dueBadges(applications(n), seen).show.filter((b) => b.key === "applications");
    const first = applications(before);
    assert.equal(first.series.find((s) => s.key === "applications")!.current?.tier ?? null, now);
    const saved = celebratedNow(first);
    assert.equal(dueBadges(first, saved).show.length, 0, "nothing plays for the drop or for old badges");
    assert.equal(only(climbsTo - 1, saved).length, 0, "nor one short of the new number");
    const [b] = only(climbsTo, saved);
    assert.deepEqual([b.from?.tier ?? null, b.to.tier, b.to.at], [...plays, climbsTo]);
  });
}

test("the top level says there is nothing higher", () => {
  assert.match(dueBadges(portals(at("portals", 4)), { portals: at("portals", 3) }).show[0].detail, /highest level/);
});

test("a combination plays once, and says what was reached", () => {
  const v = view({ sent: days(100), activeDays: days(60) });
  const c = dueBadges(v, {}).show.find((b) => b.key === "job_search_warrior")!;
  assert.deepEqual([c.word, c.from, c.tiers.length, c.detail], ["Earned", null, 0, "100 applications and 30 active days."]);
  assert.equal(dueBadges(v, celebratedNow(v)).show.length, 0);
});

test("many at once: the best few play, and every one is saved as shown", () => {
  const due = dueBadges(view({ sent: days(700), companies: days(200), callbacks: days(10), offers: days(1), portals: days(25), prep: days(25) }), {});
  assert.equal(due.show.length, 4);
  assert.equal(due.show.length + due.more, Object.keys(due.levels).length);
  const ranks = due.show.map((b) => TIERS.indexOf(b.to.tier));
  assert.deepEqual(ranks, [...ranks].sort((a, b) => b - a), "the highest come first");
  assert.equal(due.show[0].to.tier, "gold");
});

test("nothing is due while achievements are locked", () => {
  assert.deepEqual(dueBadges(buildAchievements(null), {}), { show: [], more: 0, levels: {} });
});

test("only real badge levels can be saved", () => {
  assert.deepEqual(readLevels({ portals: 25, [COMBOS[0].key]: 1 }), { portals: 25, [COMBOS[0].key]: 1 });
  for (const bad of [null, [], "x", { nope: 1 }, { portals: "25" }, { portals: -1 }, { portals: 1e9 }]) assert.equal(readLevels(bad), null);
});
