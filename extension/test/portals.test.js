// Unit tests for lib/portals.js (local host matching) and the pure parts of lib/common.js.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../lib/portals.js");
require("../lib/common.js"); // sets globalThis.JobTracker
const JT = globalThis.JobTracker;

// A slice of the presets the web app seeds for every student.
const PORTALS = [
  { id: "li", name: "LinkedIn Jobs", url: "https://www.linkedin.com/jobs/" },
  { id: "nk", name: "Naukri", url: "https://www.naukri.com/" },
  { id: "ih", name: "Instahyre", url: "https://www.instahyre.com/" },
  { id: "in", name: "Indeed", url: "https://in.indeed.com/" },
  { id: "wf", name: "Wellfound", url: "https://wellfound.com/jobs" },
  { id: "gg", name: "Google Careers", url: "https://www.google.com/about/careers/applications/jobs/results" },
  { id: "nv", name: "NVIDIA", url: "https://nvidia.wd5.myworkdayjobs.com/NVIDIAExternalCareerSite" },
  { id: "hn", name: "HN Who's Hiring", url: "https://news.ycombinator.com/submitted?id=whoishiring" },
  { id: "ad", name: "Adobe", url: "https://careers.adobe.com/" },
  { id: "no", name: "No address", url: null },
];

const match = (url) => (P.findPortal(PORTALS, url) || {}).id || null;

test("matches a portal by host, including country subdomains and deeper pages", () => {
  assert.equal(match("https://www.naukri.com/job-listings-java-developer-123?src=x"), "nk");
  assert.equal(match("https://naukri.com/"), "nk");
  assert.equal(match("https://www.instahyre.com/job-123-backend-engineer-at-acme/"), "ih");
  assert.equal(match("https://www.indeed.com/viewjob?jk=1"), "in");
  assert.equal(match("https://in.linkedin.com/jobs/view/123/"), "li");
  assert.equal(match("https://careers.adobe.com/us/en/job/R123"), "ad");
});

test("a portal saved with a path only matches job pages on that site", () => {
  assert.equal(match("https://www.linkedin.com/jobs/search/?keywords=react"), "li");
  assert.equal(match("https://www.linkedin.com/feed/"), null);
  assert.equal(match("https://wellfound.com/company/acme/jobs/123-backend"), "wf");
  assert.equal(match("https://www.google.com/about/careers/applications/jobs/results/123-swe"), "gg");
  assert.equal(match("https://www.google.com/search?q=jobs"), null);
  assert.equal(match("https://nvidia.wd5.myworkdayjobs.com/en-US/NVIDIAExternalCareerSite/job/India/ML_JR1"), "nv");
  assert.equal(match("https://news.ycombinator.com/item?id=1"), null);
});

test("never matches unrelated or look-alike hosts", () => {
  assert.equal(match("https://notnaukri.com/"), null);
  assert.equal(match("https://naukri.com.evil.example/"), null);
  assert.equal(match("https://adobe.com/"), null);
  assert.equal(match("chrome://newtab"), null);
  assert.equal(match("not a url"), null);
  assert.equal(P.findPortal([], "https://www.naukri.com/"), null);
  assert.equal(P.findPortal(null, "https://www.naukri.com/"), null);
});

test("the more specific portal wins", () => {
  const list = [
    { id: "root", name: "Acme", url: "https://acme.example/" },
    { id: "jobs", name: "Acme Jobs", url: "https://acme.example/careers" },
  ];
  assert.equal(P.findPortal(list, "https://acme.example/careers/123").id, "jobs");
  assert.equal(P.findPortal(list, "https://acme.example/blog").id, "root");
});

test("normalizeServer", () => {
  assert.equal(JT.normalizeServer(""), "http://localhost:3100");
  assert.equal(JT.normalizeServer("localhost:3100/"), "http://localhost:3100");
  assert.equal(JT.normalizeServer("jobs.example.com"), "https://jobs.example.com");
  assert.equal(JT.normalizeServer("https://jobs.example.com/tracker/"), "https://jobs.example.com/tracker");
  assert.throws(() => JT.normalizeServer("ftp://x.example"));
  assert.throws(() => JT.normalizeServer("https://user:pw@x.example"));
  assert.ok(JT.isDefaultServer("http://localhost:3100"));
  assert.ok(!JT.isDefaultServer("http://localhost:3000"));
  assert.equal(JT.originPattern("https://jobs.example.com:8443/tracker"), "https://jobs.example.com:8443/*");
});

test("dayKey uses the student's time zone", () => {
  const at = new Date("2026-11-30T20:00:00Z"); // 01:30 on 1 Dec in India
  assert.equal(JT.dayKey("Asia/Kolkata", at), "2026-12-01");
  assert.equal(JT.dayKey("America/New_York", at), "2026-11-30");
  assert.match(JT.dayKey("Not/AZone", at), /^\d{4}-\d{2}-\d{2}$/);
});
