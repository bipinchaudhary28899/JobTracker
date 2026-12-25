// Run with: npm test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { targetText } from "../src/lib/daily-task-types";

test("a target reads like a sentence", () => {
  assert.equal(targetText({ target: 5, unit: "comments", cadence: "daily" }), "5 comments a day");
  assert.equal(targetText({ target: 1, unit: "posts", cadence: "weekly" }), "1 post a week");
  assert.equal(targetText({ target: 1, unit: null, cadence: "daily" }), "Once a day");
  assert.equal(targetText({ target: 1, unit: null, cadence: "once" }), "One-off");
});

test("the phone app's copy of the task rules is the same file", () => {
  assert.equal(readFileSync("mobile/src/daily-tasks.ts", "utf8"), readFileSync("src/lib/daily-task-types.ts", "utf8"));
});
