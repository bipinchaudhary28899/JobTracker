// Run with: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { ACCOUNT_HEADER, fromAnotherAccount, onRefused, pageOpenedFor, REFUSED_HEADER, watchRequests } from "../src/lib/account-guard";

const SITE = "https://jobtracker.test";
const A = "aaaaaaaa-0000-4000-8000-000000000001";
const B = "bbbbbbbb-0000-4000-8000-000000000002";

/** A fetch that records what was sent and answers like the proxy when the browser is signed in as `signedInAs`. */
function server(signedInAs: string) {
  const sent: { method: string; account: string | null; type: string | null }[] = [];
  const impl: typeof fetch = async (input, init) => {
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    const method = init?.method ?? (input instanceof Request ? input.method : "GET");
    sent.push({ method, account: headers.get(ACCOUNT_HEADER), type: headers.get("content-type") });
    return fromAnotherAccount(method, headers.get(ACCOUNT_HEADER), signedInAs)
      ? new Response("{}", { status: 409, headers: { [REFUSED_HEADER]: "1" } })
      : new Response("saved");
  };
  return { sent, fetch: watchRequests(impl, SITE) };
}

test("a save is refused only when the page belongs to another account", () => {
  assert.equal(fromAnotherAccount("POST", A, B), true);
  assert.equal(fromAnotherAccount("DELETE", A, undefined), true);
  assert.equal(fromAnotherAccount("POST", A, A), false);
  assert.equal(fromAnotherAccount("GET", A, B), false, "reading is harmless");
  assert.equal(fromAnotherAccount("POST", null, B), false, "sign-in and public pages belong to no account");
});

test("saves carry the page's account; reads and other sites don't", async () => {
  const s = server(A);
  const leave = pageOpenedFor(A);
  try {
    await s.fetch("/profile", { method: "POST", headers: { "Content-Type": "application/json" } });
    await s.fetch(new Request(`${SITE}/api/resumes`, { method: "POST", headers: { "Content-Type": "text/plain" }, body: "x" }));
    await s.fetch("/profile");
    await s.fetch("https://elsewhere.test/x", { method: "POST" });
  } finally {
    leave();
  }
  await s.fetch("/login", { method: "POST" });
  assert.deepEqual(s.sent.map((r) => r.account), [A, A, null, null, null]);
  assert.deepEqual(s.sent.slice(0, 2).map((r) => r.type), ["application/json", "text/plain"], "existing headers are kept");
});

test("a page left open after another account signs in is told, and its Server Function never resolves", async () => {
  const s = server(B);
  let told = 0;
  const stop = onRefused(() => { told++; });
  const leave = pageOpenedFor(A);
  try {
    assert.equal((await s.fetch("/api/resumes", { method: "POST" })).status, 409);
    const action = s.fetch("/profile", { method: "POST", headers: { "next-action": "abc" } }).then(() => "answered");
    assert.equal(await Promise.race([action, new Promise((r) => setTimeout(() => r("waiting"), 30))]), "waiting");
    assert.equal(told, 2);
  } finally {
    leave();
    stop();
  }
});

test("leaving an old page doesn't unmark the new one", async () => {
  const s = server(B);
  const leaveA = pageOpenedFor(A);
  const leaveB = pageOpenedFor(B);
  leaveA();
  assert.equal(await (await s.fetch("/profile", { method: "POST" })).text(), "saved");
  assert.equal(s.sent[0].account, B);
  leaveB();
});
