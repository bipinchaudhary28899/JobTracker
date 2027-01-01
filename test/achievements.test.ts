// Run with: npm test
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { distinctApplications, distinctCompanies, distinctOutreach, prepSessions } from "../src/lib/achievement-rules";
import { type AchievementFacts, badgeArt, buildAchievements, describeBadge, SERIES } from "../src/lib/achievements";

const none: AchievementFacts = {
  today: "2026-12-30", applied: [], sent: [], companies: [], callbacks: [], viewed: [], assessments: [], interviews: [], offers: [],
  roundsCleared: [], prep: [], outreach: [], portals: [], activeDays: [], responses: [],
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
  const short = badge({ sent: days(at - 1) }, "applications");
  assert.equal(short.current?.tier, "platinum");
  assert.equal(short.next?.remaining, 1);
  const there = badge({ sent: days(at) }, "applications");
  assert.equal(there.current?.tier, "diamond");
  assert.equal(there.current?.earnedAt, days(at).at(-1));
  assert.equal(there.next, null);
});

test("a shared badge whose level got harder shows the highest level its number still reaches", () => {
  assert.equal(describeBadge("applications:1000")?.title, "750 applications");
  assert.equal(describeBadge("portals:100")?.tier, "gold");
  assert.equal(describeBadge("applications:3"), null);
});

const answered = (sent: number, back: number, from = 0) =>
  days(from + sent).slice(from).map((applied, i) => ({ applied, responded: i < back ? applied : null }));

test("a response rate badge stays when the rate falls, and shows where the rate is now", () => {
  const high = badge({ responses: answered(50, 20) }, "response_rate");
  assert.equal(high.current?.tier, "platinum");
  assert.equal(high.display, "40%");
  const later = badge({ responses: [...answered(50, 20), ...answered(50, 0, 50)] }, "response_rate");
  assert.equal(later.current?.tier, "platinum");
  assert.equal(later.current?.earnedAt, days(50).at(-1));
  assert.equal(later.display, "40% (now 20%)");
});

test("a response rate needs 50 applications, however good it looks before that", () => {
  const few = badge({ responses: answered(49, 49) }, "response_rate");
  assert.equal(few.current, null);
  assert.equal(few.percentHint, true);
  assert.equal(few.display, "Needs 50 applications (49 so far)");
});

test("the same job logged twice counts once, and two openings with one title count twice", () => {
  const job = { company: "Acme Pvt Ltd", title: "Backend Engineer", location: "Pune", url: "https://acme.com/1", applied: "2026-03-02" };
  assert.equal(distinctApplications([job, { ...job, company: "ACME", applied: "2026-03-09" }]).length, 1);
  assert.equal(distinctApplications([job, { ...job, url: "https://acme.com/2" }]).length, 2);
  assert.equal(distinctApplications([job, { ...job, applied: "2026-06-02" }]).length, 2, "applying again months later is a new application");
  assert.equal(distinctApplications([{ ...job, url: null }, job]).length, 1);
  assert.equal(distinctApplications([{ ...job, url: null }, { ...job, url: null, applied: "2026-06-02" }]).length, 2);
  assert.deepEqual(distinctCompanies([job, { ...job, company: "Acme India", applied: "2026-01-05" }]), ["2026-01-05"]);
});

test("short prep sessions and repeated outreach don't count", () => {
  assert.deepEqual(prepSessions([
    { day: "2026-03-02", minutes: 14 }, { day: "2026-03-02", minutes: 15 }, { day: "2026-03-02", minutes: 60 },
    { day: "2026-03-03", minutes: null }, { day: "2026-03-03", minutes: null },
  ]), ["2026-03-02", "2026-03-02", "2026-03-03"]);
  const note = { day: "2026-03-02", type: "followed_up", title: "Followed up with Acme", applicationId: null };
  assert.equal(distinctOutreach([note, { ...note, title: " followed up  with ACME" }, { ...note, title: "Followed up with Beta" }, { ...note, day: "2026-03-03" }]).length, 3);
});
