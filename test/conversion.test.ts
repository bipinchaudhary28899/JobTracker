// Run with: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { analyseConversion, levelOf, rateRange, skillsOf, type ConversionAnswer } from "../src/lib/conversion";
import type { ShortlistApp } from "../src/lib/shortlist";
import { getTrack } from "../src/lib/tracks";

const today = "2026-12-24";
let id = 0;
const app = (o: Partial<ShortlistApp> = {}): ShortlistApp => ({
  company: `Firm ${++id}`, title: "Engineer", roleCategory: null, location: null, workMode: null, followedUp: false,
  dateApplied: "2026-11-20", dateEstimated: false, callback: false, reached: null, calledBackOn: null, rejected: false, withdrawn: false,
  portal: "Naukri", jobUrl: null, boardPosted: null, postedNote: null, experienceMin: null, experienceMax: null, salaryMaxLpa: null,
  techStack: [], resume: null, referred: false, ...o,
});
const many = (n: number, hits: number, o: Partial<ShortlistApp> = {}) =>
  Array.from({ length: n }, (_, i) => app({ ...o, callback: i < hits, reached: i < hits ? "contacted" : null }));
const run = (apps: ShortlistApp[]) => analyseConversion(apps, "software", today);
const answer = (apps: ShortlistApp[], key: ConversionAnswer["key"]) => run(apps).answers.find((a) => a.key === key)!;

test("the rate counts only applications old enough to have a reply, with an honest range", () => {
  const r = run([...many(400, 12), ...many(50, 5, { dateApplied: "2026-12-20" })]);
  assert.deepEqual([r.sent, r.settled, r.callbacks], [450, 400, 12]);
  assert.equal(r.rate.toFixed(1), "3.0");
  // Wilson 95% interval for 12 of 400.
  assert.deepEqual([r.low.toFixed(1), r.high.toFixed(1)], ["1.7", "5.2"]);
  assert.match(r.note, /between 1\.7% and 5\.2%/);
  assert.deepEqual(rateRange(0, 0), { low: 0, high: 100 });
  assert.equal(rateRange(0, 50).low, 0);
  assert.equal(rateRange(50, 50).high, 100);
});

test("too few applications: no answers, and it says what is needed", () => {
  const r = run(many(19, 5));
  assert.equal(r.enough, false);
  assert.deepEqual(r.answers, []);
  assert.match(r.basis, /needs 20 applications .* You have 19\./);
});

test("a role wins only when luck is unlikely", () => {
  const role = (a: [number, number], b: [number, number]) => answer([...many(...a, { title: "Backend Engineer" }), ...many(...b, { title: "Frontend Engineer" })], "role");
  assert.equal(role([100, 25], [100, 3]).verdict, "clear");
  assert.equal(role([100, 25], [100, 3]).answer, "Backend is ahead");
  assert.equal(role([60, 6], [60, 1]).verdict, "lead");
  assert.match(role([60, 6], [60, 1]).answer, /isn't proven$/);
  assert.match(role([60, 6], [60, 1]).detail, /luck alone would give a gap this big about \d+% of the time/);
  assert.equal(role([60, 3], [60, 3]).verdict, "even");
  assert.equal(role([60, 1], [60, 1]).verdict, "unknown");
});

test("a handful with one callback doesn't top the ranking or win", () => {
  const a = answer([...many(4, 1, { title: "Data Engineer" }), ...many(100, 4, { title: "Backend Engineer" }), ...many(100, 2, { title: "Frontend Engineer" })], "role");
  assert.deepEqual(a.groups.map((g) => g.label), ["Backend", "Frontend", "Data / AI"]);
  assert.doesNotMatch(a.answer, /Data/);
});

test("the one named as ahead always has a bar", () => {
  const common = ["Java", "Python", "Go", "AWS", "Kafka", "Redis"].flatMap((s) => many(30, 1, { techStack: [s] }));
  const a = answer([...common, ...many(12, 7, { techStack: ["Vue"] })], "stack");
  assert.match(a.answer, /^Vue is ahead/);
  assert.equal(a.groups.length, 6);
  assert.equal(a.groups[0].label, "Vue");
});

test("levels come from titles", () => {
  const of = (title: string, jobLevel: string | null = null) => levelOf({ title, jobLevel });
  for (const t of ["SDE-1 Contractual, XB Tech", "Software Dev Engineer I, Amazon University", "Software Engineer 1", "SDE I", "Junior Developer", "Graduate Trainee"]) assert.equal(of(t), 1, t);
  for (const t of ["Software Engineer II", "SDE-2", "SDE 2 - Backend", "Software Engineer II - Backend (SDE-2)", "Software Development Engineer 2"]) assert.equal(of(t), 2, t);
  for (const t of ["Software Engineer III", "Software Engineer 3", "Senior Software Engineer", "Sr. SDE", "Tech Lead", "Software Development Engineer 3 (React)"]) assert.equal(of(t), 3, t);
  // Years of experience aren't a level.
  for (const t of ["Software Engineer", "Software Engineer, Backend (3-5 years)", "Developer 3-5 yrs", "Developer (2 to 4 years)", "Engineer 2+ years", "Full Stack Developer", "Product Manager"]) assert.equal(of(t), null, t);
  assert.equal(of("Full Stack Developer", "Mid-level"), 2);
  assert.equal(of("SDE 2", "Senior"), 2); // the company's own number wins
});

test("SDE-1 and SDE-2 are compared with each other, and the rest is reported", () => {
  const a = answer([...many(60, 8, { title: "SDE 2" }), ...many(60, 0, { title: "SDE 1" }), ...many(40, 2, { title: "Senior Engineer" }), ...many(40, 1)], "level");
  assert.equal(a.verdict, "clear");
  assert.equal(a.answer, "SDE\u00a02 does better");
  assert.match(a.detail, /Your other callbacks: 2 from SDE\u00a03 or senior titles and 1 from titles without a level\./);
  assert.match(answer([...many(60, 0, { title: "SDE 2" }), ...many(60, 8, { title: "SDE 1" })], "level").answer, /^SDE\u00a01 does better/);
  assert.equal(answer([...many(41, 1, { title: "SDE 2" }), ...many(31, 0, { title: "SDE 1" }), ...many(40, 8)], "level").verdict, "unknown");
});

test("skills come from the record, else the title, and bundles are spelled out", () => {
  const known = getTrack("software").skills;
  assert.deepEqual(skillsOf({ title: "React Developer", techStack: ["nodejs", "Kafka"] }, known), ["Node.js", "Kafka"]);
  assert.deepEqual(skillsOf({ title: "Node Js Backend Developer", techStack: [] }, known), ["Node.js"]);
  assert.deepEqual(skillsOf({ title: "MERN Stack Developer", techStack: [] }, known).sort(), ["Express", "MongoDB", "Node.js", "React"]);
  assert.deepEqual(skillsOf({ title: "Java Developer", techStack: [] }, known), ["Java"]);
  assert.deepEqual(skillsOf({ title: "JavaScript Engineer", techStack: [] }, known), ["JavaScript"]);
  assert.deepEqual(skillsOf({ title: "Engineer, go to market", techStack: [] }, known), []);
  assert.match(answer([...many(40, 10, { title: "React Developer" }), ...many(40, 1, { techStack: ["Java"] })], "stack").detail, /40 of these 80 go by the job title/);
});

test("within 24 hours means the same or next day", () => {
  const posted = (postedNote: string) => ({ postedNote, dateApplied: "2026-11-20" });
  const a = answer([...many(40, 12, posted("Posted 2026-11-19")), ...many(40, 1, posted("Posted 2026-11-18"))], "speed");
  assert.deepEqual(a.groups.map((g) => g.n), [40, 40, 0]);
  assert.deepEqual([a.verdict, a.answer], ["clear", "Yes, quick ones do better"]);
  assert.equal(answer([...many(40, 1, posted("Posted 2026-11-20")), ...many(40, 12, posted("Posted 2026-11-01"))], "speed").answer, "No, later ones do better");
  assert.equal(answer(many(80, 5), "speed").answer, "Not recorded often enough");
});

test("callbacks missing from a comparison soften it", () => {
  const known = [...many(40, 12, { postedNote: "Posted 2026-11-20" }), ...many(40, 1, { postedNote: "Posted 2026-11-01" })];
  const a = answer([...known, ...many(40, 6)], "speed");
  assert.equal(a.verdict, "lead");
  assert.match(a.detail, /6 of your 19 callbacks aren't in this/);
});

test("referrals and resumes: says what is missing, then compares", () => {
  assert.equal(answer(many(50, 2), "referral").answer, "None sent with a referral yet");
  assert.equal(answer([...many(50, 2), ...many(3, 1, { referred: true })], "referral").answer, "Only 3 referred so far");
  assert.equal(answer([...many(100, 2), ...many(20, 8, { referred: true })], "referral").answer, "Yes, referrals do better");
  assert.equal(answer(many(50, 2), "resume").verdict, "unknown");
  assert.equal(answer([...many(40, 12, { resume: "Backend CV" }), ...many(40, 1, { resume: "Old CV" })], "resume").answer, "Backend CV is ahead");
});

test("companies: a repeat responder is named, and quiet ones are pointed out", () => {
  const a = answer([...many(2, 2, { company: "Acme" }), ...many(1, 1), ...many(11, 0, { company: "Globex" }), ...many(20, 0)], "company");
  assert.equal(a.answer, "Acme, with 2 callbacks from 2 applications");
  assert.equal(a.verdict, "record");
  assert.match(a.detail, /Globex \(11\)/);
  assert.match(a.todo!, /Globex has had 11 without a callback/);
  assert.equal(answer(many(30, 3), "company").answer, "3 callbacks from 3 companies");
});

test("the headline claims only what the answers support", () => {
  assert.match(run(many(100, 2)).headline, /^Nothing clearly brings more callbacks yet/);
  assert.match(run(many(100, 0)).headline, /^No callbacks to learn from yet/);
  assert.match(run([...many(100, 2), ...many(20, 8, { referred: true })]).headline, /^Your results show it: referrals do better\.$/);
  for (const r of [run(many(400, 12)), run([...many(60, 6, { title: "Backend Engineer" }), ...many(60, 1, { title: "React Developer" })])])
    assert.doesNotMatch(JSON.stringify(r), /NaN|undefined|Infinity/);
});
