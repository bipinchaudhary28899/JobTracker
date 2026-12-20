// Runs the real background.js in a vm sandbox with a fake `chrome`, where each tab is a jsdom
// window and chrome.scripting.executeScript runs the given file/function inside that window.
// Used by test/autofill.test.js (fake server) and test/e2e/autofill.e2e.js (real server).
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { webcrypto } = require("node:crypto");

const ROOT = path.join(__dirname, "..", "..");
const EXTENSION_ID = "jt-test-extension";

function event() {
  const fns = [];
  return { addListener: (fn) => fns.push(fn), fns, fire: (...a) => Promise.all(fns.map((f) => f(...a))) };
}

/**
 * opts.fetch      fetch to use (fake or real)
 * opts.store      initial chrome.storage.local contents (server, token, …)
 * opts.granted    Set of origins ("https://x.test") the extension has host access to
 */
function bootWorker(opts) {
  const store = structuredClone(opts.store || {});
  const granted = opts.granted || new Set();
  const tabs = new Map(); // id → { id, url, window }
  const logs = [];
  const scriptCalls = []; // every chrome.scripting call: { tabId, files, args }
  const ev = {
    onActivated: event(), onUpdated: event(), onRemovedTab: event(), onInstalled: event(), onStartup: event(),
    onPermRemoved: event(), onChanged: event(), onMessage: event(),
  };
  const pick = (keys) => {
    const list = keys == null ? Object.keys(store) : Array.isArray(keys) ? keys : [keys];
    return Object.fromEntries(list.filter((k) => k in store).map((k) => [k, structuredClone(store[k])]));
  };
  const chrome = {
    runtime: { id: EXTENSION_ID, onInstalled: ev.onInstalled, onStartup: ev.onStartup, onMessage: ev.onMessage },
    storage: {
      local: {
        get: async (k) => pick(k),
        set: async (o) => {
          const changes = {};
          for (const [k, v] of Object.entries(o)) {
            changes[k] = { oldValue: store[k], newValue: v };
            store[k] = structuredClone(v);
          }
          await ev.onChanged.fire(changes, "local");
        },
        remove: async (keys) => {
          for (const k of [].concat(keys)) delete store[k];
        },
      },
      onChanged: ev.onChanged,
    },
    tabs: {
      onActivated: ev.onActivated,
      onUpdated: ev.onUpdated,
      onRemoved: ev.onRemovedTab,
      get: async (id) => {
        const t = tabs.get(id);
        if (!t) throw new Error("no tab");
        return { id, url: t.url };
      },
      query: async () => [...tabs.values()].map((t) => ({ id: t.id, url: t.url })),
    },
    action: {
      setBadgeText: async () => {},
      setTitle: async () => {},
      setBadgeBackgroundColor: async () => {},
      setBadgeTextColor: async () => {},
    },
    permissions: {
      contains: async (q) => (q.permissions ? false : (q.origins || []).every((o) => granted.has(o.replace(/\/\*$/, "")))),
      onRemoved: ev.onPermRemoved,
    },
    scripting: {
      executeScript: async ({ target, files, func, args }) => {
        const t = tabs.get(target.tabId);
        if (!t) throw new Error("no tab");
        scriptCalls.push({ tabId: target.tabId, files: files || null, args: args ? structuredClone(args) : null });
        if (files) {
          for (const f of files) t.window.eval(fs.readFileSync(path.join(ROOT, f), "utf8"));
          return [{ result: undefined }];
        }
        const fn = t.window.eval("(" + func.toString() + ")");
        const result = await fn.apply(null, args || []);
        return [{ result: result === undefined ? undefined : JSON.parse(JSON.stringify(result)) }];
      },
    },
  };
  const capture = (level) => (...a) => logs.push(level + ": " + a.map((x) => (x instanceof Error ? x.stack : typeof x === "string" ? x : JSON.stringify(x))).join(" "));
  const sandbox = {
    chrome, fetch: opts.fetch, Response, URL, AbortController, setTimeout, clearTimeout, structuredClone,
    crypto: webcrypto,
    console: { log: capture("log"), info: capture("info"), warn: capture("warn"), error: capture("error"), debug: capture("debug") },
  };
  sandbox.self = sandbox;
  sandbox.importScripts = (...files) => files.forEach((f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), sandbox, { filename: f }));
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "background.js"), "utf8"), sandbox, { filename: "background.js" });

  return {
    store, tabs, logs, scriptCalls, ev, granted,
    openTab(id, url, window) {
      tabs.set(id, { id, url, window });
    },
    /** Fires tabs.onUpdated the way Chrome does once a page has loaded. */
    async loaded(id) {
      const t = tabs.get(id);
      const tab = granted.has(new URL(t.url).origin) ? { id, url: t.url } : { id };
      await ev.onUpdated.fire(id, { status: "complete" }, tab);
    },
    /** chrome.runtime.sendMessage from the popup (or, with `sender`, from somewhere else). */
    send(msg, sender = { id: EXTENSION_ID }) {
      // Chrome serializes messages both ways; so does this.
      return new Promise((resolve) => {
        const reply = (r) => resolve(r === undefined ? undefined : JSON.parse(JSON.stringify(r)));
        let async = false;
        for (const fn of ev.onMessage.fns) if (fn(JSON.parse(JSON.stringify(msg)), sender, reply) === true) async = true;
        if (!async) resolve(undefined);
      });
    },
  };
}

module.exports = { bootWorker, EXTENSION_ID };
