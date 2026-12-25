// Run with: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { answerFor, readInTurn } from "../src/lib/read-in-turn";

// "site:reply", where reply is what the site answers for that job: ok, an HTTP status, or timeout.
const run = async (queue: string[], opts: { pauseMs?: number; maxMs?: number } = {}) => {
  const asked: string[] = [];
  const read: string[] = [];
  const askAgainTomorrow: string[] = [];
  await readInTurn(queue, (j) => j.split(":")[0], async (j) => {
    asked.push(j);
    const reply = j.split(":")[1].split("#")[0];
    const answer = reply === "ok" ? "read" : answerFor(new Error(reply === "timeout" ? "The operation was aborted due to timeout" : reply));
    if (answer === "read") read.push(j);
    if (answer === "gone") askAgainTomorrow.push(j);
    return answer;
  }, { pauseMs: 0, maxMs: 60_000, ...opts });
  return { asked, read, askAgainTomorrow };
};

test("jobs a site won't show don't stop the ones behind them", async () => {
  // Two jobs in a row answered "permission denied"; 25 more were waiting and none was ever read.
  const r = await run(["acme:ok", "bolt:403", "acme:ok#2", "acme:403", "bolt:403#2", "acme:ok#3", "cargo:ok", "dune:ok"]);
  assert.deepEqual(r.read, ["acme:ok", "acme:ok#2", "acme:ok#3", "cargo:ok", "dune:ok"]);
});

test("a job that was refused is left until tomorrow, so it can't hold up the next check", async () => {
  const r = await run(["bolt:403", "acme:404", "acme:410", "acme:ok"]);
  assert.deepEqual(r.askAgainTomorrow, ["bolt:403", "acme:404", "acme:410"]);
});

test("being told to slow down isn't about the job, so it's tried again next time", async () => {
  for (const reply of ["429", "408", "500", "503", "timeout"]) assert.equal(answerFor(new Error(reply)), "failed", reply);
  assert.equal(answerFor("not an error"), "failed");
});

test("stops asking once two sites in a row are too busy", async () => {
  const r = await run(["acme:429", "acme:ok", "bolt:429", "cargo:ok"]);
  assert.deepEqual(r.asked, ["acme:429", "bolt:429"]);
});

test("one site that is down is skipped, and the others are still read", async () => {
  const r = await run(["acme:timeout", "acme:timeout#2", "acme:timeout#3", "bolt:ok", "cargo:503", "bolt:ok#2"]);
  assert.deepEqual(r.asked, ["acme:timeout", "bolt:ok", "cargo:503", "bolt:ok#2"]);
});

test("a refused job between two busy sites doesn't hide that they're busy", async () => {
  const r = await run(["acme:429", "bolt:403", "cargo:429", "dune:ok"]);
  assert.deepEqual(r.asked, ["acme:429", "bolt:403", "cargo:429"]);
});

test("stops when its time is up", async () => {
  const r = await run(["acme:ok", "acme:ok#2", "acme:ok#3"], { pauseMs: 30, maxMs: 20 });
  assert.deepEqual(r.asked, ["acme:ok"]);
});
