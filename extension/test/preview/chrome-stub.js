/*
 * Fake `chrome` + `fetch` so popup.html and options.html can be rendered in an ordinary browser
 * tab for screenshots. No network: API answers are canned, and the "current tab" is a local
 * fixture read with the real lib/extract.js.
 *   ?view=signin | main | duplicate | saved | options | options-on
 *   &badge=up | locked   what the saved view says about achievement badges
 */
(function () {
  "use strict";
  var params = new URLSearchParams(location.search);
  var view = params.get("view") || "main";
  var fixture = params.get("fixture") || "naukri.html";
  var pageUrl =
    params.get("url") ||
    "https://www.naukri.com/job-listings-java-developer-vertex-infotech-chennai-3-to-6-years-251125500123?src=jobsearchDesk";
  var SERVER = "http://localhost:3100";

  var store = { server: SERVER, settings: { autoDetect: view === "options-on", autoLog: view === "options-on" } };
  if (view !== "signin") {
    store.token = "preview-token";
    store.user = { id: "u1", name: "Aarav Sharma", email: "aarav@demo.careerquest.dev", timezone: "Asia/Kolkata" };
  }
  var portals = [
    { id: "p1", name: "LinkedIn Jobs", url: "https://www.linkedin.com/jobs/" },
    { id: "p2", name: "Naukri", url: "https://www.naukri.com/" },
    { id: "p3", name: "Instahyre", url: "https://www.instahyre.com/" },
    { id: "p4", name: "Wellfound", url: "https://wellfound.com/jobs" },
  ];
  if (view === "options" || view === "options-on") store.portals = { at: Date.now() - 42 * 60000, items: portals };
  var apps = [{ id: "a1", company: "Acme", title: "Engineer", status: "applied", jobUrl: "https://acme.example/jobs/1", dateApplied: "2026-11-02" }];
  if (view === "duplicate") {
    apps.push({
      id: "a2", company: "Vertex Infotech", title: "Java Developer", status: "interview_scheduled", dateApplied: "2026-11-24",
      jobUrl: "https://www.naukri.com/job-listings-java-developer-vertex-infotech-chennai-3-to-6-years-251125500123",
    });
  }
  var granted = { tabs: view === "options-on" };

  // Badges: 99 applications before the save. ?badge=up makes this save the 100th (Bronze to Silver).
  var badgeReads = 0;
  function achievements() {
    var n = params.get("badge") === "up" ? (badgeReads++ ? 100 : 99) : 64;
    var at = [25, 100, 250, 500, 1000];
    var tiers = ["bronze", "silver", "gold", "platinum", "diamond"];
    var next = at.find(function (x) { return x > n; });
    var from = at.filter(function (x) { return x <= n; }).pop() || 0;
    return {
      locked: view === "saved" && params.get("badge") === "locked",
      series: [{
        key: "applications", name: "Applications",
        badges: at.map(function (x, i) { return { id: "applications:" + x, threshold: x, tier: tiers[i], title: x + " applications", label: String(x), earned: n >= x }; }),
        next: { threshold: next, title: next + " applications", progress: (n - from) / (next - from), remaining: next - n },
      }],
    };
  }

  function respond(data, status) {
    return Promise.resolve(new Response(JSON.stringify(data), { status: status || 200, headers: { "Content-Type": "application/json" } }));
  }
  var realFetch = window.fetch.bind(window);
  window.fetch = function (url, init) {
    url = String(url);
    if (url.indexOf(SERVER + "/api/v1") !== 0) return realFetch(url, init);
    var p = url.slice((SERVER + "/api/v1").length);
    var method = (init && init.method) || "GET";
    if (p === "/health") return respond({ ok: true, app: "jobtracker", api: 1 });
    if (p === "/me") return respond({ user: store.user || {} });
    if (p === "/portals") return respond({ portals: portals });
    if (p === "/achievements") return respond(achievements());
    if (p === "/applications" && method === "GET") return respond({ applications: apps });
    if (p === "/applications" && method === "POST") return respond({ ok: true, id: "new" });
    if (/\/visit$/.test(p)) return respond({ ok: true });
    return respond({ error: "Not found" }, 404);
  };

  function noopEvent() {
    return { addListener: function () {} };
  }
  window.chrome = {
    storage: {
      local: {
        get: function (keys) {
          var out = {};
          [].concat(keys).forEach(function (k) {
            if (k in store) out[k] = JSON.parse(JSON.stringify(store[k]));
          });
          return Promise.resolve(out);
        },
        set: function (o) {
          Object.assign(store, JSON.parse(JSON.stringify(o)));
          return Promise.resolve();
        },
        remove: function (keys) {
          [].concat(keys).forEach(function (k) {
            delete store[k];
          });
          return Promise.resolve();
        },
      },
      onChanged: noopEvent(),
    },
    tabs: {
      query: function () {
        return Promise.resolve([{ id: 1, url: pageUrl, title: "Java Developer - Vertex Infotech" }]);
      },
      create: function () {
        return Promise.resolve();
      },
    },
    scripting: {
      executeScript: function (opts) {
        if (opts.files) return Promise.resolve([{ result: null }]);
        return realFetch("test/fixtures/" + fixture)
          .then(function (r) {
            return r.text();
          })
          .then(function (html) {
            var doc = new DOMParser().parseFromString(html, "text/html");
            return [{ result: globalThis.JobTrackerExtract.extractJob(doc, pageUrl) }];
          });
      },
    },
    permissions: {
      request: function (q) {
        if (q.permissions) granted.tabs = true;
        return Promise.resolve(true);
      },
      remove: function (q) {
        if (q.permissions) granted.tabs = false;
        return Promise.resolve(true);
      },
      contains: function (q) {
        return Promise.resolve(q.permissions ? granted.tabs : true);
      },
      onAdded: noopEvent(),
      onRemoved: noopEvent(),
    },
    runtime: {
      openOptionsPage: function () {},
      getManifest: function () {
        return { version: "1.0.0" };
      },
    },
  };
  window.close = function () {};

  if (view === "saved") {
    window.addEventListener("load", function () {
      var timer = setInterval(function () {
        var t = document.getElementById("f-title");
        if (t && t.value) {
          clearInterval(timer);
          document.getElementById("job-form").requestSubmit();
        }
      }, 50);
    });
  }
})();
