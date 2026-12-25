import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { checkAll, type CheckResult } from "../src/lib/check-all";
import { isRecentJob } from "../src/lib/job-advice";

const at = "2026-12-25T10:00:00.000Z";
const dropped = new Error("dropped");
const run = async (answers: (CheckResult | Error)[]) => {
  const calls: (string | undefined)[] = [], sleeps: number[] = [], progress: string[] = [];
  const r = await checkAll(async (since) => {
    const a = answers[Math.min(calls.length, answers.length - 1)];
    calls.push(since);
    if (a instanceof Error) throw a;
    return { boards: 10, startedAt: at, ...a };
  }, (p) => progress.push(`${p.done}/${p.sites} ${p.found}`), (e) => e === dropped, async (ms) => sleeps.push(ms));
  return { r, calls, sleeps, progress };
};
const busy = { company: "Cisco", url: "https://c", retry: true }, broken = { company: "X", url: null, retry: false };

test("one press keeps calling until every site is read, carrying on the same check", async () => {
  const { r, calls, sleeps, progress } = await run([
    { found: 5, left: 4, sitesLeft: 4, failed: [broken, busy], rest: true }, { found: 7, left: 3, sitesLeft: 0 }, { found: 7, left: 0, sitesLeft: 0 }]);
  assert.deepEqual(calls, [undefined, at, at]);
  assert.equal(sleeps.length, 1, "only rests after a site said it was busy");
  assert.deepEqual(progress, ["6/10 5", "10/10 7", "10/10 7"]);
  assert.equal(r.found, 7);
  assert.deepEqual(r.failed.map((f) => f.company), ["X"], "a site that can't be read is still named at the end");
});

test("it stops asking sites that never answer, and names them", async () => {
  const { r, calls } = await run([{ found: 1, left: 1, sitesLeft: 1, failed: [busy], rest: true }]);
  assert.equal(calls.length, 5);
  assert.deepEqual(r.failed.map((f) => f.company), ["Cisco"]);
});

test("a dropped connection partway is retried; one at the start is reported", async () => {
  const { r } = await run([{ found: 1, left: 1, sitesLeft: 1 }, new Error("offline"), { found: 2, left: 0, sitesLeft: 0 }]);
  assert.equal(r.found, 2);
  await assert.rejects(run([new Error("offline")]), /offline/);
});

test("a first call that drops after a while is carried on; one that never got through isn't", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse(at) });
  const calls: (string | undefined)[] = [];
  const press = (after: number) => checkAll(async (since) => {
    calls.push(since);
    if (calls.length === 1) { t.mock.timers.tick(after); throw dropped; }
    return { boards: 10, startedAt: since, found: 3, left: 0, sitesLeft: 0 };
  }, () => {}, (e) => e === dropped, async () => {});
  assert.equal((await press(30_000)).found, 3);
  assert.deepEqual(calls, [undefined, at]);
  calls.length = 0;
  await assert.rejects(press(500), /dropped/);
});

test("the last 3 days: by posting date, or by when it was found if the site gives none", () => {
  const now = Date.parse("2026-12-25T10:00:00Z"), d = (s: string) => new Date(s);
  assert.equal(isRecentJob(d("2026-12-22T00:00:00Z"), d("2026-12-25T00:00:00Z"), now), true);
  assert.equal(isRecentJob(d("2026-12-21T00:00:00Z"), d("2026-12-25T00:00:00Z"), now), false);
  assert.equal(isRecentJob(null, d("2026-12-24T00:00:00Z"), now), true);
  assert.equal(isRecentJob(null, d("2026-12-10T00:00:00Z"), now), false);
});

test("the phone app's copy is the same file", () => {
  assert.equal(readFileSync("mobile/src/check-all.ts", "utf8"), readFileSync("src/lib/check-all.ts", "utf8"));
});
