import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { applyStep, checkAll, CheckError, meanwhile, readSteps, summary, toLine, type CheckResult, type Live, type Step } from "../src/lib/check-all";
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

test("the last 7 days: by posting date, or by when it was found if the site gives none", () => {
  const now = Date.parse("2026-12-25T10:00:00Z"), d = (s: string) => new Date(s);
  assert.equal(isRecentJob(d("2026-12-18T00:00:00Z"), d("2026-12-25T00:00:00Z"), now), true);
  assert.equal(isRecentJob(d("2026-12-17T00:00:00Z"), d("2026-12-25T00:00:00Z"), now), false);
  assert.equal(isRecentJob(null, d("2026-12-24T00:00:00Z"), now), true);
  assert.equal(isRecentJob(null, d("2026-12-10T00:00:00Z"), now), false);
});

test("the phone app's copy is the same file", () => {
  assert.equal(readFileSync("mobile/src/check-all.ts", "utf8"), readFileSync("src/lib/check-all.ts", "utf8"));
});

const sites = [{ id: "a", company: "Swiggy" }, { id: "b", company: "Cisco" }, { id: "c", company: "Zoho" }];
const play = (steps: Step[], from: Live | null = null) => steps.reduce<Live | null>(applyStep, from)!;

test("the checklist names what's being read, what each company had, and what's to come", () => {
  const live = play([
    { step: "start", sites, left: ["a", "b", "c"] }, { step: "reading", id: "a" }, { step: "reading", id: "b" },
    { step: "read", id: "a", found: 2 }, { step: "missed", id: "b", found: 0, retry: true, why: "Busy." }, { step: "reading", id: "c" }]);
  const s = summary(live);
  assert.deepEqual(s.reading.map((x) => x.company), ["Zoho"]);
  assert.deepEqual(s.finished.map((x) => `${x.company} ${x.state} ${x.found}`), ["Cisco later 0", "Swiggy read 2"], "latest first");
  assert.deepEqual([s.done, s.total, s.found, s.later], [1, 3, 2, 1]);
});

test("carrying a check on keeps what was read, and restarts a site cut off while being read", () => {
  const first = play([{ step: "start", sites, left: ["a", "b", "c"] }, { step: "reading", id: "a" }, { step: "read", id: "a", found: 2 },
    { step: "missed", id: "b", found: 0, retry: true, why: "Busy." }, { step: "reading", id: "c" }]);
  const live = play([{ step: "start", sites, left: ["b", "c"] }], first);
  assert.deepEqual(live.sites.map((x) => x.state), ["read", "later", "waiting"]);
  const end = summary(play([{ step: "reading", id: "b" }, { step: "read", id: "b", found: 1 }, { step: "read", id: "c", found: 0 }, { step: "jobs", done: 1, total: 4 }], live));
  assert.deepEqual([end.done, end.found, end.later, end.jobs], [3, 3, 0, { done: 1, total: 4 }]);
});

test("a site asked once more doesn't make the count go down", () => {
  const live = play([{ step: "start", sites, left: ["a"] }, { step: "missed", id: "a", found: 0, retry: false, why: "Moved." }]);
  assert.equal(summary(live).done, 3);
  assert.equal(summary(applyStep(live, { step: "reading", id: "a" })).done, 3);
});

test("between sites it says what is really going on", () => {
  const live = play([{ step: "start", sites, left: ["a", "b", "c"] }, { step: "read", id: "a", found: 1 }]);
  assert.match(meanwhile(live), /next companies/);
  assert.match(meanwhile(applyStep(live, { step: "jobs", done: 2, total: 9 })), /2 of 9/);
  assert.match(meanwhile(applyStep(live, { step: "missed", id: "b", found: 0, retry: true, why: "Busy." })), /slow down/);
});

const reader = (parts: (string | null)[]) => {
  let i = 0;
  return { cancel: async () => {}, read: async () => {
    const p = i < parts.length ? parts[i++] : undefined;
    if (p === null) return new Promise<never>(() => {}); // goes quiet
    return p === undefined ? { done: true } : { done: false, value: new TextEncoder().encode(p) };
  } };
};

test("the server's lines are read however they're cut up, and end with the result", async () => {
  const text = `${toLine({ step: "missed", id: "a", found: 0, retry: false, why: "Café – अ 🎉" })}\n${toLine({ result: { boards: 3, left: 0 } })}`;
  assert.match(text, /^[\x00-\x7f]*$/);
  for (const size of [1, 7, 1000]) {
    const seen: Step[] = [];
    const r = await readSteps(reader(text.match(new RegExp(`[^]{1,${size}}`, "g"))!), (s) => seen.push(s));
    assert.equal(r.boards, 3);
    assert.equal((seen[0] as { why: string }).why, "Café – अ 🎉");
  }
});

test("a dropped or silent connection counts as lost; the server's own error doesn't", async () => {
  await assert.rejects(readSteps(reader([toLine({ step: "reading", id: "a" })]), () => {}), TypeError);
  await assert.rejects(readSteps(reader([null]), () => {}, 20), TypeError);
  await assert.rejects(readSteps(reader([toLine({ error: "No." })]), () => {}), (e) => e instanceof CheckError && e.message === "No.");
});
