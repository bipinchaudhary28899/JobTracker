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
importScripts("lib/common.js", "lib/portals.js");

const JT = self.JobTracker;
const P = self.JobTrackerPortals;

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
  if (info.url || info.status === "complete") evaluate(tabId, tab).catch(() => {});
});

chrome.permissions.onRemoved.addListener(async (removed) => {
  if (removed.permissions && removed.permissions.includes("tabs")) {
    await JT.saveSettings({ autoDetect: false, autoLog: false });
    await clearAllBadges();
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
