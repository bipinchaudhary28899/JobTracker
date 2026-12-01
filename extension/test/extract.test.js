// Unit tests for lib/extract.js against small HTML fixtures (node --test, jsdom).
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const X = require("../lib/extract.js");

const FIXTURES = path.join(__dirname, "fixtures");

function load(name, url) {
  const dom = new JSDOM(fs.readFileSync(path.join(FIXTURES, name), "utf8"), { url });
  return X.extractJob(dom.window.document, url);
}

test("JSON-LD JobPosting (@graph, salary, several locations, hybrid from description)", () => {
  const job = load("jsonld.html", "https://careers.acme.example/jobs/123?utm_source=linkedin&team=platform");
  assert.equal(job.source, "json-ld");
  assert.equal(job.title, "Senior Backend Engineer (Node.js)");
  assert.equal(job.company, "Acme Technologies");
  assert.equal(job.location, "Bengaluru, Karnataka, IN / Pune, Maharashtra, IN");
  assert.equal(job.employmentType, "Full-time");
  assert.equal(job.workMode, "Hybrid");
  assert.equal(job.salary, "INR 24,00,000 – 32,00,000 per year");
  assert.equal(job.companyWebsite, "https://acme.example");
  assert.match(job.description, /^We are hiring a backend engineer/);
  assert.match(job.description, /• Node\.js and TypeScript\n• PostgreSQL/);
  assert.doesNotMatch(job.description, /<\w+/, "no HTML tags left");
  // utm_* dropped, real query kept
  assert.equal(job.url, "https://careers.acme.example/jobs/123?team=platform");
  assert.equal(job.found, true);
});

test("JSON-LD: remote internship, escaped HTML description, monthly salary", () => {
  const job = load("jsonld-remote.html", "https://orbit.example/careers/data-analyst-intern");
  assert.equal(job.title, "Data Analyst Intern");
  assert.equal(job.company, "Orbit Labs");
  assert.equal(job.workMode, "Remote");
  assert.equal(job.location, "Remote (India)");
  assert.equal(job.employmentType, "Internship");
  assert.equal(job.salary, "INR 25,000 per month");
  assert.equal(job.description, "Analyse product data.\n\n• SQL\n• Python");
});

test("JSON-LD on a listing page with several postings is not trusted", () => {
  const job = load("jsonld-listing.html", "https://kite.example/careers");
  assert.notEqual(job.source, "json-ld");
  assert.notEqual(job.title, "iOS Engineer");
  assert.equal(job.found, false);
});

test("LinkedIn (signed-in two-pane view)", () => {
  const job = load("linkedin.html", "https://www.linkedin.com/jobs/search/?currentJobId=4012345678&keywords=node");
  assert.equal(job.site, "linkedin");
  assert.equal(job.title, "Full Stack Developer");
  assert.equal(job.company, "Zentrix");
  assert.equal(job.location, "Bengaluru, Karnataka, India");
  assert.equal(job.workMode, "Hybrid");
  assert.equal(job.employmentType, "Full-time");
  assert.equal(job.salary, "₹12L/yr - ₹18L/yr");
  assert.match(job.description, /Zentrix builds logistics software\./);
  assert.match(job.description, /You will:\nBuild React front ends\nShip Node\.js services/);
  // The search page links to the job itself.
  assert.equal(job.url, "https://www.linkedin.com/jobs/view/4012345678/");
});

test("LinkedIn (public job page)", () => {
  const job = load("linkedin-guest.html", "https://in.linkedin.com/jobs/view/qa-engineer-at-zentrix-4098765432?trk=public_jobs");
  assert.equal(job.title, "QA Engineer");
  assert.equal(job.company, "Zentrix");
  assert.equal(job.location, "Pune, Maharashtra, India");
  assert.equal(job.employmentType, "Contract");
  assert.equal(job.url, "https://www.linkedin.com/jobs/view/4098765432/");
  assert.equal(job.description, "Test our mobile apps.\n\n• Appium\n• Selenium");
});

test("Greenhouse (classic boards.greenhouse.io)", () => {
  const job = load("greenhouse.html", "https://boards.greenhouse.io/northwind/jobs/4567890?gh_src=abc");
  assert.equal(job.site, "greenhouse");
  assert.equal(job.title, "Site Reliability Engineer");
  assert.equal(job.company, "Northwind");
  assert.equal(job.location, "Hyderabad, India");
  assert.match(job.description, /What you'll do\n\n• Own Kubernetes clusters\n• Improve on-call/);
  assert.equal(job.url, "https://boards.greenhouse.io/northwind/jobs/4567890");
});

test("Greenhouse (job-boards.greenhouse.io): company from the page title", () => {
  const job = load("greenhouse-new.html", "https://job-boards.greenhouse.io/lumenpay/jobs/7654321");
  assert.equal(job.title, "Product Manager, Payments");
  assert.equal(job.company, "Lumen Pay");
  assert.equal(job.location, "Remote - India");
  assert.equal(job.workMode, "Remote");
});

test("Lever", () => {
  const job = load("lever.html", "https://jobs.lever.co/brightwave/0a1b2c3d-1111-2222-3333-444455556666?lever-source=LinkedIn");
  assert.equal(job.site, "lever");
  assert.equal(job.title, "Backend Engineer, Platform");
  assert.equal(job.company, "Brightwave");
  assert.equal(job.location, "Bengaluru");
  assert.equal(job.workMode, "On-site");
  assert.equal(job.employmentType, "Full-time");
  assert.equal(job.description, "Brightwave builds energy analytics.\n\nRequirements\n\n• Go or Java\n• Distributed systems");
  assert.equal(job.url, "https://jobs.lever.co/brightwave/0a1b2c3d-1111-2222-3333-444455556666");
});

test("Naukri (hashed CSS-module class names)", () => {
  const job = load(
    "naukri.html",
    "https://www.naukri.com/job-listings-java-developer-vertex-infotech-chennai-3-to-6-years-251125500123?src=jobsearchDesk&sid=1",
  );
  assert.equal(job.site, "naukri");
  assert.equal(job.title, "Java Developer");
  assert.equal(job.company, "Vertex Infotech");
  assert.equal(job.location, "Chennai, Bengaluru");
  assert.equal(job.workMode, "Hybrid");
  assert.equal(job.employmentType, "Full-time");
  assert.equal(job.salary, "12-18 Lacs P.A.");
  assert.deepEqual(X.parseSalaryLpa(job.salary), { min: 12, max: 18 });
  assert.equal(job.description, "Develop Spring Boot microservices.\n\n• Java 17\n• Kafka");
  assert.equal(job.url, "https://www.naukri.com/job-listings-java-developer-vertex-infotech-chennai-3-to-6-years-251125500123");
});

test("Generic fallback: Open Graph title, label/value pairs, job description block", () => {
  const job = load("generic.html", "https://nimbus.example/careers/senior-product-designer?ref=homepage");
  assert.equal(job.site, "generic");
  assert.equal(job.source, "page");
  assert.equal(job.title, "Senior Product Designer");
  assert.equal(job.company, "Nimbus");
  assert.equal(job.location, "Gurugram, India");
  assert.equal(job.employmentType, "Full-time");
  assert.equal(job.workMode, "Hybrid");
  assert.match(job.description, /^Design the Nimbus mobile banking app/);
  assert.equal(job.url, "https://nimbus.example/careers/senior-product-designer");
  assert.equal(job.found, true);
});

test("Generic fallback: document.title only", () => {
  const job = load("generic-minimal.html", "https://zeta.example/jobs/backend-developer");
  assert.equal(job.title, "Backend Developer");
  assert.equal(job.company, "Zeta");
  assert.equal(job.description, "");
});

test("Indeed", () => {
  const job = load("indeed.html", "https://in.indeed.com/viewjob?jk=abc123def456&from=serp&vjs=3");
  assert.equal(job.title, "Customer Success Manager");
  assert.equal(job.company, "Helio Software");
  assert.equal(job.location, "Bengaluru, Karnataka");
  assert.equal(job.employmentType, "Full-time");
  assert.equal(job.salary, "₹6,00,000 - ₹9,00,000 a year");
  assert.deepEqual(X.parseSalaryLpa(job.salary), { min: 6, max: 9 });
  assert.equal(job.url, "https://in.indeed.com/viewjob?jk=abc123def456");
});

test("Workday: company from the tenant host", () => {
  const job = load(
    "workday.html",
    "https://nvidia.wd5.myworkdayjobs.com/en-US/NVIDIAExternalCareerSite/job/India-Bangalore/Machine-Learning-Engineer_JR123?source=jobboard",
  );
  assert.equal(job.site, "workday");
  assert.equal(job.title, "Machine Learning Engineer");
  assert.equal(job.company, "Nvidia");
  assert.equal(job.location, "India, Bangalore");
  assert.equal(job.workMode, "Hybrid");
  assert.equal(job.employmentType, "Full-time");
});

test("SmartRecruiters (schema.org microdata)", () => {
  const job = load("smartrecruiters.html", "https://jobs.smartrecruiters.com/QuantaRetail/744000012345-sales-development-representative");
  assert.equal(job.source, "microdata");
  assert.equal(job.title, "Sales Development Representative");
  assert.equal(job.company, "Quanta Retail");
  assert.equal(job.location, "Mumbai, Maharashtra, India");
  assert.equal(job.employmentType, "Full-time");
});

test("Ashby", () => {
  const job = load("ashby.html", "https://jobs.ashbyhq.com/polarlabs/7f1e2d3c-aaaa-bbbb-cccc-111122223333");
  assert.equal(job.title, "Frontend Engineer");
  assert.equal(job.company, "Polar Labs");
  assert.equal(job.location, "Bengaluru");
  assert.equal(job.workMode, "Remote");
  assert.equal(job.employmentType, "Full-time");
  assert.deepEqual(X.parseSalaryLpa(job.salary), { min: 25, max: 35 });
});

test("long descriptions are trimmed to the limit", () => {
  const para = "<p>" + "Build reliable systems. ".repeat(400) + "</p>";
  const html = `<html><head><script type="application/ld+json">${JSON.stringify({
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: "Engineer",
    hiringOrganization: { name: "Acme" },
    description: para,
  })}</script></head><body></body></html>`;
  const dom = new JSDOM(html, { url: "https://acme.example/jobs/1" });
  const job = X.extractJob(dom.window.document, "https://acme.example/jobs/1");
  assert.ok(job.description.length <= X.LIMITS.description, "within limit");
  assert.ok(job.description.endsWith("…"));
});

test("broken JSON-LD and scripts in the page never throw", () => {
  const html = `<html><head><title>Ops Lead at Vela</title>
    <script type="application/ld+json">{ not json </script>
    <script type="application/ld+json">{"@type":"JobPosting","title":"Ops
    Lead","hiringOrganization":{"name":"Vela"}}</script></head><body><h1>Ops Lead</h1></body></html>`;
  const dom = new JSDOM(html, { url: "https://vela.example/jobs/ops" });
  const job = X.extractJob(dom.window.document, "https://vela.example/jobs/ops");
  assert.equal(job.company, "Vela");
  assert.equal(job.source, "json-ld");
});

test("injected into a page twice (as chrome.scripting does) it still works", () => {
  const dom = new JSDOM(fs.readFileSync(path.join(FIXTURES, "lever.html"), "utf8"), {
    url: "https://jobs.lever.co/brightwave/0a1b2c3d-1111-2222-3333-444455556666",
    runScripts: "outside-only",
  });
  const src = fs.readFileSync(path.join(__dirname, "..", "lib", "extract.js"), "utf8");
  dom.window.eval(src);
  dom.window.eval(src);
  const job = dom.window.eval("globalThis.JobTrackerExtract.extractJob(document, location.href)");
  assert.equal(job.title, "Backend Engineer, Platform");
  // The result must survive structured cloning back to the popup.
  assert.deepEqual(structuredClone(job), JSON.parse(JSON.stringify(job)));
});

// ------------------------------------------------------------------ helpers

test("canonicalJobUrl and sameJobUrl", () => {
  assert.equal(
    X.canonicalJobUrl("https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4012345678"),
    "https://www.linkedin.com/jobs/view/4012345678/",
  );
  assert.equal(
    X.canonicalJobUrl("https://in.linkedin.com/jobs/view/senior-engineer-at-acme-4012345678?refId=abc&trackingId=xyz"),
    "https://www.linkedin.com/jobs/view/4012345678/",
  );
  assert.equal(X.canonicalJobUrl("https://www.indeed.com/jobs?q=node&vjk=0f1e2d3c4b5a"), "https://www.indeed.com/viewjob?jk=0f1e2d3c4b5a");
  assert.equal(X.canonicalJobUrl("https://acme.example/careers?gh_jid=123&utm_medium=x#apply"), "https://acme.example/careers?gh_jid=123");
  assert.equal(X.canonicalJobUrl("chrome://extensions"), "");
  assert.ok(X.sameJobUrl("https://www.linkedin.com/jobs/view/4012345678/", "https://linkedin.com/jobs/search/?currentJobId=4012345678"));
  assert.ok(X.sameJobUrl("https://acme.example/jobs/1/", "http://www.acme.example/jobs/1?utm_source=x"));
  assert.ok(!X.sameJobUrl("https://acme.example/jobs/1", "https://acme.example/jobs/2"));
  assert.ok(!X.sameJobUrl("", ""));
});

test("parseSalaryLpa", () => {
  assert.deepEqual(X.parseSalaryLpa("₹ 10 LPA"), { min: 10, max: 10 });
  assert.deepEqual(X.parseSalaryLpa("12.5 - 18 Lacs P.A."), { min: 12.5, max: 18 });
  assert.deepEqual(X.parseSalaryLpa("INR 12,00,000 – 18,00,000 per year"), { min: 12, max: 18 });
  assert.deepEqual(X.parseSalaryLpa("₹50,000 per month"), { min: 6, max: 6 });
  assert.deepEqual(X.parseSalaryLpa("Up to 18 LPA"), { min: null, max: 18 });
  assert.deepEqual(X.parseSalaryLpa("₹1.2 Cr"), { min: 120, max: 120 });
  assert.equal(X.parseSalaryLpa("$120,000 - $150,000"), null);
  assert.equal(X.parseSalaryLpa("Not Disclosed"), null);
  assert.equal(X.parseSalaryLpa("Competitive"), null);
  assert.equal(X.parseSalaryLpa(""), null);
});

test("work mode and employment type normalisation", () => {
  assert.equal(X.normalizeWorkMode("Hybrid (2 days remote)"), "Hybrid");
  assert.equal(X.normalizeWorkMode("TELECOMMUTE"), "Remote");
  assert.equal(X.normalizeWorkMode("Work from office"), "On-site");
  assert.equal(X.normalizeWorkMode("Onsite"), "On-site");
  assert.equal(X.normalizeWorkMode("Bengaluru"), "");
  assert.equal(X.normalizeEmploymentType("FULL_TIME"), "Full-time");
  assert.equal(X.normalizeEmploymentType("Full Time, Permanent"), "Full-time");
  assert.equal(X.normalizeEmploymentType("CONTRACTOR"), "Contract");
  assert.equal(X.normalizeEmploymentType("INTERN"), "Internship");
  assert.equal(X.normalizeEmploymentType("Part-time"), "Part-time");
  for (const m of ["Remote", "Hybrid", "On-site"]) assert.ok(X.WORK_MODES.includes(m));
  for (const t of ["Full-time", "Contract", "Internship", "Part-time"]) assert.ok(X.EMPLOYMENT_TYPES.includes(t));
});

test("parseTitle patterns", () => {
  assert.deepEqual(X.parseTitle("Job Application for Data Engineer at Fable Co"), { title: "Data Engineer", company: "Fable Co" });
  assert.deepEqual(X.parseTitle("SDE II at Rapido in Bengaluru | Rapido Careers"), { title: "SDE II", company: "Rapido", location: "Bengaluru" });
  assert.equal(X.parseTitle("Platform Engineer @ Hasura").company, "Hasura");
  assert.equal(X.parseTitle("Careers | LinkedIn").company, undefined);
});
