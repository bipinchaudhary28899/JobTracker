// Run with: npm test
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { distinctApplications, distinctCompanies, distinctOutreach, prepSessions } from "../src/lib/achievement-rules";
import { type AchievementFacts, badgeArt, buildAchievements, COMBOS, describeBadge, GROUPS, SERIES } from "../src/lib/achievements";

const none: AchievementFacts = {
  today: "2026-12-30", applied: [], sent: [], companies: [], callbacks: [], viewed: [], assessments: [], interviews: [], offers: [],
  roundsCleared: [], prep: [], outreach: [], portals: [], activeDays: [], referrals: [], responses: [],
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

const combo = (facts: Partial<AchievementFacts>, key: string) => buildAchievements({ ...none, ...facts }).combos.find((c) => c.key === key)!;

test("every combination has its artwork, and its goals count something that exists", () => {
  for (const c of COMBOS) {
    for (const file of [`public/badges/256/${c.key}-${c.tier}.webp`, `public/badges/512/${c.key}-${c.tier}.webp`])
      assert.ok(existsSync(file), `${file} is missing: npm run badges -- ${c.key}`);
    for (const p of c.parts) if ("series" in p) assert.ok(SERIES.some((s) => s.key === p.series), p.series);
  }
});

test("a combination needs every goal, and is earned the day the last one is reached", () => {
  const one = combo({ sent: days(100), activeDays: days(29) }, "job_search_warrior");
  assert.equal(one.earned, false);
  assert.equal(one.earnedAt, null);
  assert.deepEqual(one.parts.map((p) => p.done), [true, false]);
  const both = combo({ sent: days(100), activeDays: days(30) }, "job_search_warrior");
  assert.equal(both.earned, true);
  assert.equal(both.earnedAt, days(100).at(-1));
});

test("Career Strategist needs the response rate with 100 applications sent, not an early lucky one", () => {
  const early = { sent: days(120), responses: [...answered(50, 25), ...answered(70, 0, 50)] };
  assert.equal(badge(early, "response_rate").display, "50% (now 21%)");
  const c = combo(early, "career_strategist");
  assert.equal(c.parts[1].status, "25% of 30%");
  assert.equal(c.earned, false);
  assert.equal(combo({ sent: days(100), responses: answered(100, 30) }, "career_strategist").earned, true);
});

test("All-Rounder needs Gold in every category", () => {
  const all = {
    sent: days(350), activeDays: days(180), callbacks: days(35), interviews: days(15), offers: days(1), outreach: days(250),
  };
  const c = combo(all, "all_rounder");
  assert.equal(c.parts.length, GROUPS.length);
  assert.equal(c.earned, true);
  assert.equal(c.earnedAt, days(350).at(-1));
  const short = combo({ ...all, offers: [] }, "all_rounder");
  assert.equal(short.earned, false);
  assert.deepEqual(short.parts.filter((p) => !p.done).map((p) => [p.label, p.status]), [["Offers", "None yet, needs Gold"]]);
});

test("locked combinations show their goals and nobody's numbers", () => {
  for (const c of buildAchievements(null).combos) {
    assert.equal(c.earned, false);
    assert.ok(c.parts.every((p) => p.status === `Goal: ${p.goal}` && !p.done));
  }
});
