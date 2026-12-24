// Run with: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { analyseShortlisting, chanceOfGap, postingAge, validateRecords, type ShortlistApp, type ShortlistMe } from "../src/lib/shortlist";

const app = (o: Partial<ShortlistApp> = {}): ShortlistApp => ({
  company: "Acme", title: "Engineer", roleCategory: null, location: null, workMode: null, followedUp: false,
  dateApplied: "2026-10-10", dateEstimated: false, callback: false, reached: null, calledBackOn: null, rejected: false, withdrawn: false,
  portal: "Naukri", jobUrl: null, boardPosted: null,
  postedNote: null, experienceMin: null, experienceMax: null, salaryMaxLpa: null, techStack: [], resume: null, referred: false, ...o,
});
const many = (n: number, hits: number, o: Partial<ShortlistApp>) => Array.from({ length: n }, (_, i) => app({ ...o, callback: i < hits }));
const me: ShortlistMe = {
  track: "software", trackSkills: ["React", "Java", "JavaScript", "Go"], location: "New Delhi", resumesStored: 0, resumesDistinct: 0,
  experienceYears: 4, expectedCtcLpa: 17, skills: ["React", "Node.js"], resumeText: null,
};
const today = "2026-12-24";
const cause = (apps: ShortlistApp[], key: string, who = me) => analyseShortlisting(apps, who, today).causes.find((c) => c.key === key)!;
const age = (o: Partial<ShortlistApp>) => postingAge(app(o));

test("posting age: each source, and dates that can't be right", () => {
  const url = (d: string) => `https://www.naukri.com/job-listings-react-dev-acme-pune-3-to-6-years-${d}501234`;
  assert.equal(age({ jobUrl: url("011026") }), 9);
  assert.equal(age({ jobUrl: url("011026") + "?src=x" }), 9);
  assert.equal(age({ jobUrl: url("011024") }), null); // two years old: a reused link
  assert.equal(age({ jobUrl: url("311326") }), null); // no 13th month
  assert.equal(age({ jobUrl: "https://evil.example/x-naukri.com/-011026501234" }), null);
  assert.equal(age({ boardPosted: "2026-10-11" }), 0); // time zones
  assert.equal(age({ boardPosted: "2026-10-20" }), null);
  assert.equal(age({ postedNote: "posted 5 Oct" }), 5);
  assert.equal(age({ postedNote: "posted 20 Dec", dateApplied: "2027-01-02" }), 13);
  assert.equal(age({ postedNote: "Posted: 2026-10-08" }), 2);
  assert.equal(age({ postedNote: "posted the same day" }), 0);
  assert.equal(age({}), null);
});

test("Fisher's exact test matches a known value", () => {
  // Tea tasting: 3 of 4 right against 1 of 4, one-sided p = 17/70.
  const p = chanceOfGap({ label: "", n: 4, callbacks: 1 }, { label: "", n: 4, callbacks: 3 });
  assert.ok(Math.abs(p - 17 / 70) < 1e-9);
});

test("strength of wording follows the evidence", () => {
  const early = { boardPosted: "2026-10-09" }, late = { boardPosted: "2026-09-01" };
  assert.equal(cause([...many(60, 12, early), ...many(60, 1, late)], "timing").verdict, "likely");
  const maybe = cause([...many(74, 4, early), ...many(101, 1, late)], "timing"); // p = 0.10
  assert.equal(maybe.verdict, "possible");
  assert.match(maybe.finding, /about 10% of the time/);
  assert.equal(cause([...many(60, 4, early), ...many(60, 3, late)], "timing").verdict, "unlikely"); // hardly a gap
  assert.equal(cause([...many(60, 3, early), ...many(60, 3, late)], "timing").verdict, "unlikely");
  assert.equal(cause([...many(60, 1, early), ...many(60, 0, late)], "timing").verdict, "unknown"); // one callback proves nothing
  assert.equal(cause([...many(10, 3, early), ...many(200, 1, {})], "timing").verdict, "unknown"); // date known for too few
});

test("a cause that rarely applies is ruled out", () => {
  const c = cause([...many(100, 5, { experienceMin: 3, experienceMax: 6 }), ...many(4, 0, { experienceMin: 8 })], "experience");
  assert.equal(c.verdict, "unlikely");
});

test("skills: spellings match, and gaps are named", () => {
  const c = cause([...many(30, 6, { techStack: ["ReactJS", "NodeJS"] }), ...many(30, 0, { techStack: ["Java", "Spring Boot", "React"] })], "skills");
  assert.equal(c.verdict, "likely");
  assert.match(c.finding, /Java \(30\), Spring Boot \(30\)/);
  // "Java" isn't found inside "JavaScript".
  assert.match(cause(many(30, 3, { techStack: ["Java"] }), "skills", { ...me, resumeText: "JavaScript" }).finding, /Java \(30\)/);
});

test("recent applications are left out, and the parts add up", () => {
  const r = analyseShortlisting([
    ...many(30, 2, {}), ...many(5, 5, { dateApplied: "2026-12-20" }),
    app({ rejected: true }), app({ rejected: true, callback: true }),
  ], me, today);
  assert.deepEqual([r.total, r.settled, r.callbacks, r.rejected, r.silent], [37, 32, 3, 1, 28]);
});

test("nothing is claimed with few or no applications", () => {
  assert.equal(analyseShortlisting([], me, today).enough, false);
  const few = analyseShortlisting(many(19, 3, {}), me, today);
  assert.deepEqual(few.causes, []);
  assert.match(few.basis, /^This needs 20 applications .* You have 19\.$/);
});

test("the headline names what is likely, then what is only possible", () => {
  const r = (near: number, far: number) => analyseShortlisting([...many(60, near, { location: "Noida" }), ...many(60, far, { location: "Bengaluru" })], me, today);
  assert.equal(r(12, 1).headline, "Most likely: distance from the job");
  assert.equal(r(6, 1).headline, "Nothing proven yet. Main suspect: distance from the job");
  assert.equal(r(4, 4).headline, "No single cause stands out yet");
  assert.match(r(4, 4).basis, /^Based on all 120 applications /);
});

test("picking the best of several platforms gives luck several tries", () => {
  const apps = [...many(168, 6, { portal: "Naukri" }), ...many(132, 2, { portal: "LinkedIn Jobs" }), ...many(55, 1, { portal: "Acme Careers" })];
  assert.equal(cause(apps, "source").verdict, "unlikely");
  assert.equal(cause([...many(100, 30, { portal: "Naukri" }), ...many(100, 2, { portal: "LinkedIn Jobs" })], "source").verdict, "likely");
});

test("location: nearby cities and remote count as near", () => {
  const c = cause([...many(20, 6, { location: "Gurugram, Haryana" }), ...many(20, 6, { location: "Remote, India" }), ...many(40, 0, { location: "Bengaluru" })], "location");
  assert.deepEqual(c.groups.map((g) => g.n), [20, 20, 40]);
  assert.equal(c.verdict, "likely");
});

test("same resume under many names is pointed out", () => {
  const c = cause(many(30, 2, {}), "resume", { ...me, resumesStored: 129, resumesDistinct: 5 });
  assert.match(c.finding, /129 resumes saved, but only 5 different texts/);
  assert.doesNotMatch(cause(many(30, 2, {}), "resume", { ...me, resumesStored: 6, resumesDistinct: 6 }).finding, /resumes saved/);
});

test("wording never compares with an empty group", () => {
  const r = analyseShortlisting(many(40, 5, { techStack: ["Rust"], title: "Senior Engineer" }), me, today);
  for (const c of r.causes) assert.doesNotMatch(c.finding, /0 of 0|Only 40 of 40|NaN/, c.key);
});

test("bad records are dropped or have only the bad value ignored", () => {
  const job = "https://jobs.example.com/roles/123456";
  const { apps, checks } = validateRecords([
    app({ dateApplied: "2027-03-01" }),
    app({ jobUrl: job }), app({ jobUrl: `${job}/?src=mail`, callback: true }),
    app({ jobUrl: "https://careers.example.com/careers" }), app({ jobUrl: "https://careers.example.com/careers" }), // not one job's link
    app({ jobUrl: "https://x.example.com/apply?gh_jid=111111" }), app({ jobUrl: "https://x.example.com/apply?gh_jid=222222" }),
    app({ experienceMin: 8, experienceMax: 3 }), app({ salaryMaxLpa: 1500000 }), app({ salaryMaxLpa: 18 }),
    app({ location: "India" }), app({ location: "Hybrid" }), app({ location: "Pune, India" }), app({ location: "Remote, India" }),
    app({ dateEstimated: true, boardPosted: "2026-10-09" }), app({ boardPosted: "2026-11-30" }),
    app({ techStack: ["React", " react.js ", ""] }),
  ], today);
  assert.equal(apps.length, 15);
  assert.equal(apps[0].callback, true); // the duplicate's result is kept
  assert.deepEqual(checks.map((c) => c.n), [1, 1, 1, 1, 1, 1, 2]);
  assert.deepEqual(apps.filter((a) => a.location).map((a) => a.location), ["Pune, India", "Remote, India"]);
  assert.equal(apps.filter((a) => a.salaryMaxLpa !== null).length, 1);
  assert.equal(postingAge(apps.find((a) => a.dateEstimated)!), null);
  assert.equal(apps.at(-1)!.techStack.length, 1);
});

test("clean records raise nothing, and the input isn't changed", () => {
  const rows = many(30, 3, { location: "Pune", experienceMin: 3, experienceMax: 6, techStack: ["React"] });
  const before = JSON.stringify(rows);
  assert.deepEqual(validateRecords(rows, today).checks, []);
  assert.equal(JSON.stringify(rows), before);
});

test("every group's counts add up to what was compared", () => {
  const apps = [...many(40, 4, { location: "Noida", boardPosted: "2026-10-08" }), ...many(50, 2, { location: "Bengaluru", portal: "LinkedIn Jobs" }), ...many(10, 1, { location: "India" })];
  const r = analyseShortlisting(apps, me, today);
  for (const c of r.causes) {
    const n = c.groups.reduce((t, g) => t + g.n, 0);
    assert.ok(n <= c.known && c.known <= r.settled, c.key);
    for (const g of c.groups) assert.ok(g.callbacks <= g.n, c.key);
  }
  assert.equal(r.callbacks + r.rejected + r.silent, r.settled);
  assert.equal(r.causes.find((c) => c.key === "location")!.known, 90);
});

test("callbacks with the detail missing are mentioned and soften a strong claim", () => {
  const near = { location: "Noida" }, far = { location: "Bengaluru" };
  const sure = [...many(60, 12, near), ...many(60, 1, far)];
  assert.equal(cause(sure, "location").verdict, "likely");
  const gaps = cause([...sure, ...many(20, 8, {})], "location");
  assert.equal(gaps.verdict, "possible");
  assert.match(gaps.finding, /8 of your 21 callbacks aren't in this comparison/);
});

test("the strongest suspect comes first", () => {
  const r = analyseShortlisting([...many(60, 12, { location: "Noida", boardPosted: "2026-10-09" }), ...many(40, 2, { location: "Bengaluru", boardPosted: "2026-10-09" }), ...many(40, 1, { location: "Bengaluru", boardPosted: "2026-08-01" })], me, today);
  const order = r.causes.map((c) => c.verdict);
  assert.equal(order[0], "likely");
  assert.equal(order.lastIndexOf("possible") < order.indexOf("unknown") || !order.includes("possible"), true);
});
