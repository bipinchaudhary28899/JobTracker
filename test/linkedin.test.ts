// Run with: npm test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  FEATURES, checkDates, compared, extremes, groups, median, outcome, postLink, sortDrafts, whenText, type Draft, type Post,
} from "../src/lib/linkedin";
import { DraftSchema, PostSchema, imageType } from "../src/lib/linkedin-store";

let id = 0;
const link = (n: number) => `https://www.linkedin.com/feed/update/urn:li:activity:70000000000000000${String(n).padStart(2, "0")}/`;
const post = (o: Partial<Post> = {}): Post => ({
  id: `p${++id}`, url: link(id), postedAt: "2026-06-01T12:00", opening: "Hello", theme: "Projects", tone: null, media: "Image", words: 100, hashtags: [], impressions: 100,
  reached: null, strangers: null, followers: null, viewers: null, reactions: null, comments: null, realComments: null, reposts: null, saves: null, sends: null, why: null,
  readAt: "2026-12-28T21:00", ...o,
});
const draft = (o: Partial<Draft> = {}): Draft => ({
  id: `d${++id}`, title: "Draft", body: "Text", firstComment: null, status: "draft", plannedAt: "2026-12-30T14:30", why: null, checkFirst: null, care: [{ label: "Length", text: "Short" }],
  test: { what: "Answers", against: null, beat: 1474, checkDays: [1, 3, 7] }, result: null, postUrl: null, hasImage: false, version: "1", ...o,
});
const feature = (key: string) => FEATURES.find((f) => f.key === key)!;

test("every way to copy a post's link gives the same one", () => {
  const same = "https://www.linkedin.com/feed/update/urn:li:activity:7541365767817093120/";
  for (const url of [same, "https://www.linkedin.com/posts/someone_a-title-activity-7541365767817093120-AbCd?utm_source=share", "https://www.linkedin.com/feed/update/urn:li:activity:7541365767817093120"]) assert.equal(postLink(url), same);
  assert.equal(PostSchema.safeParse({ url: "https://example.com/7541365767817093120", readAt: "2026-12-28T21:00" }).success, false);
});

test("posts from the last two days, or without impressions, aren't compared", () => {
  const list = [post(), post({ postedAt: "2026-12-27T09:00" }), post({ postedAt: "2026-12-26T20:59" }), post({ impressions: null })];
  assert.deepEqual(compared(list).map((p) => p.postedAt), ["2026-12-26T20:59", "2026-06-01T12:00"]);
});

test("nearby compares with the posts around it, not with itself, and needs a few of them", () => {
  const list = Array.from({ length: 6 }, (_, i) => post({ postedAt: `2026-06-0${i + 1}T12:00`, impressions: i === 2 ? 300 : 100 }));
  assert.deepEqual(compared(list).map((p) => p.nearby), [1, 1, 1, 3, 1, 1]);
  assert.equal(compared(list.slice(0, 5))[0].nearby, null);
});

test("groups: time, day, length and hashtags fall where they should", () => {
  const of = (key: string, o: Partial<Post>) => feature(key).of(post(o));
  assert.deepEqual(["00:00", "05:59", "06:00", "10:59", "11:00", "14:59", "15:00", "19:00"].map((t) => of("time", { postedAt: `2026-06-01T${t}` })),
    ["Midnight to 6 AM", "Midnight to 6 AM", "6 to 11 AM", "6 to 11 AM", "11 AM to 3 PM", "11 AM to 3 PM", "3 to 7 PM", "7 PM to midnight"]);
  assert.deepEqual(["2026-06-05T12:00", "2026-06-06T12:00", "2026-06-07T12:00"].map((postedAt) => of("day", { postedAt })), ["Weekday", "Weekend", "Weekend"]);
  assert.deepEqual([59, 60, 349, 350].map((words) => of("length", { words })), ["Under 60 words", "60 to 149", "250 to 349", "350 or more"]);
  assert.deepEqual([0, 5, 6, 12].map((n) => of("hashtags", { hashtags: Array(n).fill("#a") })), ["None", "1 to 5", "6 to 8", "12 or more"]);
  const rows = groups(compared([post({ theme: "A" }), post({ theme: "B", impressions: 900 }), post({ theme: "B", impressions: 500 })]), feature("theme"));
  assert.deepEqual(rows.map((r) => [r.label, r.posts, r.middle, r.low, r.high]), [["B", 2, 700, 500, 900], ["A", 1, 100, 100, 100]]);
  for (const f of FEATURES) if (f.order) assert.ok(f.order.includes(f.of(post({ realComments: 0 }))!), f.key);
});

test("the best and weakest lists never share a post", () => {
  const list = compared([1, 2, 3].map((n) => post({ impressions: n })));
  const { best, weakest } = extremes(list);
  assert.deepEqual([best.map((p) => p.impressions), weakest.map((p) => p.impressions)], [[3, 2], [1]]);
  assert.equal(median([]), null);
});

test("a draft says when to check it, and what came out", () => {
  const d = draft({ postUrl: link(77) });
  assert.deepEqual(checkDates(d), ["2026-12-31", "2027-01-02", "2027-01-06"]);
  assert.deepEqual(checkDates(draft({ test: null })), []);
  const after = (impressions: number, readAt: string) => outcome(d, [post({ url: link(77), postedAt: "2026-12-30T14:30", impressions, readAt })])?.text;
  assert.equal(after(900, "2026-12-31T15:00"), "900 impressions after 1 day, the number to beat is 1,474.");
  assert.equal(after(900, "2027-01-06T15:00"), "900 impressions after 7 days, below the 1,474 to beat.");
  assert.equal(after(2000, "2027-01-06T15:00"), "2,000 impressions after 7 days, past the 1,474 to beat.");
  assert.equal(outcome(d, []), null);
});

test("what's next comes first, in order; then posted, newest first; then dropped", () => {
  const list = [draft({ title: "old", status: "posted", plannedAt: "2026-12-01T10:00" }), draft({ title: "no time", plannedAt: null }), draft({ title: "x", status: "dropped" }), draft({ title: "later", plannedAt: "2027-01-02T13:00" }), draft({ title: "new", status: "posted", plannedAt: "2026-12-20T10:00" }), draft({ title: "first", status: "scheduled" })];
  assert.deepEqual(sortDrafts(list).map((d) => d.title), ["first", "later", "no time", "new", "old", "x"]);
  assert.equal(whenText("2026-12-30T14:30"), "Wed 30 Dec 2026, 2:30 PM");
  assert.equal(whenText("2026-12-27T00:05"), "Sun 27 Dec 2026, 12:05 AM");
});

test("a draft must say what was taken care of, and pictures are known by what's in them", () => {
  assert.equal(DraftSchema.safeParse({ care: [] }).success, false);
  assert.equal(DraftSchema.safeParse({ plannedAt: "2026-13-40T10:00" }).success, false);
  assert.equal(imageType(Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)), "image/png");
  assert.equal(imageType(new TextEncoder().encode("<svg onload=alert(1)>")), null);
});

test("the Android app has the same rules", () => {
  const [web, app] = ["src/lib/linkedin.ts", "mobile/src/linkedin.ts"].map((f) => readFileSync(f, "utf8"));
  assert.ok(app.endsWith(web), "Copy src/lib/linkedin.ts to mobile/src/linkedin.ts, under its two comment lines.");
});
