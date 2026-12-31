// Run with: npm test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { adminLoginProblem } from "../src/lib/admin-credentials";
import { furthest, MANY_SENT, needsHelp, type Numbers, pct, type Person, segmentOf, totals } from "../src/lib/admin-stats";
import { PRIVACY_NOTICE_VERSION } from "../src/lib/privacy";
import { ROUND_KEYS, ROUND_LIBRARY } from "../src/lib/tracks";

const NOW = Date.UTC(2026, 11, 31);
const DAY = 86_400_000;
const numbers = (n: Partial<Numbers> = {}): Numbers => ({
  sent: 10, sent30: 2, callbacks: 1, interviews: 0, offers: 0, rejected: 0, inProgress: 0, activeDays: 5, activeDays30: 2, streak: 0, longest: 2, idleDays: 1, ...n,
});
const person = (n: Partial<Numbers> | null, p: Partial<Person> = {}): Person => ({
  id: "x", name: "X", email: "x@example.com", role: "user", plan: "free", joined: "", joinedAt: NOW - 60 * DAY, lastSeen: null, tracked: 0,
  numbers: n && numbers(n), ...p,
});

test("people fall into one group, by when they last logged something", () => {
  assert.equal(segmentOf(person({ idleDays: 0 })), "active");
  assert.equal(segmentOf(person({ idleDays: 7 })), "active");
  assert.equal(segmentOf(person({ idleDays: 8 })), "slowing");
  assert.equal(segmentOf(person({ idleDays: 30 })), "slowing");
  assert.equal(segmentOf(person({ idleDays: 31 })), "quiet");
  assert.equal(segmentOf(person({ idleDays: null, sent: 0 })), "empty");
  assert.equal(segmentOf(person(null)), "waiting");
});

test("totals leave out people who haven't agreed", () => {
  const t = totals([person({ sent: 40, callbacks: 4, offers: 2 }), person({ sent: 10, callbacks: 1 }), person(null, { tracked: 99 })]);
  assert.deepEqual(t, { counted: 2, sent: 50, callbacks: 5, interviews: 0, offers: 2, withOffer: 1 });
});

test("shares read well and never divide by zero", () => {
  assert.equal(pct(0, 0), "—");
  assert.equal(pct(0, 10), "0%");
  assert.equal(pct(1, 40), "2.5%");
  assert.equal(pct(1, 50), "2%");
  assert.equal(pct(1, 3), "33%");
});

test("who might need help, and why", () => {
  assert.match(needsHelp(person({ sent: MANY_SENT, callbacks: 0 }), NOW)!, /30 applications sent, no callback/);
  assert.match(needsHelp(person({ idleDays: 12 }), NOW)!, /12 days/);
  assert.match(needsHelp(person({ sent: 0, callbacks: 0, idleDays: null }), NOW)!, /Joined 60 days ago/);
  assert.equal(needsHelp(person({ sent: 0, idleDays: null }, { joinedAt: NOW - DAY }), NOW), null, "joined yesterday");
  assert.equal(needsHelp(person({ idleDays: 90, offers: 1 }), NOW), null, "has an offer");
  assert.equal(needsHelp(person({}), NOW), null);
  assert.equal(needsHelp(person(null), NOW), null, "hasn't agreed");
});

test("furthest along: offers beat interviews, which beat callbacks", () => {
  const order = furthest([
    person({ callbacks: 9 }, { id: "calls" }), person({ callbacks: 0 }, { id: "none" }), person(null, { id: "waiting" }),
    person({ callbacks: 2, interviews: 2 }, { id: "talks" }), person({ callbacks: 1, interviews: 1, offers: 1 }, { id: "offer" }),
  ]).map((p) => p.id);
  assert.deepEqual(order, ["offer", "talks", "calls"]);
});

test("the panel's login has to be hard to guess", () => {
  assert.equal(adminLoginProblem("panel.admin", "correct horse battery"), null);
  assert.match(adminLoginProblem("ab", "correct horse battery")!, /username/);
  assert.match(adminLoginProblem("has space", "correct horse battery")!, /username/);
  assert.match(adminLoginProblem("panel", "short")!, /12/);
  assert.match(adminLoginProblem("panel", "my-Panel-password")!, /username/);
  assert.match(adminLoginProblem("panel", "é".repeat(40))!, /72/);
});

// ---------------------------------------------------------------- the SQL has to agree with the rest of the app

const sql = readFileSync("db/migrations/032_admin_login_track_records.sql", "utf8");

test("the current notice is one that says admins see these numbers", () => {
  const since = sql.match(/p_version >= '([^']+)'/)![1];
  assert.ok(PRIVACY_NOTICE_VERSION >= since, `${PRIVACY_NOTICE_VERSION} is older than ${since}`);
  assert.match(readFileSync("src/components/privacy-notice.tsx", "utf8"), /Your track record in numbers/);
});

test("rounds count towards the same stages as in the app", () => {
  const of = (c: string) => ROUND_KEYS.filter((k) => ROUND_LIBRARY[k].category === c).sort();
  assert.deepEqual(of("screen"), ["recruiter_screen"]);
  assert.deepEqual([...sql.match(/r\.round_type in \(([^)]+)\) then 'online_assessment'/)![1].matchAll(/'(\w+)'/g)].map((m) => m[1]).sort(), of("assessment"));
});
