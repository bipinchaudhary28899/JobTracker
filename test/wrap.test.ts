// Run with: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { config } from "../src/proxy";
import { wrapYear as phoneWrapYear } from "../mobile/src/wrap";
import { buildWrap, compareFor, doorsFor, LENGTH, quotesFor, rankStandings, standing, stillAt, TIMELINE, wrapYear, type WrapMetric, type WrapRow } from "../src/lib/wrap";

const row = (metric: WrapMetric, value: number, above: number | null = null, at_or_above: number | null = null, people: number | null = null): WrapRow => ({ metric, value, above, at_or_above, people });
const base = { year: 2026, today: "2026-12-28", name: "Asha Rao", applied: ["2026-03-02", "2026-03-02", "2026-07-09", "2025-03-02"], activeDays: ["2026-01-01", "2026-12-28", "2025-05-05"], shortlists: [], roundsCleared: [], offers: [] };
const rows = [row("applications", 3), row("companies", 3), row("best_day", 2), row("interviews", 0), row("active_days", 2), row("streak", 1)];

test("it is up only in the last week of December, for that year", () => {
  assert.equal(wrapYear("2026-12-24"), null);
  assert.equal(wrapYear("2026-12-25"), 2026);
  assert.equal(wrapYear("2026-12-31"), 2026);
  assert.equal(wrapYear("2027-01-01"), null);
  assert.equal(wrapYear("2027-12-28"), 2027);
  assert.equal(wrapYear("2026-11-28"), null);
});

test("the phone app shows it on the same days", () => {
  for (let t = Date.parse("2026-01-01"); t < Date.parse("2028-01-02"); t += 86_400_000) {
    const day = new Date(t).toISOString().slice(0, 10);
    assert.equal(phoneWrapYear(day), wrapYear(day), day);
  }
});

test("with less motion, each scene is one still picture", () => {
  for (const s of TIMELINE) {
    const seen = new Set([0, 0.4, 0.9].map((p) => stillAt(s.start + p * s.length)));
    assert.equal(seen.size, 1);
    const [at] = seen;
    assert.ok(at > s.start + s.length * 0.9 && at < s.start + s.length);
  }
});

test("the scenes fill exactly 30 seconds", () => {
  assert.equal(LENGTH, 30);
  const last = TIMELINE[TIMELINE.length - 1];
  assert.equal(last.start + last.length, 30);
});

test("only this year's facts are counted", () => {
  const d = buildWrap({ ...base, rows })!;
  assert.equal(d.months.reduce((a, b) => a + b), 3);
  assert.equal(d.months[2], 2);
  assert.equal(d.bestDayOn, "2 Mar");
  assert.deepEqual(d.activeOn, [0, 361]);
  assert.equal(d.daysInYear, 365);
  assert.equal(d.firstName, "Asha");
});

test("a year without applications has no wrap", () => {
  assert.equal(buildWrap({ ...base, applied: ["2025-03-02"], rows: [] }), null);
});

test("places: one of 57 at the top is the top 2%", () => {
  const s = standing(row("applications", 400, 0, 1, 57))!;
  assert.deepEqual([s.place, s.people, s.top, s.ahead], [1, 57, 2, 98]);
});

test("ties never flatter, and a zero is never ranked", () => {
  assert.equal(standing(row("interviews", 1, 0, 40, 50))!.top, 80);
  assert.equal(standing(row("interviews", 0, 0, 50, 50)), null);
  assert.equal(standing(row("applications", 3)), null); // too few people to compare
});

test("the comparison picks the best standing, then people ahead of, then own pace", () => {
  const wrap = (rs: WrapRow[]) => compareFor(buildWrap({ ...base, rows: rs })!);
  const top = wrap([row("applications", 3, 9, 10, 100), row("streak", 9, 1, 2, 100)]);
  assert.ok(top.kind === "top" && top.s.metric === "streak" && top.s.top === 2);
  const ahead = wrap([row("applications", 3, 69, 70, 100)]);
  assert.ok(ahead.kind === "ahead" && ahead.s.ahead === 30);
  assert.equal(wrap([row("applications", 1, 97, 98, 100)]).kind, "shots"); // never "ahead of 2%"
  assert.equal(wrap(rows).kind, "shots"); // no one to compare with, under one a week
  const busy = buildWrap({ ...base, applied: Array(100).fill("2026-10-01"), rows: [row("applications", 100)] })!;
  assert.equal(compareFor(busy).kind, "pace");
  assert.deepEqual(rankStandings(rows), []);
});

test("nothing claims a result that isn't there", () => {
  const none = buildWrap({ ...base, rows })!;
  assert.deepEqual(doorsFor(none).title, ["You put in", "the work"]);
  assert.ok(doorsFor(none).list.every((x) => x.value > 0));
  const some = buildWrap({ ...base, rows, offers: ["2026-08-01"] })!;
  assert.deepEqual(doorsFor(some), { title: ["And it", "paid off"], list: [{ value: 1, label: "offer" }] });
});

test("quotes follow the numbers, and the second fits one word a beat", () => {
  const q = (n: Partial<Record<WrapMetric, number>>, offers = 0, shortlists = 0) =>
    quotesFor({ year: 2026, offers, shortlists, numbers: { applications: 50, companies: 40, best_day: 5, interviews: 0, active_days: 10, streak: 2, ...n } });
  assert.deepEqual(q({}), ["It only takes one yes.", "Keep showing up.", "2027 is yours."]);
  assert.deepEqual(q({ streak: 20 }, 1), ["You only needed one yes.", "Discipline beats luck.", "Go bigger in 2027."]);
  assert.equal(q({ interviews: 2 })[0], "Every no got you closer.");
  assert.equal(q({}, 0, 1)[0], "They are starting to notice.");
  assert.equal(q({ applications: 4 })[0], "Every big thing starts small.");
  assert.equal(q({ active_days: 90 })[1], "Effort adds up.");
  for (const x of [q({}), q({ streak: 20 }), q({ active_days: 90 })]) assert.ok(x[1].split(" ").length <= 3);
});

test("the wrap's files load without signing in, for people coming from the Android app", () => {
  const signInRule = new RegExp(`^${config.matcher[0]}$`);
  for (const file of ["/wrap/music.m4a", "/brand/jobtracker-logo-horizontal-tight.svg"]) assert.ok(!signInRule.test(file), file);
  assert.ok(signInRule.test("/wrap"));
});
