/*
 * JobTracker: settings, storage and the REST client shared by the popup, the options page
 * and the background worker (classic script; sets globalThis.JobTracker).
 *
 * What the extension keeps in chrome.storage.local, and nothing else:
 *   server     the JobTracker address you chose
 *   token      your sign-in token (never your password)
 *   user       { id, name, email, timezone } from /api/v1/me
 *   portals    { at, items: [{ id, name, url }] }: your own portal list, for local matching
 *   settings   { autoDetect, autoLog }: both off by default
 *   visitLog   { day, ids }: portals already logged today, reset each day
 *   autofillSites  [origin]: sites where you turned on "Auto-fill on this site"
 *
 * Saved portal passwords are never stored here: the background worker fetches one when it fills
 * a form and drops it straight after.
 */
(function (root) {
  "use strict";

  var DEFAULT_SERVER = "http://localhost:3100";
  var DEFAULT_SETTINGS = { autoDetect: false, autoLog: false };
  var PORTAL_TTL_MS = 6 * 60 * 60 * 1000;

  function ApiError(message, status, fieldErrors) {
    var e = new Error(message);
    e.name = "ApiError";
    e.status = status || 0;
    e.fieldErrors = fieldErrors || null;
    return e;
  }

  /** "localhost:3100" → "http://localhost:3100"; "jobs.example.com/" → "https://jobs.example.com". */
  function normalizeServer(input) {
    var s = String(input || "").trim();
    if (!s) return DEFAULT_SERVER;
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) {
      s = (/^(localhost|127\.|10\.|192\.168\.|\[::1\])/i.test(s) ? "http://" : "https://") + s;
    }
    var u;
    try {
      u = new URL(s);
    } catch (e) {
      throw ApiError("That doesn't look like a web address.");
    }
    if (!/^https?:$/.test(u.protocol)) throw ApiError("Use an http:// or https:// address.");
    if (u.username || u.password) throw ApiError("Leave the username and password out of the address.");
    return (u.origin + u.pathname).replace(/\/+$/, "");
  }

  /** Match pattern used for the optional host permission of a self-hosted server. */
  function originPattern(server) {
    var u = new URL(server);
    return u.protocol + "//" + u.host + "/*";
  }

  function isDefaultServer(server) {
    try {
      var u = new URL(server);
      return u.protocol === "http:" && u.hostname === "localhost" && u.port === "3100";
    } catch (e) {
      return false;
    }
  }

  async function request(server, path, opts) {
    opts = opts || {};
    var ctrl = new AbortController();
    var timer = setTimeout(function () {
      ctrl.abort();
    }, opts.timeout || 12000);
    var headers = { Accept: "application/json" };
    if (opts.body !== undefined) headers["Content-Type"] = "application/json";
    if (opts.token) headers.Authorization = "Bearer " + opts.token;
    var res;
    try {
      res = await fetch(server + "/api/v1" + path, {
        method: opts.method || "GET",
        headers: headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        credentials: "omit",
        cache: "no-store",
        signal: ctrl.signal,
      });
    } catch (e) {
      throw ApiError(
        e && e.name === "AbortError" ? "JobTracker at " + server + " took too long to answer." : "Can't reach JobTracker at " + server + ".",
        0,
      );
    } finally {
      clearTimeout(timer);
    }
    var data = await res.json().catch(function () {
      return {};
    });
    if (!res.ok) throw ApiError((data && data.error) || "Request failed (" + res.status + ").", res.status, data && data.fieldErrors);
    return data;
  }

  // ---------------------------------------------------------------- storage

  function get(keys) {
    return chrome.storage.local.get(keys);
  }

  function set(values) {
    return chrome.storage.local.set(values);
  }

  async function getSession() {
    var s = await get(["server", "token", "user"]);
    return { server: s.server || DEFAULT_SERVER, token: s.token || null, user: s.user || null };
  }

  async function getSettings() {
    var s = await get("settings");
    return Object.assign({}, DEFAULT_SETTINGS, s.settings || {});
  }

  async function saveSettings(patch) {
    var next = Object.assign(await getSettings(), patch);
    if (!next.autoDetect) next.autoLog = false;
    await set({ settings: next });
    return next;
  }

  /** Forgets the token and everything cached for this account. Keeps the server and settings. */
  function signOutLocal() {
    return chrome.storage.local.remove(["token", "user", "portals", "visitLog"]);
  }

  // ---------------------------------------------------------------- API

  async function checkServer(server) {
    var h;
    try {
      h = await request(server, "/health", { timeout: 8000 });
    } catch (e) {
      if (e.status) throw ApiError("No JobTracker server at " + server + ".", e.status);
      throw e;
    }
    if (!h || h.ok !== true || h.app !== "jobtracker") throw ApiError("No JobTracker server at " + server + ".");
    return h;
  }

  async function signIn(serverInput, email, password) {
    var server = normalizeServer(serverInput);
    await checkServer(server);
    var res = await request(server, "/auth/login", { method: "POST", body: { email: email, password: password } });
    if (!res || !res.token) throw ApiError("Sign-in failed.");
    await set({ server: server, token: res.token, user: { id: res.user && res.user.id, name: (res.user && res.user.name) || "" } });
    try {
      await loadMe();
    } catch (e) {
      // The token works; the profile can load next time.
    }
    return res;
  }

  /** Calls the API as the signed-in student; a 401 signs the extension out. */
  async function api(path, opts) {
    var s = await getSession();
    if (!s.token) throw ApiError("You're signed out.", 401);
    try {
      return await request(s.server, path, Object.assign({}, opts || {}, { token: s.token }));
    } catch (e) {
      if (e.status === 401) await signOutLocal();
      throw e;
    }
  }

  async function loadMe() {
    var me = await api("/me");
    var u = me.user || {};
    var user = { id: u.id, name: u.name || "", email: u.email || "", timezone: u.timezone || "" };
    await set({ user: user });
    return { user: user, me: me };
  }

  /** Your portal list, cached for local host matching (id, name and URL only). */
  async function loadPortals(opts) {
    opts = opts || {};
    var cached = (await get("portals")).portals;
    if (!opts.force && cached && Date.now() - cached.at < PORTAL_TTL_MS) return cached.items;
    var res = await api("/portals");
    var items = (res.portals || []).map(function (p) {
      return { id: p.id, name: p.name, url: p.url || null };
    });
    await set({ portals: { at: Date.now(), items: items } });
    return items;
  }

  async function cachedPortals() {
    var c = (await get("portals")).portals;
    return c ? c.items : [];
  }

  // ---------------------------------------------------------------- auto-fill sites

  async function autofillSites() {
    var s = (await get("autofillSites")).autofillSites;
    return Array.isArray(s) ? s : [];
  }

  async function autofillOn(origin) {
    return (await autofillSites()).indexOf(origin) !== -1;
  }

  /** Turns "Auto-fill on this site" on or off for one origin ("https://example.com"). */
  async function setAutofill(origin, on) {
    var list = (await autofillSites()).filter(function (o) {
      return o !== origin;
    });
    if (on) list.push(origin);
    await set({ autofillSites: list });
    return list;
  }

  // ---------------------------------------------------------------- visits

  /** Today's date (YYYY-MM-DD) in the student's JobTracker time zone, else the browser's. */
  function dayKey(timeZone, date) {
    date = date || new Date();
    try {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: timeZone || undefined,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(date);
    } catch (e) {
      var p = function (n) {
        return String(n).padStart(2, "0");
      };
      return date.getFullYear() + "-" + p(date.getMonth() + 1) + "-" + p(date.getDate());
    }
  }

  async function todaysLog() {
    var s = await get(["visitLog", "user"]);
    var day = dayKey(s.user && s.user.timezone);
    var log = s.visitLog && s.visitLog.day === day ? s.visitLog : { day: day, ids: [] };
    return log;
  }

  async function visitedToday(portalId) {
    return (await todaysLog()).ids.indexOf(portalId) !== -1;
  }

  async function markVisited(portalId, on) {
    var log = await todaysLog();
    var ids = log.ids.filter(function (id) {
      return id !== portalId;
    });
    if (on !== false) ids.push(portalId);
    await set({ visitLog: { day: log.day, ids: ids } });
  }

  /** POST /portals/{id}/visit (the only browsing-related thing ever sent) and remember it for today. */
  async function logVisit(portalId) {
    var res = await api("/portals/" + encodeURIComponent(portalId) + "/visit", { method: "POST", body: {} });
    await markVisited(portalId, true);
    return res;
  }

  root.JobTracker = {
    DEFAULT_SERVER: DEFAULT_SERVER,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    ApiError: ApiError,
    normalizeServer: normalizeServer,
    originPattern: originPattern,
    isDefaultServer: isDefaultServer,
    request: request,
    getSession: getSession,
    getSettings: getSettings,
    saveSettings: saveSettings,
    signOutLocal: signOutLocal,
    checkServer: checkServer,
    signIn: signIn,
    api: api,
    loadMe: loadMe,
    loadPortals: loadPortals,
    cachedPortals: cachedPortals,
    dayKey: dayKey,
    visitedToday: visitedToday,
    markVisited: markVisited,
    logVisit: logVisit,
    autofillSites: autofillSites,
    autofillOn: autofillOn,
    setAutofill: setAutofill,
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
