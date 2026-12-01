/*
 * End-to-end check of the real popup (popup.html + popup.js + lib/*) in jsdom, against a running
 * JobTracker server, with a stubbed `chrome` API. Not part of `npm test`.
 *
 *   JT_EMAIL=you@example.com JT_PASSWORD=... node test/e2e/popup.e2e.js [fixture.html] [page-url]
 *
 * Dry run by default: GET requests go to the server, but POSTs (save, log visit) are answered
 * locally and printed, so nothing is written. Pass JT_WRITE=1 to send them for real.
 * Env: JT_SERVER (default http://localhost:3100), JT_EXPECT_DUPLICATE=1 to require the warning.
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const ROOT = path.join(__dirname, "..", "..");
const fixture = process.argv[2] || "naukri.html";
const pageUrl =
  process.argv[3] ||
  "https://www.naukri.com/job-listings-java-developer-vertex-infotech-chennai-3-to-6-years-251125500123?src=jobsearchDesk&sid=1";
const server = process.env.JT_SERVER || "http://localhost:3100";
const WRITE = process.env.JT_WRITE === "1";

if (!process.env.JT_EMAIL || !process.env.JT_PASSWORD) {
  console.error("Set JT_EMAIL and JT_PASSWORD.");
  process.exit(2);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fn()) return;
    await sleep(50);
  }
  throw new Error("Timed out waiting for " + what);
}
function check(cond, msg) {
  if (!cond) throw new Error("FAILED: " + msg);
  console.log("  ok -", msg);
}

// The job page, read the same way chrome.scripting does: inject lib/extract.js, then call it.
const page = new JSDOM(fs.readFileSync(path.join(ROOT, "test", "fixtures", fixture), "utf8"), { url: pageUrl, runScripts: "outside-only" });
const extractSrc = fs.readFileSync(path.join(ROOT, "lib", "extract.js"), "utf8");

const store = {};
const requests = [];
const pick = (keys) => {
  const list = keys == null ? Object.keys(store) : Array.isArray(keys) ? keys : [keys];
  return Object.fromEntries(list.filter((k) => k in store).map((k) => [k, structuredClone(store[k])]));
};
const chromeStub = {
  storage: {
    local: {
      get: async (k) => pick(k),
      set: async (o) => void Object.assign(store, structuredClone(o)),
      remove: async (k) => void [].concat(k).forEach((x) => delete store[x]),
    },
    onChanged: { addListener() {} },
  },
  tabs: {
    query: async () => [{ id: 7, url: pageUrl, title: page.window.document.title }],
    create: async ({ url }) => console.log("  (would open tab)", url),
  },
  scripting: {
    executeScript: async ({ files, func }) => {
      if (files) {
        page.window.eval(extractSrc);
        return [{ result: null }];
      }
      return [{ result: structuredClone(page.window.eval("(" + func.toString() + ")()")) }];
    },
  },
  permissions: { request: async () => true, contains: async () => true },
  runtime: { openOptionsPage() {}, getManifest: () => JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8")) },
};

async function fakeOrRealFetch(url, init = {}) {
  const method = (init.method || "GET").toUpperCase();
  const pathOnly = String(url).replace(server, "");
  requests.push(method + " " + pathOnly);
  if (method === "POST" && !/\/auth\/login$/.test(pathOnly) && !WRITE) {
    console.log("  (dry run) " + method + " " + pathOnly + " body:", init.body);
    if (/\/applications$/.test(pathOnly)) fs.writeFileSync(process.env.JT_BODY_OUT || "/dev/null", init.body);
    return new Response(JSON.stringify({ ok: true, id: "00000000-0000-4000-8000-000000000000" }), { status: 200 });
  }
  return fetch(url, init);
}

(async () => {
  const dom = await JSDOM.fromFile(path.join(ROOT, "popup.html"), {
    runScripts: "dangerously",
    resources: "usable",
    beforeParse(window) {
      window.chrome = chromeStub;
      window.fetch = fakeOrRealFetch;
      window.Response = Response;
      window.AbortController = AbortController;
      window.structuredClone = structuredClone;
      window.close = () => {};
    },
  });
  const { document } = dom.window;
  const $ = (id) => document.getElementById(id);
  await until(() => $("view-signin") && !$("view-signin").hidden, "sign-in view");

  console.log("Sign-in view");
  check($("si-server").value === "http://localhost:3100", "server field defaults to http://localhost:3100");
  $("si-email").value = process.env.JT_EMAIL;
  $("si-password").value = process.env.JT_PASSWORD;
  if (server !== "http://localhost:3100") $("si-server").value = server;
  $("signin-form").requestSubmit();
  await until(() => !$("view-main").hidden, "main view");
  check(!!store.token && !("password" in store) && !JSON.stringify(store).includes(process.env.JT_PASSWORD), "token stored, password not stored");
  check(requests[0] === "GET /api/v1/health" && requests[1] === "POST /api/v1/auth/login", "health check, then login");

  console.log("Signed-in view, " + fixture);
  await until(() => $("f-title").value && $("f-portal").options.length > 1, "form prefill");
  await until(() => $("who-email").textContent.includes("@"), "profile (/me)");
  console.log("  user:", $("who-name").textContent, "|", $("who-email").textContent);
  console.log("  form:", JSON.stringify({
    company: $("f-company").value, title: $("f-title").value, location: $("f-location").value,
    workMode: $("f-workMode").value, employmentType: $("f-employmentType").value, salary: $("f-salary").value,
    portal: $("f-portal").selectedOptions[0].text, url: $("f-url").value, chip: $("source-chip").textContent,
  }));
  check(store.portals && store.portals.items.length > 0, "portal list cached (" + store.portals.items.length + ")");
  check(!$("portal-card").hidden ? $("log-visit").textContent.startsWith("Log a visit to ") : true, "portal card: " + ($("portal-card").hidden ? "hidden (no matching portal)" : $("log-visit").textContent));
  await until(() => requests.includes("GET /api/v1/applications"), "applications fetch");
  await sleep(300);
  const dupShown = !$("dup-warning").hidden;
  console.log("  duplicate warning:", dupShown ? $("dup-warning").textContent : "none");
  if (process.env.JT_EXPECT_DUPLICATE === "1") check(dupShown && $("save-btn").textContent === "Save anyway", "duplicate warning shown, button says Save anyway");
  else check(!dupShown, "no duplicate warning");

  if (!$("portal-card").hidden) {
    $("log-visit").click();
    await until(() => $("log-visit").textContent === "Visit logged", "visit logged");
    check(store.visitLog && store.visitLog.ids.length === 1, "today's visit marker stored (" + store.visitLog.day + ")");
  }

  console.log("Save");
  $("f-notes").value = "Created by the JobTracker extension e2e check; safe to delete.";
  $("job-form").requestSubmit();
  await until(() => !$("view-saved").hidden || !$("save-error").hidden, "save result");
  if (!$("save-error").hidden) throw new Error("Save failed: " + $("save-error").textContent);
  check(!$("view-saved").hidden, "saved view: " + $("saved-summary").textContent + " | " + $("saved-detail").textContent);
  console.log("Requests:", requests.join(", "));
  dom.window.close();
  console.log("PASS");
})().catch((e) => {
  console.error(e.message);
  console.log("Requests:", requests.join(", "));
  process.exit(1);
});
