// Run with: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import * as phone from "../mobile/src/experiments";
import { ExperimentSchema, MAX_GROUPS, TEMPLATES, analyseExperiments, smallestVisible, targetAdvice, type StoredExperiment } from "../src/lib/experiments";
import { MIN_GROUP, type ShortlistApp } from "../src/lib/shortlist";

const today = "2026-12-24";
let id = 0;
const app = (o: Partial<ShortlistApp> = {}): ShortlistApp => ({
  company: `Firm ${++id}`, title: "Engineer", roleCategory: null, location: null, workMode: null, followedUp: false,
  dateApplied: "2026-11-20", dateEstimated: false, callback: false, reached: null, calledBackOn: null, rejected: false, withdrawn: false,
  portal: null, jobUrl: null, boardPosted: null, postedNote: null, experienceMin: null, experienceMax: null, salaryMaxLpa: null,
  techStack: [], resume: null, referred: false, ...o,
});
const many = (armId: string | null, n: number, hits: number, o: Partial<ShortlistApp> = {}) =>
  Array.from({ length: n }, (_, i) => app({ armId, ...o, callback: i < hits, reached: i < hits ? "contacted" : null }));
const experiment = (o: Partial<StoredExperiment> = {}, assigned = [0, 0]): StoredExperiment => ({
  id: "e", name: "Resume", status: "running", target: 50, startedOn: "2026-11-01", endedOn: null, conclusion: null,
  arms: assigned.map((n, i) => ({ id: "abc"[i], label: ["Existing", "Matched", "Referral"][i], details: null, assigned: n })), ...o,
});
const result = (apps: ShortlistApp[], e = experiment()) => analyseExperiments([e], apps, today).experiments[0];

test("only settled applications count, and the rest are waiting", () => {
  const r = result([...many("a", 12, 2), ...many("a", 5, 3, { dateApplied: "2026-12-20" }), ...many("b", 10, 1), ...many(null, 40, 9)]);
  assert.deepEqual(r.groups.map((g) => [g.counted, g.waiting, g.callbacks]), [[12, 5, 2], [10, 0, 1]]);
  assert.equal(r.groups[0].rate!.toFixed(1), "16.7");
  assert.ok(r.groups[0].low! < 16.7 && r.groups[0].high! > 16.7);
});

test("a winner needs every group at its target and a gap luck is unlikely to give", () => {
  assert.equal(result([...many("a", 50, 1), ...many("b", 50, 12)]).verdict, "winner");
  assert.equal(result([...many("a", 50, 1), ...many("b", 50, 12)]).headline, "Matched works better");
  const early = result([...many("a", 30, 0), ...many("b", 30, 10)]);
  assert.equal(early.verdict, "ahead"); // unlikely to be luck, but looked at before the target
  assert.match(early.detail, /Early leads often fade.*Still to count: 20 more for Existing and 20 more for Matched\./);
  assert.equal(result([...many("a", 50, 5), ...many("b", 50, 5)]).verdict, "even");
  assert.equal(result([...many("a", 30, 3), ...many("b", 30, 3)]).verdict, "early");
});

test("too little to compare is never a result", () => {
  assert.equal(result([]).headline, "Nothing to count yet");
  assert.equal(result([...many("a", 9, 0), ...many("b", 60, 20)]).verdict, "early");
  assert.equal(result([...many("a", 50, 0), ...many("b", 50, 2)]).verdict, "early");
  assert.match(result([...many("a", 50, 0), ...many("b", 50, 2)]).detail, /at least 3 callbacks/);
  assert.equal(result(many("a", 12, 1), experiment({ status: "ended" })).headline, "Ended too early to tell");
});

test("three groups: the best is compared with the others together", () => {
  const r = result([...many("a", 50, 1), ...many("b", 50, 2), ...many("c", 50, 14)], experiment({}, [50, 50, 50]));
  assert.equal(r.headline, "Referral works better");
  assert.match(r.detail, /^Referral got 28% \(14 of 50\), against 3% for the other groups \(3 of 100\)\./);
});

test("the next application goes to the emptiest group", () => {
  assert.equal(result([], experiment({}, [4, 3, 5])).next!.label, "Matched");
  assert.equal(result([], experiment({}, [0, 0])).next!.label, "Existing");
  assert.equal(result([], experiment({}, [50, 50])).next, null);
  assert.equal(result([], experiment({ status: "ended" }, [4, 3])).next, null);
});

test("the trend adds up week by week", () => {
  const r = result([...many("a", 10, 1, { dateApplied: "2026-11-04" }), ...many("b", 10, 0, { dateApplied: "2026-11-11" }), ...many("a", 10, 3, { dateApplied: "2026-11-12" })]);
  assert.deepEqual(r.trend, [{ week: "2026-11-02", rates: [10, null] }, { week: "2026-11-09", rates: [20, 0] }]);
  // Four applications are too few to draw, so the line starts later.
  assert.deepEqual(result([...many("a", 4, 4, { dateApplied: "2026-11-04" }), ...many("a", 6, 1, { dateApplied: "2026-11-12" })]).trend, [{ week: "2026-11-09", rates: [50, null] }]);
});

test("no difference between groups is rarely called a winner", () => {
  // 1,000 pretend experiments where both ways really get 10%.
  let seed = 42;
  const random = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  let wins = 0;
  for (let i = 0; i < 1000; i++) {
    const hits = () => Array.from({ length: 50 }, random).filter((x) => x < 0.1).length;
    if (result([...many("a", 50, hits()), ...many("b", 50, hits())]).verdict === "winner") wins++;
  }
  assert.ok(wins <= 50, `${wins} false winners`);
});

test("the advice says how big a change the target can show", () => {
  // Textbook sizes: 5% against 15% needs about 140 in each group; 2.3% against 10% about 140 too.
  assert.ok(Math.abs(smallestVisible(5, 140) - 15) < 1.5);
  assert.ok(Math.abs(smallestVisible(2.3, 140) - 10) < 1.5);
  assert.ok(smallestVisible(2.3, 50) > smallestVisible(2.3, 200));
  assert.equal(smallestVisible(95, 10), 100);
  assert.match(targetAdvice(2.3, 50), /With 50 in each group, .* from 2\.3% to about 18% or more/);
  assert.match(targetAdvice(null, 50), /from 3%/);
  assert.match(targetAdvice(2.3, NaN), /at least 10/);
});

test("the form refuses experiments that can't work", () => {
  const ok = { name: "x", target: "50", groups: [{ label: "A", details: "" }, { label: "B", details: "how" }] };
  assert.equal(ExperimentSchema.parse(ok).groups[0].details, null);
  for (const bad of [{ ...ok, name: " " }, { ...ok, target: 5 }, { ...ok, groups: ok.groups.slice(0, 1) }, { ...ok, groups: [ok.groups[0], { label: "a ", details: "" }] }])
    assert.equal(ExperimentSchema.safeParse(bad).success, false);
  for (const t of TEMPLATES.slice(0, -1)) assert.ok(ExperimentSchema.safeParse({ ...t, target: 50 }).success, t.title);
});

test("the phone app's copy of the form's rules matches", () => {
  assert.deepEqual([phone.MAX_GROUPS, phone.MIN_GROUP, phone.TEMPLATES], [MAX_GROUPS, MIN_GROUP, TEMPLATES]);
  for (const usual of [null, 0, 1.5, 3, 12, 80]) for (const n of [5, 10, 50, 300, NaN]) assert.equal(phone.targetAdvice(usual, n), targetAdvice(usual, n));
});
