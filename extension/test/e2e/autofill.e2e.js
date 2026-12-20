/*
 * End-to-end check of saved-login autofill: the real background.js (in a sandbox with a stubbed
 * `chrome`), a running JobTracker server, and the fixture pages in test/fixtures/login served
 * over HTTP. Not part of `npm test`. It writes to the account: it creates a "Fixture Careers"
 * portal for the fixture site and deletes it at the end (JT_KEEP=1 keeps it).
 *
 *   python3 -m http.server 8765 --bind 127.0.0.1 --directory test/fixtures/login
 *   JT_EMAIL=you@example.com JT_PASSWORD=... node test/e2e/autofill.e2e.js
 *
 * Env: JT_SERVER (default http://localhost:3100), JT_FIXTURE (default http://127.0.0.1:8765).
 * Passwords are compared, never printed.
 */
"use strict";

const { JSDOM } = require("jsdom");
const { bootWorker } = require("../helpers/worker.js");

const server = process.env.JT_SERVER || "http://localhost:3100";
const fixture = process.env.JT_FIXTURE || "http://127.0.0.1:8765";
if (!process.env.JT_EMAIL || !process.env.JT_PASSWORD) {
  console.error("Set JT_EMAIL and JT_PASSWORD.");
  process.exit(2);
}

function check(cond, msg) {
  if (!cond) throw new Error("FAILED: " + msg);
  console.log("  ok -", msg);
}

async function api(token, path, init = {}) {
  const res = await fetch(server + "/api/v1" + path, {
    ...init,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}), ...(init.headers || {}) },
  });
  return { status: res.status, headers: res.headers, body: await res.json().catch(() => ({})) };
}

async function page(file, query = "") {
  const [html, framework] = await Promise.all([
    fetch(fixture + "/" + file).then((r) => r.text()),
    fetch(fixture + "/framework.js").then((r) => r.text()),
  ]);
  const w = new JSDOM(html.replace(/<script src="framework.js"><\/script>/, ""), {
    url: fixture + "/" + file + query,
    runScripts: "outside-only",
    pretendToBeVisual: true,
  }).window;
  w.eval(framework);
  return w;
}

const setNative = (w, el, v) => Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, "value").set.call(el, v);

async function main() {
  console.log("Server", server, "fixture", fixture);
  const login = await api(null, "/auth/login", { method: "POST", body: JSON.stringify({ email: process.env.JT_EMAIL, password: process.env.JT_PASSWORD }) });
  check(login.status === 200 && login.body.token, "signed in");
  const token = login.body.token;
  const fixtureHost = new URL(fixture).host;

  // Start clean: remove a fixture portal left by an earlier run.
  const before = await api(token, "/portals");
  for (const p of before.body.portals.filter((p) => [p.url, p.login_origin].some((u) => u && u.includes(fixtureHost)))) {
    await api(token, "/portals/" + p.id, { method: "DELETE" });
  }

  const bg = bootWorker({ fetch, store: { server, token } });
  const signinUrl = fixture + "/signin.html";

  const none = await api(token, "/portals/autofill", { method: "POST", body: JSON.stringify({ url: signinUrl, check: true }) });
  check(none.status === 200 && none.body.found === false, "no saved login for the fixture site yet");
  check(none.headers.get("cache-control").includes("no-store"), "Cache-Control: no-store");

  // 1. Create account: generate, save, fill.
  const signup = await page("signup.html", "?ref=e2e");
  setNative(signup, signup.document.getElementById("email"), "fixture-student@example.test");
  bg.openTab(1, signup.location.href, signup);
  const gen = await bg.send({ type: "jt:generate-password", tabId: 1, url: signup.location.href, name: "Fixture Careers" });
  check(gen.ok && gen.saved && gen.created && gen.count === 2, "Generate and save password: saved to a new portal, both boxes filled");
  const generated = signup.fixtureState.password;
  check(generated && generated.length === 16 && signup.fixtureState.confirmPassword === generated, "form state has the same 16-character password twice");
  check(!signup.fixtureSubmitted, "create-account form not submitted");

  const again = await bg.send({ type: "jt:generate-password", tabId: 1, url: signup.location.href });
  check(again.ok === false && again.code === "has_password", "a second generate asks before replacing the saved password");

  // 2. The portals list shows the saved login, never the password.
  const list = await api(token, "/portals");
  const portal = list.body.portals.find((p) => p.id === gen.portal.id);
  check(portal && portal.has_password && portal.login_email === "fixture-student@example.test", "portal list: has_password and the login email");
  check(portal.login_origin === fixture, "portal list: sign-in site recorded");
  check(!JSON.stringify(list.body).includes(generated) && !JSON.stringify(list.body).includes("ciphertext"), "portal list carries no password");

  // 3. Sign in: fill from the vault.
  const signin = await page("signin.html", "?next=/apply&session=abc");
  bg.openTab(2, signin.location.href, signin);
  const fill = await bg.send({ type: "jt:fill-login", tabId: 2, url: signin.location.href });
  check(fill.ok && fill.username && fill.password, "Fill saved login: username and password filled");
  check(signin.fixtureState.email === "fixture-student@example.test", "React-style form registered the email");
  check(signin.fixtureState.password === generated, "React-style form registered the saved password");
  check(!signin.fixtureSubmitted, "sign-in form not submitted");
  check(signin.document.querySelector("input[name=q]").value === "", "site search box untouched");

  // 4. Only this site's login, ever.
  for (const other of ["http://localhost:" + new URL(fixture).port + "/signin.html", "https://example.com/login", "https://evil.example/" + fixtureHost]) {
    const r = await api(token, "/portals/autofill", { method: "POST", body: JSON.stringify({ url: other }) });
    check(r.status === 200 && r.body.found === false && !("password" in r.body), "no login for " + other);
  }
  const http = await api(token, "/portals/autofill", { method: "POST", body: JSON.stringify({ url: "http://example.com/login" }) });
  check(http.status === 400, "plain-http pages (other than this computer) are refused");

  // 5. Agent keys can't use it; neither can no token.
  const agent = await api(null, "/portals/autofill", { method: "POST", body: JSON.stringify({ url: signinUrl }), headers: { Authorization: "Bearer jt_" + "x".repeat(43) } });
  check(agent.status === 401, "an AI agent key is refused");
  const anon = await api(null, "/portals/autofill", { method: "POST", body: JSON.stringify({ url: signinUrl }) });
  check(anon.status === 401, "no token is refused");

  // 6. The password went nowhere else in the extension.
  const everything = JSON.stringify(bg.store) + bg.logs.join("\n") + JSON.stringify([gen, again, fill]);
  check(!everything.includes(generated), "password not in chrome.storage, worker logs or popup replies");
  const hops = bg.scriptCalls.filter((c) => JSON.stringify(c.args || "").includes(generated));
  check(hops.length === 2, "exactly two worker → page hops carried it (fill on create, fill on sign-in)");

  if (process.env.JT_KEEP !== "1") {
    const del = await api(token, "/portals/" + gen.portal.id, { method: "DELETE" });
    check(del.status === 200, "removed the fixture portal");
  }
  console.log("All autofill checks passed.");
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
