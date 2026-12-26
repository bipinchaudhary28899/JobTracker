import assert from "node:assert/strict";
import { test } from "node:test";
import { countRetry, errorReference, isCutOff, mayRetry } from "../src/lib/page-errors";

const cut = new Error("Minified React error #412; visit https://react.dev/errors/412 for the full message");

test("a page cut off on the way is told apart from a real failure", () => {
  assert.equal(isCutOff(cut), true);
  assert.equal(isCutOff(new Error("Connection closed.")), true);
  assert.equal(isCutOff(new Error("Minified React error #4120; visit")), false);
  assert.equal(isCutOff(new Error("Cannot read properties of undefined")), false);
  // A server error has its own log entry and would only fail again.
  assert.equal(isCutOff(Object.assign(new Error("Connection closed."), { digest: "123" })), false);
  assert.equal(isCutOff(undefined), false);
});

test("the reference is the server's, or React's error number", () => {
  assert.equal(errorReference(Object.assign(new Error("x"), { digest: "123" })), "123");
  assert.equal(errorReference(cut), "web-412");
  assert.equal(errorReference(new Error("x")), null);
});

test("it reloads by itself twice a minute at most", () => {
  assert.equal(mayRetry(0) && mayRetry(0) && mayRetry(0), true); // asking uses nothing up
  countRetry(0);
  assert.equal(mayRetry(1000), true);
  countRetry(1000);
  assert.equal(mayRetry(2000), false);
  assert.equal(mayRetry(62_000), true);
});
