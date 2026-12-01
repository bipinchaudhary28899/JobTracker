/*
 * JobTracker: match a tab's address against the student's own career portals.
 * Runs locally only. Used by the popup (to preselect the source portal and offer
 * "Log a visit") and by the optional auto-detect in the background worker.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module && module.exports) module.exports = api;
  else root.JobTrackerPortals = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // Country subdomains that point at the same site ("in.indeed.com", "uk.linkedin.com").
  var COUNTRY = /^(in|uk|us|ca|au|de|fr|sg|ae|nl|ie|es|it|jp|br|mx|nz|za|ph|hk|pk|bd|lk|np|id|th|vn|cn|kr|tw|se|no|dk|fi|pl|pt|ch|at|be|il|sa|qa|eg|ng|ke)$/;
  // A path segment that looks like part of a careers site.
  var CAREER = /job|career|hiring|vacanc|opening|position|recruit|talent|opportunit|apply/i;

  function baseHost(hostname) {
    var h = String(hostname || "").toLowerCase().replace(/\.$/, "").replace(/^www\d?\./, "");
    var parts = h.split(".");
    if (parts.length > 2 && COUNTRY.test(parts[0])) h = parts.slice(1).join(".");
    return h;
  }

  function parse(url) {
    try {
      var u = new URL(url);
      if (!/^https?:$/.test(u.protocol)) return null;
      return {
        host: baseHost(u.hostname),
        segs: u.pathname
          .split("/")
          .filter(Boolean)
          .map(function (s) {
            try {
              return decodeURIComponent(s).toLowerCase();
            } catch (e) {
              return s.toLowerCase();
            }
          }),
      };
    } catch (e) {
      return null;
    }
  }

  /**
   * 0 when the tab is not on the portal. Otherwise higher is a closer match:
   * same host beats a subdomain, and a longer shared path beats a shorter one.
   * A portal saved with a path (e.g. google.com/about/careers) only matches pages under
   * that path or pages that look like job pages, so a Google search doesn't count.
   */
  function matchScore(portalUrl, tabUrl) {
    var p = parse(portalUrl);
    var t = parse(tabUrl);
    if (!p || !t || !p.host) return 0;
    var hostScore = t.host === p.host ? 2 : t.host.slice(-(p.host.length + 1)) === "." + p.host ? 1 : 0;
    if (!hostScore) return 0;
    if (!p.segs.length) return hostScore * 100;
    var k = 0;
    while (k < p.segs.length && k < t.segs.length && p.segs[k] === t.segs[k]) k++;
    if (k === p.segs.length) return hostScore * 100 + 50 + k;
    var lastSeg = p.segs[p.segs.length - 1];
    if (t.segs.some(function (s) { return CAREER.test(s); }) || t.segs.indexOf(lastSeg) !== -1) return hostScore * 100 + k;
    return 0;
  }

  /** The best-matching portal ({ id, name, url }) for a tab address, or null. */
  function findPortal(portals, tabUrl) {
    var best = null;
    var bestScore = 0;
    (portals || []).forEach(function (p) {
      if (!p || !p.url) return;
      var s = matchScore(p.url, tabUrl);
      if (s > bestScore) {
        best = p;
        bestScore = s;
      }
    });
    return best;
  }

  return { baseHost: baseHost, matchScore: matchScore, findPortal: findPortal };
});
