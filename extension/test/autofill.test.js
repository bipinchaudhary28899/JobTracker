// Saved-login autofill through the real background worker, with a fake JobTracker server and
// jsdom tabs: the password goes server → worker → page form and nowhere else.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");
const { bootWorker } = require("./helpers/worker.js");

const SERVER = "http://localhost:3100";
const SITE = "https://careers.fixture.test";
const PASSWORD = "Fixture-Saved-Pass-9!";
const DIR = path.join(__dirname, "fixtures", "login");
const FRAMEWORK = fs.readFileSync(path.join(DIR, "framework.js"), "utf8");

function page(file, url) {
  const html = fs.readFileSync(path.join(DIR, file), "utf8").replace(/<script src="framework.js"><\/script>/, "");
  const w = new JSDOM(html, { url, runScripts: "outside-only", pretendToBeVisual: true }).window;
  w.eval(FRAMEWORK);
  return w;
}

function fakeServer({ conflict = false } = {}) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ url, method: init.method || "GET", body, auth: init.headers && init.headers.Authorization });
    const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });
    if (url === SERVER + "/api/v1/portals/autofill") {
      const onSite = body && new URL(body.url).origin === SITE;
      if (!onSite) return json({ found: false, suggestedName: "Example" });
      const base = { found: true, portal: { id: "p1", name: "Fixture Careers" }, loginEmail: "student@example.com", loginUsername: null, hasPassword: true };
      return json(body.check ? base : { ...base, password: PASSWORD });
    }
    if (url === SERVER + "/api/v1/portals/autofill/save") {
      if (conflict && !body.replace) return json({ error: "Fixture Careers already has a saved password.", code: "has_password" }, 409);
      return json({ ok: true, portal: { id: "p2", name: body.name || "Fixture" }, created: true });
    }
    return json({ error: "nope" }, 404);
  };
  return { fetch, calls };
}

function boot(server, extra = {}) {
  return bootWorker({ fetch: server.fetch, store: { server: SERVER, token: "tkn", ...extra.store }, granted: extra.granted });
}

/** No password anywhere it must not be: storage, logs, what the popup gets back. */
function assertNoLeak(bg, response, secret) {
  assert.ok(!JSON.stringify(bg.store).includes(secret), "not in chrome.storage");
  assert.ok(!bg.logs.join("\n").includes(secret), "not in logs");
  assert.ok(!JSON.stringify(response || {}).includes(secret), "not in the reply to the popup");
}

test("Fill saved login: fills the form, the popup never sees the password", async () => {
  const server = fakeServer();
  const bg = boot(server);
  const w = page("signin.html", SITE + "/signin.html?next=/apply&token=abc#top");
  bg.openTab(7, w.location.href, w);

  const r = await bg.send({ type: "jt:fill-login", tabId: 7, url: w.location.href });
  assert.deepEqual(r, { ok: true, portal: { id: "p1", name: "Fixture Careers" }, username: true, password: true });
  assert.equal(w.fixtureState.email, "student@example.com");
  assert.equal(w.fixtureState.password, PASSWORD);
  assert.equal(w.fixtureSubmitted, false, "not submitted");

  const ask = server.calls.find((c) => c.url.endsWith("/portals/autofill"));
  assert.deepEqual(ask.body, { url: SITE + "/signin.html" }, "origin and path only: no query, no fragment");
  assert.equal(ask.auth, "Bearer tkn");
  const hops = bg.scriptCalls.filter((c) => JSON.stringify(c.args || "").includes(PASSWORD));
  assert.equal(hops.length, 1, "exactly one worker → page hop carries the password");
  assertNoLeak(bg, r, PASSWORD);
});

test("only the extension's own popup can ask; a tab can't", async () => {
  const server = fakeServer();
  const bg = boot(server);
  const w = page("signin.html", SITE + "/signin.html");
  bg.openTab(1, w.location.href, w);
  const r = await bg.send({ type: "jt:fill-login", tabId: 1, url: w.location.href }, { id: "jt-test-extension", tab: { id: 1 } });
  assert.equal(r, undefined);
  const r2 = await bg.send({ type: "jt:fill-login", tabId: 1, url: w.location.href }, { id: "some-other-extension" });
  assert.equal(r2, undefined);
  assert.equal(server.calls.length, 0);
});

test("no saved login for the site: nothing is filled", async () => {
  const server = fakeServer();
  const bg = boot(server);
  const w = page("signin.html", "https://other.example/signin.html");
  bg.openTab(1, w.location.href, w);
  const r = await bg.send({ type: "jt:fill-login", tabId: 1, url: w.location.href });
  assert.equal(r.ok, false);
  assert.equal(r.notFound, true);
  assert.equal(w.document.getElementById("password").value, "");
});

test("the tab moved to another site before the fill: refused", async () => {
  const server = fakeServer();
  const bg = boot(server);
  const w = page("signin.html", "https://evil.example/signin.html");
  bg.openTab(1, SITE + "/signin.html", w); // the popup saw SITE, the page is now elsewhere
  const r = await bg.send({ type: "jt:fill-login", tabId: 1, url: SITE + "/signin.html" });
  assert.equal(r.ok, false);
  assert.match(r.error, /moved/);
  assert.equal(w.document.getElementById("password").value, "");
  assert.equal(w.document.getElementById("email").value, "");
});

test("Generate and save password: same password saved and in both boxes, never returned", async () => {
  const server = fakeServer();
  const bg = boot(server);
  const w = page("signup.html", SITE + "/signup.html?ref=x");
  const email = w.document.getElementById("email");
  Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, "value").set.call(email, "new@student.test");
  bg.openTab(3, w.location.href, w);

  const r = await bg.send({ type: "jt:generate-password", tabId: 3, url: w.location.href, name: "Fixture Careers" });
  assert.equal(r.ok, true);
  assert.equal(r.count, 2);
  assert.equal(r.usernameSaved, true);
  const save = server.calls.find((c) => c.url.endsWith("/autofill/save"));
  const pw = save.body.password;
  assert.equal(pw.length, 16, "fits the form's maxlength");
  assert.equal(save.body.url, SITE + "/signup.html");
  assert.equal(save.body.username, "new@student.test");
  assert.equal(save.body.replace, false);
  assert.equal(w.fixtureState.password, pw);
  assert.equal(w.fixtureState.confirmPassword, pw);
  assert.equal(w.fixtureSubmitted, false);
  assertNoLeak(bg, r, pw);
});

test("Generate refuses to replace a saved password unless asked", async () => {
  const server = fakeServer({ conflict: true });
  const bg = boot(server);
  const w = page("signup.html", SITE + "/signup.html");
  bg.openTab(3, w.location.href, w);
  const r = await bg.send({ type: "jt:generate-password", tabId: 3, url: w.location.href });
  assert.equal(r.ok, false);
  assert.equal(r.code, "has_password");
  assert.equal(w.document.getElementById("pw1").value, "", "nothing filled when not saved");
  const r2 = await bg.send({ type: "jt:generate-password", tabId: 3, url: w.location.href, replace: true });
  assert.equal(r2.ok, true);
});

test("auto-fill: off by default, on only for a site turned on and granted, once per page", async () => {
  const settle = () => new Promise((r) => setTimeout(r, 30));
  // Off: a sign-in page loads, nothing happens.
  let server = fakeServer();
  let bg = boot(server, { granted: new Set([SITE]) });
  let w = page("signin.html", SITE + "/signin.html");
  bg.openTab(1, w.location.href, w);
  await bg.loaded(1);
  await settle();
  assert.equal(server.calls.length, 0);
  assert.equal(bg.scriptCalls.length, 0);

  // Turned on but Chrome access not granted: nothing (Chrome wouldn't even give the address).
  server = fakeServer();
  bg = boot(server, { store: { autofillSites: [SITE] }, granted: new Set() });
  w = page("signin.html", SITE + "/signin.html");
  bg.openTab(1, w.location.href, w);
  await bg.loaded(1);
  await settle();
  assert.equal(server.calls.length, 0);

  // On and granted: fills empty boxes once.
  server = fakeServer();
  bg = boot(server, { store: { autofillSites: [SITE] }, granted: new Set([SITE]) });
  w = page("signin.html", SITE + "/signin.html");
  bg.openTab(1, w.location.href, w);
  await bg.loaded(1);
  await settle();
  assert.equal(w.fixtureState.password, PASSWORD);
  assert.equal(w.fixtureSubmitted, false);
  await bg.loaded(1);
  await settle();
  assert.equal(server.calls.filter((c) => c.url.endsWith("/portals/autofill")).length, 1, "once per page");
  assertNoLeak(bg, null, PASSWORD);
});

test("auto-fill never runs on a create-account page", async () => {
  const server = fakeServer();
  const bg = boot(server, { store: { autofillSites: [SITE] }, granted: new Set([SITE]) });
  const w = page("signup.html", SITE + "/signup.html");
  bg.openTab(1, w.location.href, w);
  await bg.loaded(1);
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(server.calls.length, 0);
});
