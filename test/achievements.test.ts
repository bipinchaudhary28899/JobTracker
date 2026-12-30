// Run with: npm test
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { type AchievementFacts, badgeArt, buildAchievements, describeBadge, SERIES } from "../src/lib/achievements";

const none: AchievementFacts = {
  today: "2026-12-30", applied: [], companies: [], callbacks: [], viewed: [], assessments: [], interviews: [], offers: [],
  roundsCleared: [], prep: [], outreach: [], portals: [], activeDays: [], responded: 0, responseBase: 0,
};
const days = (n: number) => Array.from({ length: n }, (_, i) => new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10));
const badge = (facts: Partial<AchievementFacts>, key: string) =>
  buildAchievements({ ...none, ...facts }).series.find((s) => s.key === key)!;

test("every level is harder than the one before, and has its artwork", () => {
  for (const s of SERIES) {
    s.rungs.forEach((r, i) => {
      if (i) assert.ok(r.at > s.rungs[i - 1].at, `${s.key}: ${r.at} comes after ${s.rungs[i - 1].at}`);
      for (const file of [`public/badges/256/${s.key}-${r.tier}.webp`, `public/badges/512/${s.key}-${r.tier}.webp`, `assets/badges/${s.key}-${r.tier}.png`])
        assert.ok(existsSync(file), `${file} is missing: npm run badges -- ${s.key}`);
    });
  }
});

test("a picture's address changes with its level's number", () => {
  const top = SERIES.find((s) => s.key === "applications")!.rungs.at(-1)!;
  assert.equal(badgeArt("applications", "diamond", 512), `/badges/512/applications-diamond.webp?n=${top.at}`);
});

test("a level is reached on the day its number is, not one short of it", () => {
  const { rungs } = SERIES.find((s) => s.key === "applications")!;
  const { at } = rungs.at(-1)!;
  const short = badge({ applied: days(at - 1) }, "applications");
  assert.equal(short.current?.tier, "platinum");
  assert.equal(short.next?.remaining, 1);
  const there = badge({ applied: days(at) }, "applications");
  assert.equal(there.current?.tier, "diamond");
  assert.equal(there.current?.earnedAt, days(at).at(-1));
  assert.equal(there.next, null);
});

test("a shared badge whose level got harder shows the highest level its number still reaches", () => {
  assert.equal(describeBadge("applications:1000")?.title, "500 applications");
  assert.equal(describeBadge("portals:100")?.tier, "platinum");
  assert.equal(describeBadge("applications:3"), null);
});
