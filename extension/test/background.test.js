// Runs background.js in a sandbox with a fake `chrome` and `fetch`, to check the opt-in
// auto-detect: silent while off, badge only on your portals, one visit per portal per day,
// and page addresses never leave the extension.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const SERVER = "http://localhost:3100";
const PORTALS = [
  { id: "p-naukri", name: "Naukri", url: "https://www.naukri.com/" },
  { id: "p-linkedin", name: "LinkedIn Jobs", url: "https://www.linkedin.com/jobs/" },
];

function event() {
  const fns = [];
  return { addListener: (fn) => fns.push(fn), fire: (...a) => Promise.all(fns.map((f) => f(...a))), fns };
}

function boot({ settings, token = "tkn", tabsGranted = true, failVisits = false } = {}) {
  const store = {
    server: SERVER,
    user: { id: "u1", name: "Test", timezone: "Asia/Kolkata" },
    portals: { at: Date.now(), items: PORTALS },
  };
  if (token) store.token = token;
  if (settings) store.settings = settings;
  const tabs = new Map();
  const badges = new Map();
  const fetches = [];
  const calls = { tabsGet: 0 };
  const ev = {
    onActivated: event(), onUpdated: event(), onInstalled: event(), onStartup: event(),
    onRemoved: event(), onChanged: event(), onMessage: event(),
  };
  const chrome = {
    storage: {
      local: {
        get: async (keys) => {
          const list = Array.isArray(keys) ? keys : [keys];
          return Object.fromEntries(list.filter((k) => k in store).map((k) => [k, structuredClone(store[k])]));
        },
        set: async (o) => {
          const changes = {};
          for (const [k, v] of Object.entries(o)) {
            changes[k] = { oldValue: store[k], newValue: v };
            store[k] = structuredClone(v);
          }
          await ev.onChanged.fire(changes, "local");
        },
        remove: async (keys) => {
          const changes = {};
          for (const k of [].concat(keys)) {
            changes[k] = { oldValue: store[k] };
            delete store[k];
          }
          await ev.onChanged.fire(changes, "local");
        },
      },
      onChanged: ev.onChanged,
    },
    tabs: {
      onActivated: ev.onActivated,
      onUpdated: ev.onUpdated,
      get: async (id) => {
        calls.tabsGet++;
        const t = tabs.get(id);
        if (!t) throw new Error("no tab");
        return tabsGranted ? { ...t } : { id: t.id };
      },
      query: async () => [...tabs.values()].map((t) => (tabsGranted ? { ...t } : { id: t.id, active: t.active })),
    },
    action: {
      setBadgeText: async ({ tabId, text }) => void badges.set(tabId, { ...(badges.get(tabId) || {}), text }),
      setTitle: async ({ tabId, title }) => void badges.set(tabId, { ...(badges.get(tabId) || {}), title }),
      setBadgeBackgroundColor: async () => {},
      setBadgeTextColor: async () => {},
    },
    permissions: {
      contains: async (q) => (q.permissions ? tabsGranted : true),
      onRemoved: ev.onRemoved,
    },
    runtime: { id: "jt-ext", onInstalled: ev.onInstalled, onStartup: ev.onStartup, onMessage: ev.onMessage },
  };
  const fakeFetch = async (url, init = {}) => {
    fetches.push({ url, method: init.method || "GET", body: init.body || "" });
    if (/\/visit$/.test(url)) {
      if (failVisits) return new Response(JSON.stringify({ error: "down" }), { status: 500 });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
    if (/\/portals$/.test(url)) return new Response(JSON.stringify({ portals: PORTALS }), { status: 200 });
    return new Response("{}", { status: 404 });
  };
  const sandbox = {
    chrome, fetch: fakeFetch, Response, URL, AbortController, setTimeout, clearTimeout, console, structuredClone,
  };
  sandbox.self = sandbox;
  sandbox.importScripts = (...files) => files.forEach((f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), sandbox, { filename: f }));
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "background.js"), "utf8"), sandbox, { filename: "background.js" });

  const settle = () => new Promise((r) => setTimeout(r, 30));
  return {
    store, badges, fetches, calls, ev,
    async visit(id, url) {
      tabs.set(id, { id, url, active: true });
      await ev.onUpdated.fire(id, { url }, tabsGranted ? { id, url } : { id });
      await settle();
    },
    async activate(id) {
      await ev.onActivated.fire({ tabId: id });
      await settle();
    },
  };
}

test("listeners are registered at the top level (MV3)", () => {
  const bg = boot();
  assert.equal(bg.ev.onActivated.fns.length, 1);
  assert.equal(bg.ev.onUpdated.fns.length, 1);
  assert.equal(bg.ev.onRemoved.fns.length, 1);
  assert.equal(bg.ev.onMessage.fns.length, 1, "popup requests (saved-login fill)");
});

test("off by default: tab events do nothing at all", async () => {
  const bg = boot(); // no settings saved yet → defaults (off)
  await bg.visit(1, "https://www.naukri.com/job-listings-x-123");
  await bg.activate(1);
  assert.equal(bg.badges.size, 0, "no badge");
  assert.equal(bg.fetches.length, 0, "no requests");
  assert.equal(bg.calls.tabsGet, 0, "never even looks the tab up");
});

test("on, but Chrome didn't grant tabs: still nothing", async () => {
  const bg = boot({ settings: { autoDetect: true, autoLog: true }, tabsGranted: false });
  await bg.visit(1, "https://www.naukri.com/");
  assert.equal(bg.badges.size, 0);
  assert.equal(bg.fetches.length, 0);
});

test("on but signed out: nothing", async () => {
  const bg = boot({ settings: { autoDetect: true, autoLog: true }, token: null });
  await bg.visit(1, "https://www.naukri.com/");
  assert.equal(bg.badges.size, 0);
  assert.equal(bg.fetches.length, 0);
});

test("highlight only: badge on portals, cleared elsewhere, nothing sent", async () => {
  const bg = boot({ settings: { autoDetect: true, autoLog: false } });
  await bg.visit(1, "https://www.naukri.com/job-listings-java-developer-123?src=x");
  assert.equal(bg.badges.get(1).text, "●");
  assert.match(bg.badges.get(1).title, /Naukri is one of your career portals/);
  await bg.visit(1, "https://example.com/private/page?secret=1");
  assert.equal(bg.badges.get(1).text, "");
  await bg.visit(2, "https://www.linkedin.com/feed/");
  assert.equal(bg.badges.get(2).text, "", "LinkedIn feed is not the jobs portal");
  assert.equal(bg.fetches.length, 0, "fresh portal cache, no visit logging: no requests");
});

test("auto-log: one visit per portal per day, and only the portal id is sent", async () => {
  const bg = boot({ settings: { autoDetect: true, autoLog: true } });
  const pages = [
    "https://www.naukri.com/job-listings-a-1",
    "https://www.naukri.com/job-listings-b-2?sid=abc",
    "https://www.linkedin.com/jobs/view/123/",
    "https://www.naukri.com/",
  ];
  // A burst of events, including two at once for the same portal.
  await Promise.all([bg.visit(1, pages[0]), bg.visit(2, pages[1])]);
  await bg.visit(3, pages[2]);
  await bg.visit(1, pages[3]);
  await bg.activate(2);
  const posts = bg.fetches.filter((f) => f.method === "POST");
  assert.deepEqual(
    posts.map((f) => f.url).sort(),
    [SERVER + "/api/v1/portals/p-linkedin/visit", SERVER + "/api/v1/portals/p-naukri/visit"],
  );
  assert.deepEqual([...bg.store.visitLog.ids].sort(), ["p-linkedin", "p-naukri"]);
  assert.match(bg.store.visitLog.day, /^\d{4}-\d{2}-\d{2}$/);
  for (const f of bg.fetches) {
    for (const p of pages) {
      assert.ok(!f.url.includes(p) && !String(f.body).includes(p), "page address never sent");
    }
    assert.ok(!/naukri\.com|linkedin\.com/.test(f.url + f.body), "no browsed host in any request");
  }
  assert.ok(!JSON.stringify(bg.store).includes("job-listings"), "page addresses are not stored");

  // A new day logs again.
  bg.store.visitLog.day = "2000-01-01";
  await bg.visit(1, pages[0]);
  assert.equal(bg.fetches.filter((f) => f.method === "POST").length, 3);
});

test("a failed visit log is not marked as done, and is not retried in a loop", async () => {
  const bg = boot({ settings: { autoDetect: true, autoLog: true }, failVisits: true });
  await bg.visit(1, "https://www.naukri.com/");
  await bg.visit(1, "https://www.naukri.com/job-listings-a-1");
  assert.equal(bg.fetches.filter((f) => f.method === "POST").length, 1, "backs off after a failure");
  assert.deepEqual(bg.store.visitLog.ids, []);
});

test("turning it off or removing the permission clears badges", async () => {
  const bg = boot({ settings: { autoDetect: true, autoLog: false } });
  await bg.visit(1, "https://www.naukri.com/");
  assert.equal(bg.badges.get(1).text, "●");
  await bg.ev.onRemoved.fire({ permissions: ["tabs"] });
  await new Promise((r) => setTimeout(r, 30));
  assert.deepEqual(bg.store.settings, { autoDetect: false, autoLog: false });
  assert.equal(bg.badges.get(1).text, "");
});
