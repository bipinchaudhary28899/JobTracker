// Run with: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { COUNTS, CountsSchema, chanceAhead, visibilityOf, type Effort, type Reading } from "../src/lib/visibility";

const today = "2026-12-25";
const day = (n: number) => new Date(Date.parse(today) - n * 86400_000).toISOString().slice(0, 10);
const VIEWERS = "linkedin_profile_viewers", POSTS = "linkedin_post_impressions";
const read = (key: string, ...xs: [string, number][]): Reading[] => xs.map(([d, value]) => ({ key, day: d, value }));
const idle: Effort = { tasks: [], applied: [] };
const linkedin = (readings: Reading[], e: Effort = idle, on = today) => visibilityOf("LinkedIn", readings, e, on)!;
const row = (readings: Reading[], key = VIEWERS, on = today) => linkedin(readings, idle, on).view.rows.find((r) => r.key === key)!;
/** Weekly entries, newest first: each week has the days active and how far the count moved. */
const weekly = (weeks: [active: number, moved: number][]) => {
  const readings: Reading[] = [], tasks: Effort["tasks"] = [];
  let value = 1000;
  weeks.forEach(([active, moved], i) => {
    readings.push({ key: VIEWERS, day: day(i * 7), value });
    for (let d = 0; d < active; d++) tasks.push({ unit: "requests", day: day(i * 7 + d), done: 20 });
    value -= moved;
  });
  readings.push({ key: VIEWERS, day: day(weeks.length * 7), value });
  tasks.push({ unit: "requests", day: day(weeks.length * 7), done: 20 }); // logging had started by then
  return linkedin(readings, { tasks, applied: [] });
};

test("only LinkedIn and Naukri show these counts", () => {
  assert.equal(visibilityOf("Instahyre", [], idle, today), null);
  assert.deepEqual(linkedin([]).view.rows.map((r) => r.label), ["Profile viewers", "Search appearances", "Post impressions"]);
  assert.deepEqual(visibilityOf("Naukri", [], idle, today)!.view.rows.map((r) => r.label), ["Search appearances", "Recruiter actions"]);
  // A period is only named where the site states one.
  assert.deepEqual(linkedin([]).view.rows.map((r) => r.period), ["Last 90 days", null, "Last 7 days"]);
  for (const c of COUNTS) assert.match(c.key, /^[a-z]+(_[a-z]+)+$/); // the shape the database accepts
});

test("before the first entry it says where to look", () => {
  const { view, finding } = linkedin([]);
  assert.equal(view.read, null);
  assert.equal(finding, null);
  assert.equal(view.text, "Only LinkedIn knows how many people found you. Add its numbers about once a week to see if your posts, comments and requests bring people to your profile.");
  assert.deepEqual(view.rows.map((r) => [r.value, r.change]), [[null, null], [null, null], [null, null]]);
});

test("a change is measured against the entry about a week before", () => {
  const days: [string, number][] = [["2026-12-06", 80], ["2026-12-20", 150], ["2026-12-21", 170]];
  const latest = row(read(VIEWERS, ...days));
  assert.deepEqual([latest.value, latest.change, latest.trend], ["170", "+90", "up"]);
  assert.equal(linkedin(read(VIEWERS, ...days)).view.read, "Read on 21 Dec, compared with 6 Dec");
  // With nothing a week old yet, the oldest entry will do.
  assert.equal(row(read(VIEWERS, ...days.slice(1))).change, "+20");
  assert.equal(linkedin(read(VIEWERS, ...days.slice(1))).view.read, "Read on 21 Dec, compared with 20 Dec");
  assert.deepEqual([row(read(POSTS, ["2026-12-06", 1500], ["2026-12-20", 900]), POSTS)].map((r) => [r.change, r.trend]), [["−600", "down"]]);
  assert.deepEqual([row(read(VIEWERS, ["2026-12-13", 90], ["2026-12-20", 90]))].map((r) => [r.change, r.trend]), [["No change", "same"]]);
  assert.equal(row(read(POSTS, ["2026-12-21", 4321]), POSTS).value, "4,321");
  assert.equal(linkedin(read(VIEWERS, ["2026-12-28", 50], ["2027-01-04", 60]), idle, "2027-01-05").view.read, "Read on 4 Jan, compared with 28 Dec 2026");
  // One count skipped a week: its change names its own day.
  const skipped = [...read(VIEWERS, ["2026-12-13", 100], ["2026-12-20", 120]), ...read(POSTS, ["2026-12-06", 5], ["2026-12-20", 9])];
  assert.deepEqual([row(skipped).change, row(skipped, POSTS).change], ["+20", "+4 since 6 Dec"]);
});

test("after a week it asks for new numbers", () => {
  assert.equal(linkedin([]).view.due, false); // nothing to renew yet
  assert.equal(linkedin(read(VIEWERS, [day(7), 5])).view.due, false);
  assert.equal(linkedin(read(VIEWERS, [day(8), 5])).view.due, true);
});

test("a number left out this time shows how old it is", () => {
  const r = row([...read(VIEWERS, ["2026-12-13", 100], ["2026-12-20", 120]), ...read(POSTS, ["2026-12-06", 5], ["2026-12-13", 9])], POSTS);
  assert.deepEqual([r.value, r.change, r.trend], ["9", "Read on 13 Dec", null]);
});

test("it says what was done between the two entries", () => {
  const readings = read(VIEWERS, ["2026-12-13", 100], ["2026-12-20", 120]);
  const tasks = [
    { unit: "requests", day: "2026-12-13", done: 20 }, // the day of the first entry is already in it
    { unit: "requests", day: "2026-12-14", done: 20 }, { unit: "requests", day: "2026-12-20", done: 20 },
    { unit: "posts", day: "2026-12-16", done: 1 }, { unit: null, day: "2026-12-16", done: 1 }, { unit: "requests", day: "2026-12-21", done: 20 },
  ];
  assert.match(linkedin(readings, { tasks, applied: ["2026-12-15", "2026-12-15", "2026-12-22"] }).view.text,
    /^You logged 40 requests and 1 post, and sent 2 applications there between 13 Dec and 20 Dec\./);
  assert.match(linkedin(readings, { tasks: [], applied: ["2026-12-15"] }).view.text, /^You sent 1 application there between /);
  assert.equal(linkedin(readings).view.text, "You logged nothing there between 13 Dec and 20 Dec.");
  assert.equal(linkedin(read(VIEWERS, ["2026-12-20", 120])).view.text, "Add them again in about a week to see what changed.");
});

test("weeks are compared once there are enough of them", () => {
  assert.match(weekly([[5, 40]]).view.text, /3 more weekly entries and this can compare your busy weeks with your quiet ones\.$/);
  assert.match(weekly([[5, 40], [1, 5], [6, 38]]).view.text, /1 more weekly entry and /);
  assert.equal(weekly([[5, 40], [1, 5], [6, 38]]).finding, null);
  // Four weeks: a hint, and it says so.
  const four = weekly([[5, 40], [1, 6], [5, 44], [1, 4]]);
  assert.equal(four.finding!.tone, "info");
  assert.equal(four.finding!.text, "Your profile viewers grew by about 42 a week when you were active on LinkedIn 5 days a week, and grew by about 5 a week when it was 1 day. With 4 weeks so far, that could still be luck.");
  assert.doesNotMatch(four.view.text, /more weekly/);
  // Eight clear weeks: more than luck.
  const eight = weekly([[5, 40], [0, 6], [5, 44], [0, 4], [6, 52], [0, -3], [5, 39], [0, 0]]);
  assert.equal(eight.finding!.tone, "good");
  assert.match(eight.finding!.text, /, and grew by about 2 a week in weeks you weren't\. That is unlikely to be luck\.$/);
  // Being busier didn't help.
  const flat = weekly([[5, -8], [1, 6], [5, 2], [1, 9]]);
  assert.equal(flat.finding!.tone, "info");
  assert.match(flat.finding!.text, /^Your profile viewers fell by about 3 a week .* So being there more often hasn't brought more so far\.$/);
  // Every week the same: nothing to compare.
  const same = weekly([[5, 40], [5, 6], [5, 44], [5, 4]]);
  assert.equal(same.finding, null);
  assert.match(same.view.text, /no quiet weeks to compare with yet\.$/);
  // 6 days against 5 is about the same too.
  const alike = weekly([[6, 40], [5, 6], [6, 44], [5, 4], [6, 41]]);
  assert.equal(alike.finding, null);
  assert.match(alike.view.text, /no quiet weeks to compare with yet\.$/);
  // The line goes where the activity drops: a 5-day week counts as busy next to 1-day weeks.
  assert.match(weekly([[6, 40], [5, 38], [6, 44], [5, 42], [1, 5], [1, 3]]).finding!.text, /^Your profile viewers grew by about 41 a week when you were active on LinkedIn 6 days a week, and grew by about 4 a week when it was 1 day\./);
});

test("weeks before logging began aren't quiet weeks", () => {
  // Five weekly entries, but LinkedIn work was only logged in the last week.
  const readings = read(VIEWERS, [day(0), 200], [day(7), 150], [day(14), 140], [day(21), 135], [day(28), 130]);
  const tasks = [0, 1, 2, 3, 4].map((n) => ({ unit: "requests", day: day(n), done: 20 }));
  const { view, finding } = linkedin(readings, { tasks, applied: [] });
  assert.equal(finding, null);
  assert.match(view.text, /4 more weekly entries/);
  // Nothing recorded there at all: no promise of a comparison.
  assert.doesNotMatch(linkedin(readings).view.text, /weekly entr/);
});

test("entries on neighbouring days count as one week", () => {
  const daily = Array.from({ length: 20 }, (_, i): [string, number] => [day(i), 500 - i * 3]);
  const tasks = Array.from({ length: 25 }, (_, i) => ({ unit: "requests", day: day(i), done: 20 }));
  assert.match(linkedin(read(VIEWERS, ...daily), { tasks, applied: [] }).view.text, /1 more weekly entry/); // three stretches of six days
});

test("counts whose period isn't known are shown but not compared", () => {
  const readings = Array.from({ length: 9 }, (_, i): Reading => ({ key: "naukri_recruiter_actions", day: day(i * 7), value: 90 - i * 5 }));
  const applied = Array.from({ length: 70 }, (_, i) => day(i));
  const { view, finding } = visibilityOf("Naukri", readings, { tasks: [], applied }, today)!;
  assert.equal(finding, null);
  assert.equal(view.rows[1].change, "+5");
  assert.equal(view.text, "You sent 7 applications there between 18 Dec and 25 Dec.");
});

test("the chance of a gap follows from every way to pick the weeks", () => {
  assert.equal(chanceAhead([4, 5, 6], [1, 2, 3]), 1 / 20);
  assert.equal(chanceAhead([4, 5, 6, 7], [1, 2, 3]), 1 / 35);
  assert.equal(chanceAhead([1, 2], [3, 4]), 1);
  assert.equal(chanceAhead([5, 5], [5, 5]), 1); // no difference at all
});

test("entries from the future or another platform are left out", () => {
  const { view } = linkedin([...read(VIEWERS, ["2026-12-20", 5], ["2026-12-26", 9]), ...read("naukri_recruiter_actions", ["2026-12-20", 3])]);
  assert.deepEqual(view.entries, [{ day: "2026-12-20", values: { [VIEWERS]: 5 } }]);
});

test("numbers are accepted the way the sites show them", () => {
  const parse = (v: unknown) => CountsSchema.safeParse({ [VIEWERS]: v });
  assert.equal(parse("4,321").data![VIEWERS], 4321);
  assert.equal(parse(" 120 ").data![VIEWERS], 120);
  assert.equal(parse(0).data![VIEWERS], 0);
  assert.equal(parse("").data![VIEWERS], null); // clears it
  assert.equal(parse(null).data![VIEWERS], null);
  for (const bad of ["1.2K", "-5", "about 50", 1.5, -1, true, 1e12]) assert.equal(parse(bad).success, false, String(bad));
  assert.equal(CountsSchema.safeParse({ made_up: 1 }).success, false);
});
