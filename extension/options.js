/* JobTracker settings page: account, server, the two opt-in detection toggles, and permissions. */
"use strict";

const JT = globalThis.JobTracker;
const $ = (id) => document.getElementById(id);

function notice(el, message, kind) {
  el.textContent = message || "";
  el.className = "notice" + (kind ? " " + kind : "");
  el.hidden = !message;
}

function ago(ms) {
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return m + " min ago";
  const h = Math.round(m / 60);
  if (h < 48) return h + " h ago";
  return Math.round(h / 24) + " days ago";
}

async function render() {
  const [session, settings, tabsGranted, store] = await Promise.all([
    JT.getSession(),
    JT.getSettings(),
    chrome.permissions.contains({ permissions: ["tabs"] }),
    chrome.storage.local.get(["portals"]),
  ]);
  const signedIn = !!session.token;

  // Account
  $("account-in").hidden = !signedIn;
  $("account-out").hidden = signedIn;
  if (signedIn) {
    const u = session.user || {};
    $("acc-name").textContent = u.name || "Signed in";
    $("acc-email").textContent = [u.email, session.server.replace(/^https?:\/\//, "")].filter(Boolean).join(" · ");
    $("acc-avatar").textContent = ((u.name || "J").trim()[0] || "J").toUpperCase();
  }
  if (document.activeElement !== $("server")) $("server").value = session.server;

  // Toggles: auto-detect only counts as on when Chrome actually granted "tabs".
  const detect = settings.autoDetect && tabsGranted;
  $("auto-detect").checked = detect;
  $("auto-detect").disabled = !signedIn && !detect;
  $("auto-log").checked = detect && settings.autoLog;
  $("auto-log").disabled = !detect || !signedIn;
  $("auto-log-row").classList.toggle("disabled", !detect);

  // Portal cache
  const cache = store.portals;
  const withUrl = cache ? cache.items.filter((p) => p.url).length : 0;
  $("portal-cache").textContent = cache
    ? withUrl + " of your portals have an address to match · refreshed " + ago(cache.at)
    : signedIn
      ? "Portal list not loaded yet."
      : "Sign in to load your portal list.";
  $("portal-refresh").disabled = !signedIn;

  // Permissions
  $("perm-tabs").textContent = tabsGranted ? "Granted" : "Not granted";
  $("perm-tabs").classList.toggle("on", tabsGranted);
  let hostState = "Not needed";
  if (!JT.isDefaultServer(session.server)) {
    const granted = await chrome.permissions.contains({ origins: [JT.originPattern(session.server)] }).catch(() => false);
    hostState = granted ? "Granted" : "Not granted";
    $("perm-host").classList.toggle("on", granted);
  } else {
    $("perm-host").classList.remove("on");
  }
  $("perm-host").textContent = hostState;
}

// ---------------------------------------------------------------- server

function onServerSave(e) {
  e.preventDefault();
  let server;
  try {
    server = JT.normalizeServer($("server").value);
  } catch (err) {
    notice($("server-status"), err.message, "error");
    return;
  }
  $("server").value = server;
  // Ask inside the click so Chrome treats it as a user gesture.
  const permission = JT.isDefaultServer(server)
    ? Promise.resolve(true)
    : chrome.permissions.request({ origins: [JT.originPattern(server)] }).catch(() => false);
  const btn = $("server-save");
  btn.disabled = true;
  notice($("server-status"), "Checking " + server + "…");
  permission
    .then(async (granted) => {
      await JT.checkServer(server);
      const before = await JT.getSession();
      if (before.server !== server) {
        if (before.token) await JT.signOutLocal();
        if (!JT.isDefaultServer(before.server)) {
          await chrome.permissions.remove({ origins: [JT.originPattern(before.server)] }).catch(() => false);
        }
      }
      await chrome.storage.local.set({ server });
      notice(
        $("server-status"),
        granted
          ? "Saved. JobTracker found at " + server + "."
          : "Saved, but Chrome's permission was declined. Requests may still work because the JobTracker API allows them.",
        granted ? "ok" : "warn",
      );
    })
    .catch((err) => notice($("server-status"), err.message || "Couldn't reach that server.", "error"))
    .finally(() => {
      btn.disabled = false;
      render();
    });
}

// ---------------------------------------------------------------- toggles

function onDetectChange(e) {
  const box = e.target;
  notice($("auto-status"), "");
  if (box.checked) {
    // Must be requested directly inside the click.
    chrome.permissions
      .request({ permissions: ["tabs"] })
      .catch(() => false)
      .then(async (granted) => {
        if (!granted) {
          box.checked = false;
          notice($("auto-status"), "Chrome didn't grant the permission, so highlighting stays off.", "warn");
          return;
        }
        await JT.saveSettings({ autoDetect: true });
        await JT.loadPortals({ force: true }).catch(() => null);
        notice($("auto-status"), "On. Open one of your career portals to see the dot on the JobTracker icon.", "ok");
      })
      .finally(render);
  } else {
    JT.saveSettings({ autoDetect: false, autoLog: false })
      .then(() => chrome.permissions.remove({ permissions: ["tabs"] }).catch(() => false))
      .then(() => notice($("auto-status"), "Off. The tabs permission has been given back to Chrome.", "ok"))
      .finally(render);
  }
}

function onLogChange(e) {
  const on = e.target.checked;
  JT.saveSettings({ autoLog: on })
    .then(() =>
      notice(
        $("auto-status"),
        on ? "On. Each of your portals is logged at most once a day." : "Off. Visits are only logged when you click “Log a visit”.",
        "ok",
      ),
    )
    .finally(render);
}

// ---------------------------------------------------------------- wiring

$("server-form").addEventListener("submit", onServerSave);
$("auto-detect").addEventListener("change", onDetectChange);
$("auto-log").addEventListener("change", onLogChange);
$("acc-signout").addEventListener("click", async () => {
  await JT.signOutLocal();
  notice($("server-status"), "Signed out.", "ok");
  render();
});
$("portal-refresh").addEventListener("click", async () => {
  const btn = $("portal-refresh");
  btn.disabled = true;
  try {
    await JT.loadPortals({ force: true });
    notice($("auto-status"), "Portal list refreshed.", "ok");
  } catch (err) {
    notice($("auto-status"), err.message || "Couldn't refresh the portal list.", "error");
  }
  render();
});
chrome.storage.onChanged.addListener((_changes, area) => {
  if (area === "local") render();
});
chrome.permissions.onAdded.addListener(render);
chrome.permissions.onRemoved.addListener(render);

$("version").textContent = "v" + chrome.runtime.getManifest().version;
render();
