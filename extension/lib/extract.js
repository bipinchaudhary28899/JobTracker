/*
 * JobTracker: read a job posting out of a page.
 *
 * Pure: extractJob(doc, url) only reads the Document it is given and returns plain data.
 * Nothing in this file touches the network, storage or any other tab.
 *
 * It is loaded three ways:
 *  - injected into the current tab by the popup (chrome.scripting, after you click the icon);
 *  - as a <script> in the popup, for the URL and salary helpers;
 *  - with require() in the Node unit tests.
 * Everything lives inside this function so injecting it twice into the same tab is harmless.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module && module.exports) module.exports = api;
  else root.JobTrackerExtract = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // Field limits (the server allows 200 for company/title and 5000 for text fields).
  var LIMITS = { title: 200, company: 200, location: 300, salary: 200, description: 4000 };
  var WORK_MODES = ["Remote", "Hybrid", "On-site"];
  var EMPLOYMENT_TYPES = ["Full-time", "Contract", "Internship", "Part-time"];

  // Job boards and applicant-tracking systems: their names are never the hiring company.
  var BOARD_NAME =
    /^(linkedin|naukri|naukri\.com|naukri\s?gulf|indeed|indeed\.com|instahyre|wellfound|angellist|angellist talent|glassdoor|greenhouse|lever|ashby|workday|smartrecruiters|monster|foundit|shine|shine\.com|internshala|cutshort|hirist|iimjobs|apna|timesjobs|jobs|careers|career|job board|job search)$/i;
  var BOARD_HOST =
    /(^|\.)(linkedin\.com|naukri\.com|indeed\.[a-z.]+|glassdoor\.[a-z.]+|instahyre\.com|wellfound\.com|angel\.co|greenhouse\.io|lever\.co|ashbyhq\.com|myworkdayjobs\.com|myworkdaysite\.com|smartrecruiters\.com|foundit\.in|monster\.[a-z.]+|shine\.com|internshala\.com|cutshort\.io|hirist\.tech|iimjobs\.com|apna\.co|workatastartup\.com|ycombinator\.com|remoteok\.com|weworkremotely\.com|hasjob\.co|hirect\.in|freshersworld\.com|timesjobs\.com|simplyhired\.[a-z.]+)$/i;

  // ------------------------------------------------------------------ small helpers

  function clean(s) {
    return (s == null ? "" : String(s))
      .replace(/[   ​]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function cap(s, n) {
    s = s || "";
    if (s.length <= n) return s;
    var cut = s.slice(0, n - 1);
    var at = Math.max(cut.lastIndexOf("\n"), cut.lastIndexOf(" "));
    if (at > n * 0.8) cut = cut.slice(0, at);
    return cut.replace(/\s+$/, "") + "…";
  }

  function arr(v) {
    return v == null ? [] : Array.isArray(v) ? v : [v];
  }

  function uniq(list) {
    var seen = {};
    return list.filter(function (x) {
      var k = String(x).toLowerCase();
      if (!x || seen[k]) return false;
      seen[k] = true;
      return true;
    });
  }

  function safe(fn, fallback) {
    try {
      return fn();
    } catch (e) {
      return fallback;
    }
  }

  function qs(scope, selector) {
    return safe(function () {
      return scope.querySelector(selector);
    }, null);
  }

  function qsa(scope, selector) {
    return safe(function () {
      return Array.prototype.slice.call(scope.querySelectorAll(selector));
    }, []);
  }

  function text(el) {
    return el ? clean(el.textContent) : "";
  }

  /** First selector whose element has non-empty text no longer than `max`. */
  function pick(scope, selectors, max) {
    max = max || 200;
    for (var i = 0; i < selectors.length; i++) {
      var els = qsa(scope, selectors[i]);
      for (var j = 0; j < els.length && j < 5; j++) {
        var t = text(els[j]);
        if (t && t.length <= max) return t;
      }
    }
    return "";
  }

  /** First selector whose element has at least `min` characters of block text. */
  function pickBlock(scope, selectors, min) {
    min = min || 20;
    for (var i = 0; i < selectors.length; i++) {
      var el = qs(scope, selectors[i]);
      if (!el) continue;
      var t = blockText(el);
      if (t.length >= min) return t;
    }
    return "";
  }

  function meta(doc, names) {
    for (var i = 0; i < names.length; i++) {
      var n = names[i];
      var el = qs(doc, 'meta[property="' + n + '"]') || qs(doc, 'meta[name="' + n + '"]');
      var v = el && clean(el.getAttribute("content"));
      if (v) return v;
    }
    return "";
  }

  var PARA = { P: 1, H1: 1, H2: 1, H3: 1, H4: 1, H5: 1, H6: 1, UL: 1, OL: 1, TABLE: 1, BLOCKQUOTE: 1, PRE: 1, HR: 1 };
  var BLOCK = { DIV: 1, SECTION: 1, ARTICLE: 1, LI: 1, TR: 1, DT: 1, DD: 1, DL: 1, HEADER: 1, FOOTER: 1, MAIN: 1, ASIDE: 1, FIGURE: 1, FORM: 1 };
  var SKIP = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEMPLATE: 1, SVG: 1, BUTTON: 1, IFRAME: 1, SELECT: 1, INPUT: 1, TEXTAREA: 1 };

  /** Readable text from an element, keeping paragraphs, line breaks and bullets. */
  function blockText(rootEl) {
    if (!rootEl) return "";
    var out = [];
    var count = 0;
    (function walk(n) {
      if (++count > 20000) return;
      if (n.nodeType === 3) {
        out.push(n.nodeValue);
        return;
      }
      if (n.nodeType !== 1 && n.nodeType !== 11 && n.nodeType !== 9) return;
      var tag = n.tagName ? n.tagName.toUpperCase() : "";
      if (SKIP[tag]) return;
      if (tag === "BR") {
        out.push("\n");
        return;
      }
      var gap = PARA[tag] ? "\n\n" : BLOCK[tag] ? "\n" : "";
      out.push(gap);
      if (tag === "LI") out.push("• ");
      for (var c = n.firstChild; c; c = c.nextSibling) walk(c);
      if (tag !== "LI") out.push(gap);
    })(rootEl);
    return out
      .join("")
      .split("\n")
      .map(function (l) {
        return l.replace(/[ \t ​]+/g, " ").trim();
      })
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .replace(/^(• )+$/gm, "")
      .trim();
  }

  /** HTML (possibly entity-escaped, as some JSON-LD is) to readable text, parsed in an inert document. */
  function htmlToText(html, doc) {
    if (!html) return "";
    html = String(html);
    if (!/[<&]/.test(html)) return html.replace(/\r\n?/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    var inert = safe(function () {
      return doc.implementation.createHTMLDocument("");
    }, null);
    if (!inert) return clean(html.replace(/<[^>]+>/g, " "));
    inert.body.innerHTML = html;
    var t = blockText(inert.body);
    // Entity-escaped markup ("&lt;p&gt;") only becomes tags after a second pass.
    if (/<\/?(p|br|li|ul|div|strong|b|h\d)\b/i.test(t)) {
      inert.body.innerHTML = inert.body.textContent;
      t = blockText(inert.body);
    }
    return t;
  }

  // ------------------------------------------------------------------ normalisers

  function normalizeWorkMode(s) {
    var t = clean(s).toLowerCase();
    if (!t) return "";
    if (/\bhybrid\b/.test(t)) return "Hybrid";
    if (/\b(remote|telecommute|work from home|wfh|work from anywhere)\b/.test(t)) return "Remote";
    if (/(\bon[- ]?site\b|\bin[- ]office\b|\bwork from office\b|\bwfo\b|\boffice[- ]based\b|\bin[- ]person\b)/.test(t)) return "On-site";
    return "";
  }

  function normalizeEmploymentType(s) {
    var t = clean(s).toLowerCase();
    if (!t) return "";
    if (/\bintern(ship)?s?\b/.test(t)) return "Internship";
    if (/\b(contract|contractor|contractual|freelance|temporary|temp|fixed[- ]term|consultant)\b/.test(t)) return "Contract";
    if (/\bpart[-_ ]?time\b/.test(t)) return "Part-time";
    if (/\b(full[-_ ]?time|permanent|regular)\b/.test(t)) return "Full-time";
    return "";
  }

  /** Work mode only from strong phrases, for long text such as a description. */
  function workModeFromProse(s) {
    var t = (s || "").toLowerCase();
    if (/\bhybrid (role|position|work|model|working|set-?up|mode|arrangement|schedule)\b|\b\d\s*days? (a week |per week )?(in|from|at) (the )?office\b/.test(t)) return "Hybrid";
    if (/\b(fully remote|100% remote|remote[- ]first|this (is a|role is( a)?|position is( a)?) remote|remote (role|position|job|opportunity))\b/.test(t)) return "Remote";
    if (/\b(work from office|on-?site (role|position|job)|in-office (role|position)|onsite role|5 days (a week )?(in|from) (the )?office)\b/.test(t)) return "On-site";
    return "";
  }

  function salaryFromAmount(ms) {
    if (!ms) return "";
    if (typeof ms === "string" || typeof ms === "number") return clean(ms);
    if (Array.isArray(ms)) return salaryFromAmount(ms[0]);
    var currency = clean(ms.currency || ms.salaryCurrency);
    var v = ms.value;
    var min, max, unit;
    if (v && typeof v === "object") {
      min = v.minValue != null ? v.minValue : v.value;
      max = v.maxValue;
      unit = v.unitText;
    } else {
      min = v != null ? v : ms.minValue;
      max = ms.maxValue;
      unit = ms.unitText;
    }
    var locale = /^INR$/i.test(currency) ? "en-IN" : "en-US";
    var fmt = function (n) {
      var num = Number(n);
      return isFinite(num) && String(n).trim() !== "" ? num.toLocaleString(locale) : clean(n);
    };
    if (min == null && max == null) return "";
    var amount = min != null && max != null && String(min) !== String(max) ? fmt(min) + " – " + fmt(max) : fmt(min != null ? min : max);
    var per = { HOUR: "per hour", DAY: "per day", WEEK: "per week", MONTH: "per month", YEAR: "per year" }[String(unit || "").toUpperCase()];
    return clean([currency, amount, per].filter(Boolean).join(" "));
  }

  /**
   * Salary text to lakhs per annum, the unit JobTracker stores. Only rupee amounts are
   * converted (no exchange rates); returns null when it can't tell.
   */
  function parseSalaryLpa(input) {
    var t = clean(input).toLowerCase();
    if (!t || /not disclosed|undisclosed|competitive|negotiable/.test(t)) return null;
    var lakhWords = /\b(lpa|lakhs?|lacs?|lac|l\.p\.a\.?|l pa)\b|\d\s*l\b/.test(t);
    var crore = /\b(crores?|cr)\b/.test(t);
    var rupees = /₹|\binr\b|\brs\.?\b|rupees?/.test(t) || lakhWords || crore;
    if (!rupees || /[$€£]|\b(usd|eur|gbp|aud|cad|sgd|aed)\b/.test(t)) return null;
    var nums = (t.replace(/(\d),(?=\d)/g, "$1").match(/\d+(?:\.\d+)?/g) || []).map(Number).filter(function (n) {
      return n > 0;
    });
    if (!nums.length) return null;
    var toLpa;
    if (crore) toLpa = function (n) { return n * 100; };
    else if (lakhWords) toLpa = function (n) { return n; };
    else {
      var monthly = /per month|a month|monthly|\/\s?month|\/\s?mo\b|\bpm\b/.test(t);
      var hourly = /\b(per hour|an hour|hourly|\/\s?hr|\/\s?hour)\b/.test(t);
      if (hourly) return null;
      toLpa = function (n) { return ((monthly ? n * 12 : n) / 100000); };
      // Bare small numbers without a unit are ambiguous.
      if (!monthly && Math.max.apply(null, nums) < 10000) return null;
    }
    var round = function (n) { return Math.round(n * 100) / 100; };
    var vals = nums.slice(0, 2).map(toLpa).map(round).filter(function (n) { return n > 0 && n <= 1000; });
    if (!vals.length) return null;
    if (/\bup ?to\b/.test(t) && vals.length === 1) return { min: null, max: vals[0] };
    var lo = Math.min.apply(null, vals);
    var hi = Math.max.apply(null, vals);
    return { min: lo, max: hi };
  }

  // ------------------------------------------------------------------ URLs

  var TRACKING = /^(utm_.*|gclid|fbclid|msclkid|dclid|mc_cid|mc_eid|_hsenc|_hsmi|trk|trkinfo|trackingid|refid|lipi|ref|referer|referrer|src|source|gh_src|lever-source.*|lever-origin|sid|xp|px|ebp|share_id|igshid|li_fat_id|originalsubdomain|alternatechannel|ved|ei|iis|iisn|from)$/i;

  function hostOf(url) {
    return safe(function () {
      return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
    }, "");
  }

  /** A stable link for a job: drops tracking parameters and list-page context. */
  function canonicalJobUrl(raw) {
    var u = safe(function () {
      return new URL(String(raw || "").trim());
    }, null);
    if (!u || !/^https?:$/.test(u.protocol)) return "";
    u.hash = "";
    var host = u.hostname.toLowerCase().replace(/^www\./, "");
    if (/(^|\.)linkedin\.com$/.test(host)) {
      var m = u.pathname.match(/\/jobs\/view\/(?:[^/]*?-)?(\d{5,})/);
      var id = u.searchParams.get("currentJobId") || (m && m[1]);
      if (id && /^\d+$/.test(id)) return "https://www.linkedin.com/jobs/view/" + id + "/";
      u.search = "";
      return u.toString();
    }
    if (/(^|\.)indeed\.[a-z.]+$/.test(host)) {
      var jk = u.searchParams.get("jk") || u.searchParams.get("vjk");
      if (jk && /^[a-z0-9]+$/i.test(jk)) return u.protocol + "//" + u.hostname + "/viewjob?jk=" + jk;
    }
    // On these the path alone identifies the job.
    if (/(^|\.)(naukri\.com|instahyre\.com|lever\.co|ashbyhq\.com|smartrecruiters\.com|wellfound\.com|greenhouse\.io|myworkdayjobs\.com|myworkdaysite\.com)$/.test(host)) {
      u.search = "";
      return u.toString();
    }
    var drop = [];
    u.searchParams.forEach(function (_v, k) {
      if (TRACKING.test(k)) drop.push(k);
    });
    drop.forEach(function (k) {
      u.searchParams.delete(k);
    });
    var out = u.toString();
    return out.length > 2000 ? out.split("?")[0] : out;
  }

  /** Comparable key for "is this the same job link?" */
  function jobUrlKey(raw) {
    var c = canonicalJobUrl(raw);
    if (!c) return "";
    return c
      .replace(/^https?:\/\//i, "")
      .replace(/^www\./i, "")
      .replace(/\/+(\?|$)/, "$1")
      .toLowerCase();
  }

  function sameJobUrl(a, b) {
    var ka = jobUrlKey(a);
    return !!ka && ka === jobUrlKey(b);
  }

  function titleCase(s) {
    return clean(s.replace(/[-_]+/g, " ")).replace(/\b([a-z])/g, function (c) {
      return c.toUpperCase();
    });
  }

  /** Company name from a career-site host ("careers.acme.co.in" → "Acme"); empty for job boards. */
  function companyFromHost(url) {
    var host = hostOf(url);
    if (!host || BOARD_HOST.test(host) || /^(localhost|\d+\.\d+\.\d+\.\d+)$/.test(host)) return "";
    var parts = host.split(".");
    if (parts.length < 2) return "";
    var label =
      parts.length >= 3 && /^(co|com|org|net|ac|gov|edu)$/.test(parts[parts.length - 2]) && parts[parts.length - 1].length === 2
        ? parts[parts.length - 3]
        : parts[parts.length - 2];
    return label.length > 1 ? titleCase(label) : "";
  }

  /** Company slug from an ATS URL path (Greenhouse, Lever, Ashby, SmartRecruiters) or Workday tenant. */
  function companyFromAtsUrl(url, site) {
    var u = safe(function () {
      return new URL(url);
    }, null);
    if (!u) return "";
    var seg = u.pathname.split("/").filter(Boolean);
    if (site === "workday") return titleCase(u.hostname.split(".")[0] || "");
    if (site === "greenhouse" && seg[0] === "embed") return titleCase(u.searchParams.get("for") || "");
    if (/^(greenhouse|lever|ashby|smartrecruiters)$/.test(site) && seg[0]) {
      var slug = decodeURIComponent(seg[0]);
      return /^[a-z0-9][\w-]*$/i.test(slug) && !/^(jobs?|careers?|embed)$/i.test(slug) ? titleCase(slug.replace(/\d+$/, "")) : "";
    }
    return "";
  }

  function detectSite(url) {
    var h = hostOf(url);
    if (!h) return "";
    if (/(^|\.)linkedin\.com$/.test(h)) return "linkedin";
    if (/(^|\.)naukri\.com$/.test(h)) return "naukri";
    if (/(^|\.)instahyre\.com$/.test(h)) return "instahyre";
    if (/(^|\.)indeed\.[a-z.]+$/.test(h)) return "indeed";
    if (/(^|\.)(wellfound\.com|angel\.co)$/.test(h)) return "wellfound";
    if (/(^|\.)greenhouse\.io$/.test(h)) return "greenhouse";
    if (/(^|\.)lever\.co$/.test(h)) return "lever";
    if (/(^|\.)ashbyhq\.com$/.test(h)) return "ashby";
    if (/(^|\.)(myworkdayjobs\.com|myworkdaysite\.com|workday\.com)$/.test(h)) return "workday";
    if (/(^|\.)smartrecruiters\.com$/.test(h)) return "smartrecruiters";
    return "";
  }

  // ------------------------------------------------------------------ label / value pairs

  /**
   * Finds a short "label → value" pair on the page, e.g. <dt>Location</dt><dd>Pune</dd>,
   * <span>Employment Type:</span> <span>Full Time</span> or <div><b>Location</b> Pune</div>.
   */
  function labelValue(scope, labels, max) {
    max = max || 150;
    var want = labels.map(function (l) {
      return l.toLowerCase();
    });
    var els = qsa(scope, "dt,th,label,span,div,p,h2,h3,h4,h5,h6,strong,b,li,td");
    for (var i = 0; i < els.length && i < 6000; i++) {
      var el = els[i];
      if (el.children.length > 2) continue;
      var own = clean(el.textContent);
      if (own.length > 40) continue;
      var key = own.replace(/[\s:：\-–]+$/, "").toLowerCase();
      if (want.indexOf(key) === -1) continue;
      var sib = el.nextElementSibling;
      while (sib && !text(sib)) sib = sib.nextElementSibling;
      var v = sib ? text(sib) : "";
      if (!v && el.parentElement) {
        var whole = text(el.parentElement);
        if (whole.indexOf(own) === 0) v = clean(whole.slice(own.length).replace(/^[\s:：\-–]+/, ""));
      }
      if (v && v.length <= max && v.toLowerCase().replace(/[:\s]+$/, "") !== key) return v;
    }
    return "";
  }

  // ------------------------------------------------------------------ schema.org JSON-LD

  function isJobPosting(node) {
    return arr(node && node["@type"]).some(function (t) {
      return typeof t === "string" && /(^|[/:#])JobPosting$/i.test(t);
    });
  }

  function collectJobs(node, out, depth) {
    if (!node || typeof node !== "object" || depth > 8) return;
    if (Array.isArray(node)) {
      node.forEach(function (n) {
        collectJobs(n, out, depth + 1);
      });
      return;
    }
    if (isJobPosting(node)) out.push(node);
    ["@graph", "mainEntity", "mainEntityOfPage", "itemListElement", "item"].forEach(function (k) {
      if (node[k] && typeof node[k] === "object") collectJobs(node[k], out, depth + 1);
    });
  }

  function jsonLdJobs(doc) {
    var out = [];
    qsa(doc, 'script[type="application/ld+json"], script[type="application/ld+json; charset=utf-8"]').forEach(function (s) {
      var raw = (s.textContent || "").trim().replace(/^<!--/, "").replace(/-->$/, "");
      if (!raw) return;
      var data = safe(function () {
        return JSON.parse(raw);
      }, null);
      // Some sites put raw newlines inside JSON strings; retry with control characters flattened.
      if (data == null) data = safe(function () {
        return JSON.parse(raw.replace(/[\u0000-\u001f]+/g, " "));
      }, null);
      if (data != null) collectJobs(data, out, 0);
    });
    return out;
  }

  function placeText(place) {
    if (!place) return "";
    if (typeof place === "string") return clean(place);
    var a = place.address || place;
    if (typeof a === "string") return clean(a);
    var country = a.addressCountry && typeof a.addressCountry === "object" ? a.addressCountry.name : a.addressCountry;
    var parts = uniq([a.addressLocality, a.addressRegion, country].map(clean).filter(Boolean));
    if (!parts.length && place.name) parts = [clean(place.name)];
    return parts.join(", ");
  }

  function joinLocations(list) {
    list = uniq(list.filter(Boolean));
    if (list.length <= 3) return list.join(" / ");
    return list.slice(0, 3).join(" / ") + " +" + (list.length - 3) + " more";
  }

  function fromJsonLd(doc, url) {
    var jobs = jsonLdJobs(doc);
    if (!jobs.length) return {};
    var job = jobs[0];
    if (jobs.length > 1) {
      // A listing page: only trust a posting that is clearly this page.
      var key = jobUrlKey(url);
      job = jobs.filter(function (j) {
        return key && j.url && jobUrlKey(j.url) === key;
      })[0];
      if (!job) return {};
    }
    var org = arr(job.hiringOrganization)[0];
    var company = typeof org === "string" ? org : org && (org.name || org.legalName);
    var website = org && typeof org === "object" ? arr(org.url).concat(arr(org.sameAs))[0] : "";
    var remote = arr(job.jobLocationType).some(function (t) {
      return /telecommute|remote/i.test(String(t));
    });
    var location = joinLocations(arr(job.jobLocation).map(placeText));
    if (!location && remote) {
      var req = joinLocations(arr(job.applicantLocationRequirements).map(function (r) {
        return clean(typeof r === "string" ? r : r && r.name);
      }));
      location = req ? "Remote (" + req + ")" : "Remote";
    }
    var emp = "";
    arr(job.employmentType).some(function (t) {
      emp = normalizeEmploymentType(String(t));
      return !!emp;
    });
    return {
      title: clean(job.title || job.name),
      company: clean(company),
      companyWebsite: typeof website === "string" && /^https?:\/\//i.test(website) ? website : "",
      location: location,
      workMode: remote ? "Remote" : normalizeWorkMode(clean(job.workplaceType || job.jobLocationType)),
      employmentType: emp,
      salary: salaryFromAmount(job.baseSalary) || salaryFromAmount(job.estimatedSalary),
      description: htmlToText(job.description, doc),
    };
  }

  // ------------------------------------------------------------------ schema.org microdata

  function fromMicrodata(doc) {
    var rootEl = qs(doc, '[itemscope][itemtype*="JobPosting"]');
    if (!rootEl) return {};
    var prop = function (scope, name) {
      var el = qs(scope, '[itemprop~="' + name + '"]');
      if (!el) return "";
      return clean(el.getAttribute("content") || el.getAttribute("datetime") || (el.tagName === "META" ? "" : el.textContent));
    };
    var orgEl = qs(rootEl, '[itemprop~="hiringOrganization"]');
    var company = orgEl ? prop(orgEl, "name") || clean(orgEl.getAttribute("content") || orgEl.textContent) : "";
    var locEl = qs(rootEl, '[itemprop~="jobLocation"]');
    var location = "";
    if (locEl) {
      location = uniq(["addressLocality", "addressRegion", "addressCountry"].map(function (n) {
        return prop(locEl, n);
      })).join(", ") || clean(locEl.getAttribute("content") || locEl.textContent);
    }
    var descEl = qs(rootEl, '[itemprop~="description"]');
    return {
      title: prop(rootEl, "title"),
      company: company.length <= 200 ? company : "",
      location: location.length <= 200 ? location : "",
      employmentType: normalizeEmploymentType(prop(rootEl, "employmentType")),
      salary: prop(rootEl, "baseSalary").slice(0, 200),
      description: descEl ? (descEl.getAttribute("content") ? htmlToText(descEl.getAttribute("content"), doc) : blockText(descEl)) : "",
    };
  }

  // ------------------------------------------------------------------ site-specific readers

  function firstMatch(texts, fn) {
    for (var i = 0; i < texts.length; i++) {
      var v = fn(texts[i]);
      if (v) return v;
    }
    return "";
  }

  var SALARY_HINT = /[₹$€£]|\b(lpa|lakhs?|lacs?|inr|usd|ctc|\/yr|\/hr|per (year|annum|month|hour))\b/i;

  var SITES = {
    linkedin: function (doc) {
      var title = pick(doc, [
        ".job-details-jobs-unified-top-card__job-title h1",
        ".job-details-jobs-unified-top-card__job-title",
        ".jobs-unified-top-card__job-title",
        "h1.top-card-layout__title",
        "h1.topcard__title",
        ".jobs-details__main-content h1",
        "h1.t-24",
      ]);
      var company = pick(doc, [
        ".job-details-jobs-unified-top-card__company-name a",
        ".job-details-jobs-unified-top-card__company-name",
        ".jobs-unified-top-card__company-name a",
        ".jobs-unified-top-card__company-name",
        "a.topcard__org-name-link",
        ".topcard__org-name-link",
        ".top-card-layout__second-subline .topcard__flavor a",
      ]);
      var location = pick(doc, [
        ".job-details-jobs-unified-top-card__primary-description-container .tvm__text",
        ".job-details-jobs-unified-top-card__bullet",
        ".jobs-unified-top-card__bullet",
        ".topcard__flavor--bullet",
      ], 160).split("·")[0].trim();
      var pills = qsa(doc, [
        ".job-details-preferences-and-skills__pill",
        ".job-details-fit-level-preferences button",
        ".job-details-jobs-unified-top-card__job-insight",
        ".jobs-unified-top-card__job-insight",
        ".jobs-unified-top-card__workplace-type",
        ".description__job-criteria-text",
        ".compensation__salary",
      ].join(",")).map(text).filter(function (t) {
        return t && t.length < 120;
      });
      var criteria = labelValue(doc, ["Employment type"]);
      return {
        title: title,
        company: company,
        location: location,
        workMode: firstMatch(pills, normalizeWorkMode),
        employmentType: normalizeEmploymentType(criteria) || firstMatch(pills, normalizeEmploymentType),
        salary: pick(doc, [".salary.compensation__salary", ".compensation__salary"]) ||
          firstMatch(pills, function (t) {
            return SALARY_HINT.test(t) ? t : "";
          }),
        description: pickBlock(doc, [
          "#job-details",
          ".jobs-description__content",
          ".jobs-description-content__text",
          ".jobs-box__html-content",
          ".show-more-less-html__markup",
          ".description__text",
        ]),
      };
    },

    naukri: function (doc) {
      var locs = qsa(doc, '[class*="jhc__location"] a, .location a, .loc a').map(text).filter(Boolean);
      var salary = pick(doc, ['[class*="jhc__salary"] span', '[class*="jhc__salary"]', ".salary"], 120);
      if (/not disclosed/i.test(salary)) salary = "";
      return {
        title: pick(doc, ['h1[class*="jd-header-title"]', '[class*="jd-header-title"]', ".jd-header-title", "h1"]),
        company: pick(doc, ['[class*="jd-header-comp-name"] a', '[class*="jd-header-comp-name"]', ".jd-header-comp-name a"], 120),
        location: locs.length ? uniq(locs).join(", ") : pick(doc, ['[class*="jhc__location"]', ".location", ".loc"], 160),
        workMode: normalizeWorkMode(pick(doc, ['[class*="jhc__wfhmode"]', '[class*="wfhmode"]'], 60)) ||
          normalizeWorkMode(labelValue(doc, ["Work mode", "Work Mode"])),
        employmentType: normalizeEmploymentType(labelValue(doc, ["Employment Type"])),
        salary: salary,
        description: pickBlock(doc, [
          '[class*="dang-inner-html"]',
          '[class*="JDC__job-description"]',
          '[class*="job-desc-container"]',
          ".job-desc",
        ]),
      };
    },

    instahyre: function (doc) {
      return {
        title: pick(doc, [".job-title", '[class*="job-title"]', ".opportunity-title", "h1"]),
        company: pick(doc, [".company-name", '[class*="company-name"]', ".employer-name"], 120),
        location: pick(doc, ["#job-locations", ".job-locations", '[class*="job-location"]', ".location"], 200) ||
          labelValue(doc, ["Location", "Locations"]),
        employmentType: normalizeEmploymentType(labelValue(doc, ["Job type", "Employment type"])),
        description: pickBlock(doc, [".job-description", "#job-description", '[class*="job-description"]', ".description"]),
      };
    },

    indeed: function (doc) {
      var header = qs(doc, "#salaryInfoAndJobType, [data-testid='jobsearch-OtherJobDetailsContainer']");
      var spans = header ? qsa(header, "span").map(text).filter(Boolean) : [];
      return {
        title: pick(doc, [
          '[data-testid="jobsearch-JobInfoHeader-title"]',
          "h1.jobsearch-JobInfoHeader-title",
          ".jobsearch-JobInfoHeader-title",
          "h1",
        ]).replace(/\s*-\s*job post$/i, ""),
        company: pick(doc, [
          '[data-testid="inlineHeader-companyName"] a',
          '[data-testid="inlineHeader-companyName"]',
          '[data-company-name="true"]',
          ".jobsearch-CompanyInfoContainer a",
        ], 120),
        location: pick(doc, [
          '[data-testid="inlineHeader-companyLocation"]',
          '[data-testid="job-location"]',
          '[data-testid="jobsearch-JobInfoHeader-companyLocation"]',
          "#jobLocationText",
        ], 160),
        workMode: firstMatch(spans, normalizeWorkMode),
        employmentType: firstMatch(spans, normalizeEmploymentType) || normalizeEmploymentType(labelValue(doc, ["Job type"])),
        salary: firstMatch(spans, function (t) {
          return SALARY_HINT.test(t) ? t.replace(/^\s*-\s*/, "") : "";
        }),
        description: pickBlock(doc, ["#jobDescriptionText", '[data-testid="jobDescriptionText"]', ".jobsearch-jobDescriptionText"]),
      };
    },

    wellfound: function (doc) {
      return {
        title: pick(doc, ['[class*="jobTitle"]', "h1"]),
        company: pick(doc, ['a[href^="/company/"] h1', 'a[href^="/company/"] h2', 'a[href*="/company/"]'], 80),
        location: labelValue(doc, ["Location", "Locations", "Hires remotely in"]),
        workMode: normalizeWorkMode(labelValue(doc, ["Remote Work Policy", "Remote policy", "Remote", "Workplace"])),
        employmentType: normalizeEmploymentType(labelValue(doc, ["Job type", "Job Type", "Employment type"])),
        salary: pick(doc, ['[class*="compensation"]', '[class*="salary"]'], 100),
        description: pickBlock(doc, ['[class*="description"]', "#job-description", "article"]),
      };
    },

    greenhouse: function (doc) {
      return {
        title: pick(doc, [".job__title h1", "h1.app-title", ".app-title", "#header h1", ".job-title", "h1"]),
        company: pick(doc, [".company-name"], 120).replace(/^at\s+/i, ""),
        location: pick(doc, [".job__location", "#header .location", ".location"], 160),
        description: pickBlock(doc, [".job__description", "#content", ".job-post-content", "#app_body .content"]),
      };
    },

    lever: function (doc) {
      var logo = qs(doc, ".main-header-logo img[alt], .main-header img[alt]");
      var sections = qsa(
        doc,
        ".posting-page .section-wrapper.page-full-width .section:not(.posting-header):not(.last-section-apply), [data-qa='job-description']",
      );
      var desc = sections.length
        ? sections
          .map(blockText)
          .filter(function (t) {
            return t && !/^apply for this job$/i.test(t);
          })
          .join("\n\n")
        : "";
      return {
        title: pick(doc, [".posting-headline h2", ".posting-header h2", "[data-qa='posting-name']"]),
        company: logo ? clean(logo.getAttribute("alt")).replace(/\s+logo$/i, "") : "",
        location: pick(doc, [".posting-categories .location", ".posting-category.location", ".sort-by-time.location"], 160),
        workMode: normalizeWorkMode(pick(doc, [".posting-categories .workplaceTypes", ".posting-category.workplaceTypes"], 60)),
        employmentType: normalizeEmploymentType(pick(doc, [".posting-categories .commitment", ".posting-category.commitment"], 60)),
        description: desc.replace(/\n*apply for this job\s*$/i, ""),
      };
    },

    ashby: function (doc) {
      return {
        title: pick(doc, ['h1[class*="title"]', ".ashby-job-posting-heading", "h1"]),
        location: labelValue(doc, ["Location"]),
        workMode: normalizeWorkMode(labelValue(doc, ["Location Type", "Workplace Type", "Remote Policy"])),
        employmentType: normalizeEmploymentType(labelValue(doc, ["Employment Type", "Type"])),
        salary: labelValue(doc, ["Compensation", "Salary"]),
        description: pickBlock(doc, ['[class*="descriptionText"]', ".ashby-job-posting-description", '[class*="description"]']),
      };
    },

    workday: function (doc) {
      var dd = function (id) {
        return pick(doc, ['[data-automation-id="' + id + '"] dd', '[data-automation-id="' + id + '"]'], 160)
          .replace(/^(locations?|time type|remote type)\s*/i, "");
      };
      return {
        title: pick(doc, ['[data-automation-id="jobPostingHeader"]', 'h2[data-automation-id="jobPostingHeader"]']),
        location: dd("locations"),
        workMode: normalizeWorkMode(dd("remoteType")),
        employmentType: normalizeEmploymentType(dd("time")),
        description: pickBlock(doc, ['[data-automation-id="jobPostingDescription"]']),
      };
    },

    smartrecruiters: function (doc) {
      var spl = qs(doc, "spl-job-location");
      return {
        title: pick(doc, ["h1.job-title", '[itemprop="title"]', "h1"]),
        company: pick(doc, ['[itemprop="hiringOrganization"] [itemprop="name"]', ".header-company-name"], 120),
        location: (spl && clean(spl.getAttribute("formattedaddress"))) || pick(doc, ['[itemprop="jobLocation"]', ".job-details .location"], 160),
        employmentType: normalizeEmploymentType(pick(doc, ['[itemprop="employmentType"]'], 60)),
        description: pickBlock(doc, ['[itemprop="description"]', ".job-sections", "#st-jobDescription"]),
      };
    },
  };

  // ------------------------------------------------------------------ generic fallback

  /** "Job Application for X at Y", "X at Y | Site", "X @ Y", "X job at Y in Z". */
  function parseTitle(raw, siteName) {
    var s = clean(raw);
    if (!s) return {};
    var parts = s.split(/\s+[|–—-]\s+/);
    while (parts.length > 1) {
      var last = parts[parts.length - 1];
      if ((siteName && last.toLowerCase() === siteName.toLowerCase()) || BOARD_NAME.test(last) || /\b(careers?|jobs?)$/i.test(last)) parts.pop();
      else break;
    }
    s = parts.join(" - ");
    var m = s.match(/^job application for\s+(.+?)\s+at\s+(.+)$/i);
    if (m) return { title: m[1], company: m[2] };
    m = s.match(/^(.+?)\s+(?:jobs?\s+|role\s+|position\s+)?(?:at|@)\s+(.+?)(?:\s+in\s+(.+))?$/i);
    if (m && m[2].length <= 80) return { title: m[1].replace(/\s+jobs?$/i, ""), company: m[2], location: m[3] || "" };
    if (parts.length === 2 && parts[1].length <= 60) return { title: parts[0], companyGuess: parts[1] };
    return { title: s };
  }

  function generic(doc, url) {
    var siteName = meta(doc, ["og:site_name", "application-name"]);
    var rawTitle = meta(doc, ["og:title", "twitter:title"]) || clean(doc.title);
    var parsed = parseTitle(rawTitle, siteName);
    var docParsed = rawTitle !== clean(doc.title) ? parseTitle(doc.title, siteName) : {};
    var h1 = pick(doc, ["main h1", "article h1", "h1"], 150);
    var host = hostOf(url);
    var siteCompany = siteName && !BOARD_NAME.test(siteName) && !BOARD_HOST.test(host) ? siteName : "";
    var location =
      labelValue(doc, ["Location", "Locations", "Job Location", "Work Location", "Office Location", "Based in"]) ||
      pick(doc, ['[itemprop="jobLocation"]', '[class*="job-location"]', '[data-testid*="location"]', '[class*="jobLocation"]'], 100);
    var workMode = normalizeWorkMode(labelValue(doc, ["Work Mode", "Workplace Type", "Workplace", "Work Type", "Work Model", "Location Type", "Remote Policy"]));
    var employmentType = normalizeEmploymentType(labelValue(doc, ["Employment Type", "Job Type", "Commitment", "Type of employment"]));
    var salary = labelValue(doc, ["Salary", "Compensation", "CTC", "Salary Range", "Pay"], 120);
    var jobDescription = pickBlock(doc, [
      '[class*="job-description"]',
      '[id*="job-description"]',
      '[class*="jobDescription"]',
      '[id*="jobDescription"]',
      '[class*="job-details"]',
    ], 60);
    var description = jobDescription || pickBlock(doc, ["article", "main", '[role="main"]'], 200) || meta(doc, ["og:description", "description"]);
    return {
      title: (parsed.company && parsed.title) || h1 || parsed.title || docParsed.title || "",
      company: parsed.company || docParsed.company || siteCompany || parsed.companyGuess || companyFromHost(url),
      location: location || parsed.location || "",
      workMode: workMode,
      employmentType: employmentType,
      salary: salary,
      description: description,
      // How sure we are this page is a single job, for the "nothing found" hint.
      signals: [parsed.company || docParsed.company, location, workMode, employmentType, salary, jobDescription].filter(Boolean).length,
    };
  }

  // ------------------------------------------------------------------ main

  var FIELDS = ["title", "company", "location", "workMode", "employmentType", "salary", "description", "companyWebsite"];

  /**
   * Reads the job on `doc`. Sources, best first: schema.org JSON-LD JobPosting, schema.org
   * microdata, site-specific selectors, then page-title / Open Graph heuristics.
   */
  function extractJob(doc, url) {
    url = url || safe(function () { return doc.location.href; }, "") || doc.URL || "";
    var site = detectSite(url);
    var sources = [
      ["json-ld", safe(function () { return fromJsonLd(doc, url); }, {})],
      ["microdata", safe(function () { return fromMicrodata(doc); }, {})],
      [site || "page", site && SITES[site] ? safe(function () { return SITES[site](doc, url); }, {}) : {}],
      ["page", safe(function () { return generic(doc, url); }, {})],
    ];
    var job = {};
    var from = {};
    FIELDS.forEach(function (f) {
      for (var i = 0; i < sources.length; i++) {
        var v = sources[i][1][f];
        if (v && String(v).trim()) {
          job[f] = String(v);
          from[f] = sources[i][0];
          return;
        }
      }
      job[f] = "";
    });

    // Company: never a job board's own name; then the ATS URL slug.
    job.company = clean(job.company).replace(/^at\s+/i, "").replace(/\s+logo$/i, "");
    if (BOARD_NAME.test(job.company)) job.company = "";
    if (!job.company && site) {
      job.company = companyFromAtsUrl(url, site);
      if (job.company) from.company = "url";
    }

    job.title = clean(job.title).replace(/\s*-\s*job post$/i, "");
    job.location = clean(job.location).replace(/^(location|locations)\s*[:\-]?\s*/i, "");
    job.salary = clean(job.salary);

    // Work mode: explicit fields first, then the location / title, then strong phrases in the description.
    if (WORK_MODES.indexOf(job.workMode) === -1) job.workMode = normalizeWorkMode(job.workMode);
    if (!job.workMode) job.workMode = normalizeWorkMode(job.location) || normalizeWorkMode(job.title) || workModeFromProse(job.description);
    if (EMPLOYMENT_TYPES.indexOf(job.employmentType) === -1) job.employmentType = normalizeEmploymentType(job.employmentType);
    if (!job.employmentType && /\bintern(ship)?\b/i.test(job.title)) job.employmentType = "Internship";
    if (!job.employmentType && /\bcontract(or)?\b/i.test(job.title)) job.employmentType = "Contract";

    var generic_ = sources[3][1];
    var found = !!job.title && (from.title !== "page" || (generic_.signals || 0) > 0);
    var canonical = canonicalJobUrl(url);
    return {
      title: cap(job.title, LIMITS.title),
      company: cap(job.company, LIMITS.company),
      location: cap(job.location, LIMITS.location),
      workMode: job.workMode,
      employmentType: job.employmentType,
      salary: cap(job.salary, LIMITS.salary),
      description: cap(job.description, LIMITS.description),
      companyWebsite: job.companyWebsite && job.companyWebsite.length <= 2000 ? job.companyWebsite : "",
      url: canonical || url,
      site: site || "generic",
      source: from.title || "",
      found: found,
    };
  }

  return {
    extractJob: extractJob,
    canonicalJobUrl: canonicalJobUrl,
    jobUrlKey: jobUrlKey,
    sameJobUrl: sameJobUrl,
    normalizeWorkMode: normalizeWorkMode,
    normalizeEmploymentType: normalizeEmploymentType,
    parseSalaryLpa: parseSalaryLpa,
    parseTitle: parseTitle,
    detectSite: detectSite,
    companyFromHost: companyFromHost,
    blockText: blockText,
    LIMITS: LIMITS,
    WORK_MODES: WORK_MODES,
    EMPLOYMENT_TYPES: EMPLOYMENT_TYPES,
  };
});
