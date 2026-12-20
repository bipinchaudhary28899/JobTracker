/*
 * JobTracker background worker.
 *
 * It does nothing unless you turn on "Highlight career portals I visit" in Settings, which
 * also asks Chrome for the optional "tabs" permission. Without that permission Chrome
 * doesn't give the extension page addresses at all.
 *
 * When it is on: each time the active tab changes, its address is compared in memory with
 * your own cached portal list. A match puts a dot on the toolbar icon for that tab. The
 * address is never stored or sent. If you also turn on "log one visit per portal per day",
 * the only request made is POST /api/v1/portals/{id}/visit, at most once per portal per day.
 */
importScripts("lib/common.js", "lib/portals.js", "lib/login-form.js");

const JT = self.JobTracker;
const P = self.JobTrackerPortals;
const L = self.JobTrackerLogin;

const BADGE_TEXT = "●";
const DEFAULT_TITLE = "Track this job in JobTracker";
const RETRY_AFTER_FAILURE_MS = 5 * 60 * 1000;

let lastFailureAt = 0;
let logQueue = Promise.resolve();

// ---------------------------------------------------------------- setup

function styleBadge() {
  chrome.action.setBadgeBackgroundColor({ color: "#2BFF88" });
  if (chrome.action.setBadgeTextColor) chrome.action.setBadgeTextColor({ color: "#0A0A0A" });
}

chrome.runtime.onInstalled.addListener(async () => {
  const { settings } = await chrome.storage.local.get("settings");
  if (!settings) await chrome.storage.local.set({ settings: JT.DEFAULT_SETTINGS });
  styleBadge();
});

chrome.runtime.onStartup.addListener(styleBadge);

// ---------------------------------------------------------------- tab events
// Registered at the top level (an MV3 requirement); each handler returns straight away
// while auto-detect is off.

chrome.tabs.onActivated.addListener(({ tabId }) => {
  evaluate(tabId).catch(() => {});
});

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (info.url || info.status === "complete") {
    evaluate(tabId, tab).catch(() => {});
    maybeAutoFill(tabId, tab).catch(() => {});
  }
});

chrome.permissions.onRemoved.addListener(async (removed) => {
  if (removed.permissions && removed.permissions.includes("tabs")) {
    await JT.saveSettings({ autoDetect: false, autoLog: false });
    await clearAllBadges();
  }
  // Taking a site's access away in chrome://extensions also turns off auto-fill there.
  for (const pattern of removed.origins || []) {
    const origin = pattern.replace(/\/\*$/, "");
    if (await JT.autofillOn(origin)) await JT.setAutofill(origin, false);
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.settings) {
    const next = changes.settings.newValue || {};
    if (next.autoDetect) evaluateActiveTabs();
    else clearAllBadges();
  }
  if (changes.token && !changes.token.newValue) clearAllBadges();
});

// ---------------------------------------------------------------- matching

async function isEnabled() {
  const [settings, session] = await Promise.all([JT.getSettings(), JT.getSession()]);
  if (!settings.autoDetect || !session.token) return null;
  const granted = await chrome.permissions.contains({ permissions: ["tabs"] });
  return granted ? settings : null;
}

async function evaluate(tabId, tab) {
  const settings = await isEnabled();
  if (!settings) return;
  if (!tab) tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab) return;
  const url = tab.url || "";
  if (!/^https?:\/\//i.test(url)) return setBadge(tabId, null);

  const portals = await JT.loadPortals().catch(() => JT.cachedPortals());
  const portal = P.findPortal(portals, url);
  await setBadge(tabId, portal);
  if (portal && settings.autoLog) await autoLog(portal, tabId);
}

async function evaluateActiveTabs() {
  const tabs = await chrome.tabs.query({ active: true }).catch(() => []);
  await Promise.all(tabs.map((t) => evaluate(t.id, t).catch(() => {})));
}

// ---------------------------------------------------------------- badge

async function setBadge(tabId, portal, title) {
  try {
    await chrome.action.setBadgeText({ tabId, text: portal ? BADGE_TEXT : "" });
    await chrome.action.setTitle({
      tabId,
      title: title || (portal ? "JobTracker: " + portal.name + " is one of your career portals" : DEFAULT_TITLE),
    });
  } catch {
    // The tab closed meanwhile.
  }
}

async function clearAllBadges() {
  const tabs = await chrome.tabs.query({}).catch(() => []);
  await Promise.all(tabs.map((t) => setBadge(t.id, null)));
}

// ---------------------------------------------------------------- once-a-day visit log

function autoLog(portal, tabId) {
  logQueue = logQueue
    .then(async () => {
      if (Date.now() - lastFailureAt < RETRY_AFTER_FAILURE_MS) return;
      if (await JT.visitedToday(portal.id)) return;
      // Mark first, so a burst of tab events can't log the same portal twice.
      await JT.markVisited(portal.id, true);
      try {
        await JT.api("/portals/" + encodeURIComponent(portal.id) + "/visit", { method: "POST", body: {} });
        await setBadge(tabId, portal, "JobTracker: logged today's visit to " + portal.name);
      } catch (err) {
        lastFailureAt = Date.now();
        await JT.markVisited(portal.id, false);
      }
    })
    .catch(() => {});
  return logQueue;
}

// ---------------------------------------------------------------- saved-login autofill
//
// The popup asks this worker to fill a sign-in form ("Fill saved login") or to make and save a
// password on a create-account form. The password's whole path is: your JobTracker server →
// this worker (one request) → the tab's form (one chrome.scripting call into the extension's
// isolated world). It is never stored, logged, or sent to the popup, and the form is never
// submitted. The injected code refuses to fill if the tab has moved to another site.

const autoFilled = new Map(); // tabId → page already auto-filled, in memory only

function originOf(url) {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) ? u.origin : null;
  } catch {
    return null;
  }
}

/** The page address sent to the server: origin and path, never the query or fragment. */
function pageAddress(url) {
  const u = new URL(url);
  return u.origin + u.pathname;
}

async function inject(tabId, func, args) {
  await chrome.scripting.executeScript({ target: { tabId }, files: ["lib/login-form.js"] });
  const [res] = await chrome.scripting.executeScript({ target: { tabId }, func, args });
  return res && res.result;
}

const MOVED = "This tab moved to another page. Open JobTracker again.";

async function fillSavedLogin(tabId, url, opts = {}) {
  const origin = originOf(url);
  if (!origin) return { ok: false, error: "JobTracker fills logins only on web pages." };
  const login = await JT.api("/portals/autofill", { method: "POST", body: { url: pageAddress(url) } });
  if (!login.found) return { ok: false, notFound: true, error: "No saved login for this site." };
  const portal = login.portal;
  const creds = { loginEmail: login.loginEmail || "", loginUsername: login.loginUsername || "", password: login.password || "" };
  login.password = undefined;
  try {
    const r = await inject(tabId, (c, o, opt) => globalThis.JobTrackerLogin.fillLogin(document, c, o, opt), [creds, origin, { onlyEmpty: !!opts.onlyEmpty }]);
    if (!r || r.reason === "navigated") return { ok: false, error: MOVED, portal };
    if (!r.ok) return { ok: false, portal, error: r.reason === "no_form" ? "No sign-in form on this page." : "Nothing to fill on this page." };
    return { ok: true, portal, username: r.username, password: r.password };
  } finally {
    creds.password = "";
  }
}

async function generateAndSave(tabId, url, msg) {
  const origin = originOf(url);
  if (!origin) return { ok: false, error: "JobTracker saves passwords only for web pages." };
  const rules = await inject(tabId, (o) => globalThis.JobTrackerLogin.readSignup(document, o), [origin]);
  if (!rules || !rules.ok) return { ok: false, error: rules && rules.reason === "navigated" ? MOVED : "No create-account form on this page." };
  let password = L.generatePassword(L.lengthFor(rules), crypto);
  try {
    let saved;
    try {
      saved = await JT.api("/portals/autofill/save", {
        method: "POST",
        body: {
          url: pageAddress(url),
          password,
          username: rules.username || undefined,
          name: msg.name || undefined,
          portalId: msg.portalId || undefined,
          replace: !!msg.replace,
        },
      });
    } catch (err) {
      if (err.status === 409) return { ok: false, code: "has_password", error: err.message };
      throw err;
    }
    const r = await inject(tabId, (p, o) => globalThis.JobTrackerLogin.fillNewPassword(document, p, o), [password, origin]);
    if (!r || !r.ok) {
      return { ok: false, saved: true, portal: saved.portal, error: "Saved to " + saved.portal.name + ", but the form changed before it could be filled. Reveal the password in JobTracker." };
    }
    return { ok: true, saved: true, portal: saved.portal, created: !!saved.created, count: r.count, usernameSaved: !!rules.username };
  } finally {
    password = null;
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // Only this extension's own pages (the popup) may ask; never a tab.
  if (sender.id !== chrome.runtime.id || sender.tab || !msg || typeof msg.type !== "string") return false;
  let work;
  if (msg.type === "jt:fill-login") work = fillSavedLogin(msg.tabId, msg.url);
  else if (msg.type === "jt:generate-password") work = generateAndSave(msg.tabId, msg.url, msg);
  else return false;
  work.then(sendResponse, (err) => sendResponse({ ok: false, status: (err && err.status) || 0, error: (err && err.message) || "Something went wrong." }));
  return true;
});

// Optional auto-fill, per site, turned on from the popup (which also asks Chrome for access to
// that one site; without it Chrome doesn't tell the extension the tab's address at all).
// Fills only empty boxes, once per page load, and never submits. Called from the tab listener
// at the top; does nothing for sites where it is off.

if (chrome.tabs.onRemoved) chrome.tabs.onRemoved.addListener((tabId) => autoFilled.delete(tabId));

async function maybeAutoFill(tabId, tab) {
  const url = tab && tab.url;
  const origin = url && originOf(url);
  if (!origin || !(await JT.autofillOn(origin))) return;
  if (!(await chrome.permissions.contains({ origins: [origin + "/*"] }))) return;
  if (!(await JT.getSession()).token) return;
  const page = pageAddress(url);
  if (autoFilled.get(tabId) === page) return;
  autoFilled.set(tabId, page);
  const form = await inject(tabId, (ms) => globalThis.JobTrackerLogin.waitForForm(document, ms), [8000]);
  if (!form || form.kind !== "login" || form.origin !== origin) return;
  const r = await fillSavedLogin(tabId, url, { onlyEmpty: true });
  if (r.ok) await setBadge(tabId, null, "JobTracker filled your saved login for " + r.portal.name);
}
