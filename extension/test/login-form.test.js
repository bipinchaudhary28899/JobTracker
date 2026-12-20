// lib/login-form.js on the local fixture pages (test/fixtures/login), in jsdom: what it detects,
// that fills register with React-style inputs, and that it never fills the wrong page.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { webcrypto } = require("node:crypto");
const { JSDOM } = require("jsdom");
const L = require("../lib/login-form.js");

const DIR = path.join(__dirname, "fixtures", "login");
const ORIGIN = "https://careers.fixture.test";
const FRAMEWORK = fs.readFileSync(path.join(DIR, "framework.js"), "utf8");

function page(file, url = ORIGIN + "/" + file) {
  const html = fs.readFileSync(path.join(DIR, file), "utf8").replace(/<script src="framework.js"><\/script>/, "");
  const dom = new JSDOM(html, { url, runScripts: "outside-only", pretendToBeVisual: true });
  dom.window.eval(FRAMEWORK);
  return dom.window;
}

const CREDS = { loginEmail: "student@example.com", loginUsername: "student42", password: "S3cret-Example-Pass!" };

test("detects sign-in, create-account and two-step forms", () => {
  assert.equal(L.detect(page("signin.html").document).kind, "login");
  assert.equal(L.detect(page("signup.html").document).kind, "signup");
  assert.equal(L.detect(page("two-step.html").document).kind, "username");
  const d = L.detect(page("signin.html", ORIGIN + "/signin.html?next=/apply#x").document);
  assert.equal(d.origin, ORIGIN);
  assert.equal(d.url, ORIGIN + "/signin.html", "no query or fragment");
});

test("a job page or application form is not a sign-in form", () => {
  for (const f of ["greenhouse.html", "lever.html", "workday.html", "naukri.html"]) {
    const html = fs.readFileSync(path.join(__dirname, "fixtures", f), "utf8");
    const w = new JSDOM(html, { url: "https://jobs.example.com/x" }).window;
    assert.equal(L.detect(w.document).kind, null, f);
  }
});

test("fills the saved login so a React-style form registers it, and doesn't submit", () => {
  const w = page("signin.html");
  const r = L.fillLogin(w.document, CREDS, ORIGIN);
  assert.deepEqual(r, { ok: true, username: true, password: true, reason: null });
  assert.equal(w.fixtureState.email, CREDS.loginEmail, "email box gets the email");
  assert.equal(w.fixtureState.password, CREDS.password, "framework saw the password");
  assert.equal(w.document.querySelector("input[name=q]").value, "", "search box untouched");
  assert.equal(w.fixtureSubmitted, false, "never submits");
  assert.ok(!JSON.stringify(r).includes(CREDS.password), "result has no password");
});

test("a plain `input.value =` would not register (the fixture really is React-like)", () => {
  const w = page("signin.html");
  const el = w.document.getElementById("password");
  el.value = "typed-by-script";
  el.dispatchEvent(new w.Event("input", { bubbles: true }));
  assert.equal(w.fixtureState.password, "");
});

test("a username box gets the username, falling back to the email", () => {
  const w = page("two-step.html");
  assert.equal(L.fillLogin(w.document, CREDS, ORIGIN).username, true);
  assert.equal(w.fixtureState.username, "student42");
  const w2 = page("two-step.html");
  L.fillLogin(w2.document, { loginEmail: "a@b.co", loginUsername: "", password: "" }, ORIGIN);
  assert.equal(w2.fixtureState.username, "a@b.co");
});

test("refuses when the tab is on another site", () => {
  const w = page("signin.html", "https://evil.example/signin.html");
  assert.deepEqual(L.fillLogin(w.document, CREDS, ORIGIN), { ok: false, reason: "navigated" });
  assert.equal(w.document.getElementById("password").value, "");
  assert.equal(L.readSignup(w.document, ORIGIN).ok, false);
  assert.equal(L.fillNewPassword(w.document, "x", ORIGIN).ok, false);
});

test("auto-fill mode leaves boxes the student already typed in", () => {
  const w = page("signin.html");
  const email = w.document.getElementById("email");
  email.value = "typed@example.com";
  const r = L.fillLogin(w.document, CREDS, ORIGIN, { onlyEmpty: true });
  assert.equal(r.username, false);
  assert.equal(r.password, true);
  assert.equal(email.value, "typed@example.com");
});

test("create account: reads the typed email and length rules, fills both password boxes only", () => {
  const w = page("signup.html");
  const email = w.document.getElementById("email");
  Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, "value").set.call(email, "new@student.test");
  const rules = L.readSignup(w.document, ORIGIN);
  assert.deepEqual(rules, { ok: true, username: "new@student.test", maxLength: 16, minLength: 0, fields: 2 });
  const len = L.lengthFor(rules);
  assert.equal(len, 16);
  const pw = L.generatePassword(len, webcrypto);
  const r = L.fillNewPassword(w.document, pw, ORIGIN);
  assert.deepEqual(r, { ok: true, count: 2, reason: null });
  assert.equal(w.fixtureState.password, pw);
  assert.equal(w.fixtureState.confirmPassword, pw);
  assert.equal(w.fixtureState.firstName, "", "other fields untouched");
  assert.equal(w.fixtureSubmitted, false);
});

test("generated passwords: length, every character class, no repeats", () => {
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    const p = L.generatePassword(20, webcrypto);
    assert.equal(p.length, 20);
    assert.match(p, /[a-z]/);
    assert.match(p, /[A-Z]/);
    assert.match(p, /[2-9]/);
    assert.match(p, /[!@#$%*\-_+?]/);
    assert.doesNotMatch(p, /[lIO01]/, "no look-alikes");
    seen.add(p);
  }
  assert.equal(seen.size, 200);
  assert.equal(L.generatePassword(4, webcrypto).length, 8, "never shorter than 8");
  assert.throws(() => L.generatePassword(20, {}), /secure random/);
});

test("waits for a sign-in form a single-page portal renders late", async () => {
  const html = fs.readFileSync(path.join(DIR, "spa.html"), "utf8");
  const w = new JSDOM(html, { url: ORIGIN + "/spa.html", runScripts: "dangerously" }).window;
  assert.equal(L.detect(w.document).kind, null);
  const r = await L.waitForForm(w.document, 3000);
  assert.equal(r.kind, "login");
  const none = await L.waitForForm(new JSDOM("<p>hi</p>", { url: ORIGIN }).window.document, 50);
  assert.equal(none.kind, null);
});
