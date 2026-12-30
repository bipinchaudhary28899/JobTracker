// Run with: npm test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  FEATURES, compared, extremes, groups, median, postLink, whenText, type Post,
} from "../src/lib/linkedin";
import { PostSchema } from "../src/lib/linkedin-store";

let id = 0;
const link = (n: number) => `https://www.linkedin.com/feed/update/urn:li:activity:70000000000000000${String(n).padStart(2, "0")}/`;
const post = (o: Partial<Post> = {}): Post => ({
  id: `p${++id}`, url: link(id), postedAt: "2026-06-01T12:00", opening: "Hello", theme: "Projects", tone: null, media: "Image", words: 100, hashtags: [], impressions: 100,
  reached: null, strangers: null, followers: null, viewers: null, reactions: null, comments: null, realComments: null, reposts: null, saves: null, sends: null, why: null,
  readAt: "2026-12-28T21:00", ...o,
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

test("a post's time reads like a sentence", () => {
  assert.equal(whenText("2026-12-30T14:30"), "Wed 30 Dec 2026, 2:30 PM");
  assert.equal(whenText("2026-12-27T00:05"), "Sun 27 Dec 2026, 12:05 AM");
});

test("the Android app has the same rules", () => {
  const [web, app] = ["src/lib/linkedin.ts", "mobile/src/linkedin.ts"].map((f) => readFileSync(f, "utf8"));
  assert.ok(app.endsWith(web), "Copy src/lib/linkedin.ts to mobile/src/linkedin.ts, under its two comment lines.");
});
