// Run with: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { analyseRejections, levelYears, type RejectionApp, type RejectionKey } from "../src/lib/rejections";
import type { ShortlistMe } from "../src/lib/shortlist";

let id = 0;
const app = (o: Partial<RejectionApp> = {}): RejectionApp => ({
  company: `Company ${++id}`, title: "Engineer", roleCategory: null, location: null, workMode: null, followedUp: false,
  dateApplied: "2026-11-10", dateEstimated: false, callback: false, reached: null, calledBackOn: null, rejected: true, withdrawn: false,
  portal: null, jobUrl: null, boardPosted: null, postedNote: null, experienceMin: null, experienceMax: null, salaryMaxLpa: null,
  techStack: [], resume: null, referred: false, jobLevel: null, lastRound: null, ...o,
});
const many = (n: number, o: Partial<RejectionApp> = {}) => Array.from({ length: n }, () => app(o));
const called = (n: number, o: Partial<RejectionApp> = {}) => many(n, { rejected: false, callback: true, reached: "contacted", ...o });
const me: ShortlistMe = {
  track: "software", trackSkills: ["React", "Java", "Python", "TypeScript", "Go"], location: null, resumesStored: 0, resumesDistinct: 0,
  experienceYears: 4, expectedCtcLpa: null, skills: ["React", "Node.js", "TypeScript"], resumeText: null,
};
const today = "2026-12-24";
const run = (apps: RejectionApp[], who = me) => analyseRejections(apps, who, today);
const cause = (apps: RejectionApp[], key: RejectionKey, who = me) => run(apps, who).causes.find((c) => c.key === key)!;

test("levels read from real titles", () => {
  assert.deepEqual(levelYears("Software Development Engineer- I, IN Smart Commerce", null), [0, 3]);
  assert.deepEqual(levelYears("SDE-1 (FTC), XB Tech & Science", null), [0, 3]);
  assert.deepEqual(levelYears("Software Engineer II - Backend (SDE-2)", null), [2, 6]);
  assert.deepEqual(levelYears("Software Applications Engineer 3", null), [5, 12]);
  assert.deepEqual(levelYears("Senior Lead Engineer", null), [8, 40]);
  assert.deepEqual(levelYears("Front-End Engineer Intern", null), [0, 1]);
  assert.equal(levelYears("Software Development Engineer, FBA - Inventory", null), null);
  assert.equal(levelYears("Lead Generation Executive", null), null);
  assert.deepEqual(levelYears("Software Engineer", "Mid-level"), [2, 6]);
});

test("too few rejections: says so and names nothing", () => {
  const r = run([...many(4), ...many(30, { rejected: false })]);
  assert.equal(r.enough, false);
  assert.equal(r.causes.length, 0);
  assert.match(r.basis, /You have 4/);
});

test("experience: likely only when such jobs also call back less", () => {
  const over = { experienceMin: 8 }, fits = { experienceMin: 3, experienceMax: 6 };
  const proven = cause([...many(40, over), ...many(20, fits), ...called(12, fits)], "experience");
  assert.equal(proven.verdict, "likely");
  assert.match(proven.finding, /40 of the 60/);
  // The same rejections, but the hard jobs call back just as often.
  assert.equal(cause([...many(40, over), ...many(20, fits), ...called(12, over), ...called(3, fits)], "experience").verdict, "unlikely");
  // Called back a little less often: not enough of a gap to blame.
  assert.equal(cause([...many(39, over), ...called(1, over), ...many(77, fits), ...called(3, fits)], "experience").verdict, "unlikely");
  assert.equal(cause([...many(8, over), ...many(4, fits)], "experience").verdict, "possible");
});

test("an old application is judged by the experience held then", () => {
  const junior = { title: "SDE I" };
  assert.equal(cause(many(6, { ...junior, dateApplied: "2025-06-10" }), "seniority").n, 0); // about 2.5 years then
  assert.equal(cause(many(6, junior), "seniority").parts.find((p) => p.label === "Too junior for you")!.n, 6);
});

test("years stated by the job win over the title", () => {
  assert.equal(cause(many(6, { title: "Senior Engineer", experienceMin: 3, experienceMax: 6 }), "seniority").n, 0);
  assert.equal(cause(many(6, { title: "Senior Engineer" }), "seniority").n, 6);
  assert.equal(cause(many(6, { experienceMin: 4 }), "experience").n, 0); // 3.9 years then: rounding
});

test("one company can't decide the answer", () => {
  const r = run([...many(30, { company: "Amazon", title: "SDE I" }), ...many(10, { title: "Engineer II" })]);
  assert.match(r.concentration!, /30 of 40 rejections \(75%\) are from Amazon/);
  const c = r.causes.find((x) => x.key === "seniority")!;
  assert.equal(c.verdict, "unlikely");
  assert.match(c.finding, /Without Amazon it is 0 of 10/);
  assert.equal(run(many(12)).concentration, null);
});

test("role: other skills are flagged, vague labels are not", () => {
  assert.equal(cause(many(6, { techStack: ["Java", "Python", "React"] }), "role").n, 6);
  assert.equal(cause(many(6, { title: "Java Developer" }), "role").n, 6);
  assert.equal(cause(many(6, { title: "React + Python Developer" }), "role").n, 0);
  const wordy = { ...me, resumeText: "Full Stack engineer using AI tools" };
  assert.equal(cause(many(6, { techStack: ["Full Stack", "AI tools"] }), "role", wordy).verdict, "unknown");
});

test("positioning: jobs that fit and still say no", () => {
  const fits = { title: "React Engineer II", experienceMin: 3 };
  const c = cause([...many(25, fits), ...called(1, fits)], "positioning");
  assert.equal(c.verdict, "possible"); // by elimination, so never "likely"
  assert.doesNotMatch(c.finding, /only one of level/);
  assert.match(cause(many(6, { title: "SDE II" }), "positioning").finding, /For 6 of the 6 only one of level/);
  assert.equal(cause([...many(25, fits), ...called(10, fits)], "positioning").verdict, "unlikely"); // the resume does get through
  assert.equal(cause([...many(25, { experienceMin: 9 }), ...many(2, fits)], "positioning").verdict, "unlikely");
  assert.equal(run(many(8)).unclear, 8);
});

test("interviews: judged by where rejections happen", () => {
  const lost = { callback: true, reached: "interview" as const, lastRound: "dsa" };
  const c = cause([...many(5), ...many(6, lost)], "interview");
  assert.equal(c.verdict, "likely");
  assert.match(c.finding, /Last round before the no: DSA round/);
  assert.equal(cause([...many(30), ...many(1, lost)], "interview").verdict, "unlikely");
  assert.equal(cause(many(6), "interview").verdict, "unknown");
  // A rejection after an interview says nothing against the resume.
  assert.equal(cause([...many(5, { title: "SDE II" }), ...many(6, { ...lost, title: "SDE II" })], "positioning").checked, 5);
});

test("no years on the profile: asks for them", () => {
  const c = cause(many(8, { experienceMin: 9, title: "Senior Engineer" }), "experience", { ...me, experienceYears: null });
  assert.equal(c.verdict, "unknown");
  assert.match(c.action, /Profile/);
});
