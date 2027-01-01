import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { anotherQuote, HELLOS, QUOTES } from "../src/lib/greetings";

test("another quote is always a different one, and every quote can come up", () => {
  const n = QUOTES.length, steps = Array.from({ length: n * 4 }, (_, i) => i / (n * 4));
  for (let now = 0; now < n; now++) {
    const got = new Set(steps.map((r) => anotherQuote(now, () => r)));
    assert.equal(got.has(now), false);
    assert.equal(got.size, n - 1);
    assert.ok([...got].every((i) => QUOTES[i]));
  }
  assert.equal(new Set(steps.map((r) => anotherQuote(-1, () => r))).size, n);
});

test("every quote says who it's from, once", () => {
  assert.ok(QUOTES.every((q) => q.text && q.by));
  assert.equal(new Set(QUOTES.map((q) => q.text)).size, QUOTES.length);
});

test("hello starts in English and has each language once", () => {
  assert.equal(HELLOS[0][0], "Hello");
  assert.equal(new Set(HELLOS.map(([, code]) => code)).size, HELLOS.length);
});

test("the phone app's copy is the same file", () => {
  assert.equal(readFileSync("mobile/src/greetings.ts", "utf8"), readFileSync("src/lib/greetings.ts", "utf8"));
});
