// Run with: npm test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  bestOffer, hike, hikeText, isStale, negotiations, placeIn, postedPay, quantile, rangeRows, salaryFindings,
  type Benchmark, type SalaryApp, type SalaryData, type Talk,
} from "../src/lib/salary";

let id = 0;
const app = (o: Partial<SalaryApp> = {}): SalaryApp => ({ id: `a${++id}`, company: `Company ${id}`, title: "Engineer", status: "interview_completed", postedMin: null, postedMax: null, ...o });
const talk = (a: SalaryApp, kind: Talk["kind"], ctc: number | null, day = "2026-12-01"): Talk => ({ id: `t${++id}`, applicationId: a.id, kind, day, ctc, fixed: null, joining: null, note: null });
const bench = (o: Partial<Benchmark> = {}): Benchmark => ({ id: `b${++id}`, role: "SDE 2", company: null, location: null, experience: null, low: 12, typical: 16, high: 22, source: "Site", sourceUrl: null, checkedOn: "2026-12-01", ...o });
const data = (o: Partial<SalaryData> = {}): SalaryData => ({ today: "2026-12-25", current: 10, expected: 18, talks: [], apps: [], benchmarks: [], ...o });

test("hikes", () => {
  assert.equal(hike(10, 18), 80);
  assert.equal(hike(null, 18), null);
  assert.equal(hike(0, 18), null);
  assert.deepEqual([80, -5, 0].map(hikeText), ["80% more", "5% less", "the same"]);
});

test("posted pay needs enough plausible postings", () => {
  const apps = (tops: (number | null)[]) => tops.map((postedMax) => app({ postedMax }));
  assert.equal(postedPay(apps([10, 20, 30, 40]), 18), null);
  // 1500000 is rupees typed as lakhs, and is ignored.
  assert.deepEqual(postedPay(apps([10, 20, 30, 40, 50, null, 1500000, 0]), 30), { count: 5, low: 20, typical: 30, high: 40, reachExpected: 3 });
  assert.equal(postedPay(apps([10, 20, 30, 40, 50]), null)!.reachExpected, null);
  assert.equal(quantile([10, 20], 0.5), 15);
});

test("a negotiation is read in order", () => {
  const a = app();
  const n = (...talks: Talk[]) => negotiations(data({ apps: [a], talks }))[0];
  assert.deepEqual([n(talk(a, "asked", 18)).outcome, n(talk(a, "asked", 18)).asked, n(talk(a, "asked", 18)).offer], ["talking", 18, null]);
  const two = n(talk(a, "offered", 14), talk(a, "asked", 18), talk(a, "offered", 16.5), talk(a, "note", null));
  assert.deepEqual([two.outcome, two.offer!.ctc, two.gained, two.hike, two.vsExpected], ["offer", 16.5, 2.5, 65, -1.5]);
  assert.equal(n(talk(a, "offered", 14)).gained, null);
  // Accepting with a final figure counts as the last offer; without one the offer stands.
  const final = n(talk(a, "offered", 14), talk(a, "accepted", 17));
  assert.deepEqual([final.outcome, final.offer!.ctc, final.gained], ["accepted", 17, 3]);
  assert.equal(n(talk(a, "offered", 14), talk(a, "accepted", null)).offer!.ctc, 14);
  // A new offer after a refusal reopens it.
  assert.equal(n(talk(a, "offered", 14), talk(a, "declined", null), talk(a, "offered", 18)).outcome, "offer");
});

test("closed applications sort last and can't be the best offer", () => {
  const gone = app({ status: "rejected" }), live = app(), refused = app();
  const ns = negotiations(data({ apps: [gone, refused, live], talks: [talk(gone, "offered", 40, "2026-12-20"), talk(refused, "offered", 30), talk(refused, "declined", null), talk(live, "offered", 15)] }));
  assert.equal(ns[0].app.id, live.id);
  assert.deepEqual(ns.map((n) => n.outcome).sort(), ["closed", "declined", "offer"]);
  assert.equal(bestOffer(ns)!.app.id, live.id);
  assert.equal(bestOffer([]), null);
});

test("benchmarks: place and age", () => {
  assert.deepEqual([11, 12, 17, 22, 23].map((n) => placeIn(bench(), n)), ["below", "within", "within", "within", "above"]);
  assert.deepEqual([15, 16, 17].map((n) => placeIn({ low: null, typical: 16, high: null }, n)), ["below", "within", "above"]);
  assert.equal(isStale(bench({ checkedOn: "2025-12-25" }), "2026-12-25"), false);
  assert.equal(isStale(bench({ checkedOn: "2025-12-24" }), "2026-12-25"), true);
});

test("findings state only what is recorded", () => {
  assert.deepEqual(salaryFindings(data()), []);
  assert.deepEqual(salaryFindings(data({ benchmarks: [bench()] })), ["Your expected CTC is within your one benchmark from the last year."]);
  const a = app({ company: "Acme" }), b = app({ company: "Globex" });
  const text = salaryFindings(data({
    apps: [a, b, ...[10, 12, 15, 18, 30].map((postedMax) => app({ postedMax }))],
    talks: [talk(a, "asked", 20), talk(a, "offered", 14), talk(a, "offered", 16), talk(b, "asked", 18)],
    benchmarks: [bench(), bench({ low: 20, typical: 25, high: 30 }), bench({ checkedOn: "2024-01-01" })],
  })).join("\n");
  assert.match(text, /^2 of the 5 jobs you track that show their pay can go up to ₹18 LPA or more \(40%\)\.$/m);
  assert.match(text, /^Your expected CTC is below 1, within 1 of your 2 benchmarks from the last year\.$/m);
  assert.match(text, /^Your best offer, ₹16 LPA from Acme, is ₹2 LPA below what you expect\.$/m);
  assert.match(text, /₹18 LPA to ₹20 LPA across 2 companies/);
  assert.match(text, /^Negotiating raised 1 of 1 offer, by ₹2 LPA on average\.$/m);
  assert.match(salaryFindings(data({ apps: [a], talks: [talk(a, "offered", 16), talk(a, "offered", 16)] })).join(), /hasn't raised an offer yet \(1 try\)/);
});

test("the chart shows live offers, posted pay and benchmarks", () => {
  const a = app(), c = app({ status: "withdrawn" });
  const rows = rangeRows(data({ apps: [a, c], talks: [talk(a, "offered", 15), talk(c, "offered", 50)], benchmarks: [bench({ low: null, high: null })] }));
  assert.deepEqual(rows.map((r) => [r.kind, r.low, r.high]), [["offer", 15, 15], ["benchmark", 16, 16]]);
});

test("the Android app's copy is the same", () => {
  const [web, app] = ["src/lib/salary.ts", "mobile/src/salary.ts"].map((f) => readFileSync(f, "utf8"));
  assert.ok(app.endsWith(web), "Copy src/lib/salary.ts to mobile/src/salary.ts, under its two comment lines.");
});
