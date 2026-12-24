// Run with: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { analysePlatforms, companyKey, type Outreach } from "../src/lib/platforms";
import { OTHER_SITES, platformOf, type ShortlistApp } from "../src/lib/shortlist";
import { COUNTS } from "../src/lib/visibility";

const today = "2026-12-24";
let id = 0;
const app = (o: Partial<ShortlistApp> = {}): ShortlistApp => ({
  company: `Company ${++id}`, title: "Engineer", roleCategory: null, location: null, workMode: null, followedUp: false,
  dateApplied: "2026-11-20", dateEstimated: false, callback: false, reached: null, calledBackOn: null, rejected: false, withdrawn: false,
  portal: "Naukri", jobUrl: null, boardPosted: null, postedNote: null, experienceMin: null, experienceMax: null, salaryMaxLpa: null,
  techStack: [], resume: null, referred: false, ...o,
});
/** n applications, the first `hits` of them called back. */
const many = (n: number, hits: number, o: Partial<ShortlistApp> = {}) =>
  Array.from({ length: n }, (_, i) => app({ reached: i < hits ? "contacted" : null, ...o, callback: i < hits, ...(i < hits ? {} : { reached: null }) }));
const linkedin = { portal: "LinkedIn Jobs" }, site = { portal: "Acme Careers" };
const none: Outreach = { asked: 0, saidYes: 0, saidNo: 0, toAsk: 0, habits: [], readings: [], watched: [] };
const report = (apps: ShortlistApp[], o: Partial<Outreach> = {}) => analysePlatforms(apps, { ...none, ...o }, today);
const card = (apps: ShortlistApp[], name: string, o: Partial<Outreach> = {}) => report(apps, o).cards.find((c) => c.name === name)!;
const facts = (apps: ShortlistApp[], name = "Naukri", o: Partial<Outreach> = {}) => card(apps, name, o).facts.map((f) => `${f.tone}: ${f.text}`).join("\n");

test("platforms are judged over the same weeks", () => {
  // LinkedIn did as well as Naukri this autumn; its spring applications got nothing.
  const apps = [...many(100, 4), ...many(50, 2, linkedin), ...many(100, 0, { ...linkedin, dateApplied: "2026-03-10" })];
  const r = report(apps);
  assert.match(r.basis, /^Based on the 150 applications from the last 3 months .* the same weeks\.$/);
  assert.equal(r.counted, 150);
  const li = r.cards.find((c) => c.name === "LinkedIn")!;
  assert.deepEqual([li.sent, li.counted, li.callbacks, li.verdict], [150, 50, 2, "same"]);
  assert.match(li.comparison!, /^4% got a callback, against 4% everywhere else\. That's about the same\.$/);
  // Too little lately: everything is used, and it says so.
  assert.equal(report([...many(10, 0), ...many(60, 5, { ...linkedin, dateApplied: "2026-03-10" })]).basis, "Based on all 70 applications that are at least 14 days old.");
});

test("the verdict follows the evidence", () => {
  const verdict = (a: [number, number], b: [number, number]) => card([...many(...a), ...many(...b, linkedin)], "Naukri").verdict;
  assert.equal(verdict([100, 30], [100, 2]), "better");
  assert.equal(verdict([100, 2], [100, 30]), "worse");
  assert.equal(verdict([60, 6], [60, 1]), "maybe-better"); // p = 0.06, twice for two platforms
  assert.equal(verdict([60, 1], [60, 6]), "maybe-worse");
  assert.equal(verdict([60, 7], [60, 1]), "maybe-better"); // p = 0.03, but two platforms give luck two tries
  assert.equal(verdict([60, 3], [60, 3]), "same");
  assert.equal(verdict([60, 1], [60, 1]), "unknown"); // two callbacks prove nothing
  assert.equal(verdict([19, 9], [60, 1]), "unknown"); // too few sent
});

test("the headline names a winner only when there is one", () => {
  assert.match(report([...many(100, 30), ...many(100, 2, linkedin)]).headline, /^Naukri is working better for you than the rest\./);
  assert.match(report([...many(60, 3), ...many(60, 3, linkedin)]).headline, /^No platform is clearly better/);
  assert.match(report([...many(60, 0), ...many(60, 0, linkedin)]).headline, /^No platform has brought a callback yet\.$/);
  assert.equal(report(many(60, 3)).headline, "Too early to compare platforms.");
  const interviews = (n: number) => report([...many(60, 3), ...many(60, n, { ...linkedin, reached: "interview" })]).headline;
  assert.match(interviews(1), /Your one interview came from LinkedIn\.$/);
  assert.match(interviews(2), /Both interviews came from LinkedIn\.$/);
  assert.match(interviews(3), /All 3 interviews came from LinkedIn\.$/);
  // Interviews from two places: no single one to name.
  assert.doesNotMatch(report([...many(60, 1, { reached: "offer" }), ...many(60, 1, { ...linkedin, reached: "interview" })]).headline, /came from/);
});

test("the numbers on each card add up, and nothing is counted twice", () => {
  const apps = [
    ...many(40, 3), ...many(30, 1, linkedin), ...many(5, 1, { portal: "LinkedIn Easy Apply" }), ...many(12, 1, { portal: "Instahyre" }),
    ...many(4, 0, { portal: "Indeed" }), ...many(25, 0, { ...site, rejected: true }), ...many(6, 0, { portal: null }),
    ...many(8, 8, { dateApplied: "2026-12-20" }), // too new to count
  ];
  const r = report(apps);
  assert.deepEqual(r.cards.map((c) => [c.name, c.sent, c.counted]), [["LinkedIn", 35, 35], ["Naukri", 48, 40], ["Instahyre", 12, 12], [OTHER_SITES, 29, 29]]);
  assert.equal(r.cards.reduce((n, c) => n + c.counted, 0), r.counted);
  assert.deepEqual([r.counted, r.callbacks], [116, 6]);
  assert.match(r.basis, / Another 6 don't say where they were sent\.$/);
  assert.match(r.note, /With 6 so far, /);
  for (const c of r.cards) assert.equal(c.callbacks + c.rejected + c.silent, c.counted, c.name);
});

test("a callback followed by a rejection is a callback", () => {
  const c = card([...many(30, 0), ...many(1, 1, { reached: "interview", rejected: true })], "Naukri");
  assert.deepEqual([c.callbacks, c.interviews, c.rejected, c.silent], [1, 1, 0, 30]);
  assert.equal(c.summary, "1 callback, and it became an interview");
});

test("the same job recorded twice counts once, with the furthest it got", () => {
  const job = { jobUrl: "https://jobs.example.com/roles/123456", company: "Acme" };
  for (const pair of [["contacted", "interview"], ["interview", "contacted"], [null, "interview"]] as const) {
    const twice = pair.map((reached) => app({ ...job, reached, callback: reached !== null, calledBackOn: reached && "2026-11-22" }));
    const c = card([...many(30, 0), ...twice], "Naukri");
    assert.deepEqual([c.sent, c.callbacks, c.interviews], [31, 1, 1], pair.join());
  }
});

test("how far callbacks got", () => {
  const back = (o: Partial<ShortlistApp>) => app({ callback: true, ...o });
  const six = [
    back({ company: "A", reached: "contacted" }), back({ company: "B", reached: "assessment" }),
    back({ company: "C", reached: "assessment", withdrawn: true }), back({ company: "C", reached: "assessment", withdrawn: true }),
  ];
  const text = facts([...many(30, 0), ...six]);
  assert.match(text, /bad: Called back by A, B, and C\. 3 got as far as a test and 1 a recruiter's message\. You withdrew from 2\./);
  assert.match(facts([...many(30, 0), back({ company: "A", reached: "assessment" })]), /info: Called back by A\. It got as far as a test\.$/m);
  assert.match(facts([...many(30, 0), back({ company: "A", reached: "contacted", withdrawn: true })]), /It got as far as a recruiter's message\. You withdrew from it\./);
  assert.match(facts([...many(30, 0), back({ company: "A", reached: "interview" }), back({ company: "B", reached: "contacted" })]), /good: Called back by A and B\.$/m);
  const seven = [..."ABCDEFG"].map((company) => back({ company, reached: "contacted" }));
  assert.match(facts([...many(30, 0), ...seven]), /Called back by A, B, C, D, E, and 2 more\. All of them got as far as a recruiter's message\./);
});

test("late applications are pointed out with their own results", () => {
  const late = { boardPosted: "2026-10-01" }, early = { boardPosted: "2026-11-19" };
  assert.match(facts([...many(60, 1, late), ...many(40, 4, early)]), /bad: 60% went in more than a week after the job was posted \(60 of 100\)\. 1\.7% of those got a callback, against 10% of the fresher ones\./);
  assert.match(facts([...many(60, 6, late), ...many(40, 2, early)]), /info: 60% went in .* They did no worse than the fresher ones\./);
  assert.match(facts([...many(10, 1, late), ...many(40, 2, early)]), /good: You're quick here: 80% went in within a week/);
  // A week is still in time, the eighth day isn't.
  assert.match(facts(many(40, 2, { boardPosted: "2026-11-13" })), /good: You're quick here: 100% went in within a week/);
  assert.match(facts(many(40, 2, { boardPosted: "2026-11-12" })), /bad: 100% went in more than a week after the job was posted \(40 of 40\)\.$/m);
  assert.match(facts(many(40, 2)), /missing: None of these 40 have their posting date saved, so/);
  assert.match(facts([...many(40, 2), ...many(5, 0, early)]), /missing: Only 5 of these 45 have their posting date saved/);
});

test("company names match the watchlist without matching lookalikes", () => {
  for (const [a, b] of [["Dell Technologies", "Dell"], ["Amazon", "Amazon Development Centre India Pvt. Ltd."], ["SAP", "SAP Labs India"], ["PhysicsWallah (PW)", "PhysicsWallah"], ["Hewlett-Packard Enterprise", "Hewlett Packard Enterprise"]])
    assert.equal(companyKey(a), companyKey(b), `${a} = ${b}`);
  for (const [a, b] of [["Meta", "Meta Infotech"], ["Apple", "Applect"], ["Uber", "Uberall"]]) assert.notEqual(companyKey(a), companyKey(b), `${a} ≠ ${b}`);
  assert.equal(companyKey("Global Technologies"), "globaltechnologies"); // never empty
  const watched = ["Dell", "Amazon", ...Array.from({ length: 10 }, (_, i) => `Big ${i}`)];
  assert.match(facts([...many(38, 1), ...many(2, 0, { company: "Dell Technologies" })], "Naukri", { watched }), /bad: Only 2 of these 40 went to a company on your watchlist\./);
  assert.match(facts(many(40, 1), "Naukri", { watched }), /bad: None of these 40 went/);
  assert.match(facts([...many(20, 1), ...many(12, 0, { company: "Amazon" })], "Naukri", { watched }), /good: 12 of these 32 went to companies on your watchlist\./);
  assert.doesNotMatch(facts(many(40, 1), "Naukri", { watched: ["Dell"] }), /watchlist/); // hardly a list
});

test("bulk days and piling onto one company", () => {
  const busy = many(60, 1, { dateApplied: "2026-11-30" });
  const quiet = Array.from({ length: 40 }, (_, i) => app({ dateApplied: `2026-11-0${1 + (i % 9)}`, callback: i < 4, reached: i < 4 ? "contacted" : null }));
  assert.match(facts([...busy, ...quiet]), /On days when you sent 20 or more, 1\.7% got a callback, against 10% on quieter days\./);
  const pile = facts([...many(40, 2, site), ...many(15, 1, { ...site, company: "Amazon" }), ...many(3, 0, { ...site, company: "Amazon India", rejected: true }), ...many(20, 1)], OTHER_SITES);
  assert.match(pile, /bad: 18 of these 58 went to Amazon alone, with 1 callback and 3 rejections\./);
});

test("silence is only called a no when callbacks came quickly", () => {
  const back = (days: number) => app({ callback: true, reached: "contacted", dateApplied: "2026-11-01", calledBackOn: `2026-11-${String(1 + days).padStart(2, "0")}` });
  assert.match(facts([...many(40, 0), back(1), back(2), back(7)]), /info: Every callback came within 7 days and nobody sent a rejection, so treat two quiet weeks as a no\./);
  assert.doesNotMatch(facts([...many(40, 0), back(1), back(2), back(20)]), /as a no/);
  assert.match(facts([...many(40, 0), ...many(1, 0, { rejected: true })]), /info: Almost nobody sent a rejection, so/);
  assert.doesNotMatch(facts([...many(40, 0), ...many(10, 0, { rejected: true })]), /as a no/);
});

test("asking for referrals shows up on LinkedIn, even before any application there", () => {
  const li = (o: Partial<Outreach>, apps = many(30, 1)) => { const c = card(apps, "LinkedIn", o); return { text: c.facts.map((f) => `${f.tone}: ${f.text}`).join("\n"), todo: c.todo.join("\n"), c }; };
  const a = li({ asked: 85, saidYes: 2, saidNo: 1, toAsk: 72 });
  assert.equal(a.c.summary, "No applications to count yet");
  assert.match(a.text, /bad: You asked 85 people for a referral and 2 said yes, but no application has gone in with a referral yet\./);
  assert.match(a.todo, /follow up once with the 82 who haven't said yes or no, then ask the 72 still on your list\..* apply through the referral when someone says yes\./);
  assert.match(li({ asked: 1 }).text, /You asked 1 person for a referral and nobody said yes\./);
  assert.match(li({ asked: 1 }).todo, /the 1 who hasn't said yes or no\. Start/);
  assert.match(li({ asked: 3, saidYes: 1, saidNo: 2 }).todo, /^When someone says yes, apply through the referral\.$/m);
  const used = li({ asked: 9, saidYes: 3 }, [...many(30, 1), ...many(2, 1, { ...linkedin, referred: true })]);
  assert.match(used.text, /good: You asked 9 people for a referral and 3 said yes\. 2 applications went in with a referral and 1 got a callback\./);
  assert.match(li({}, many(30, 1, linkedin)).text, /missing: No one is recorded as asked for a referral/);
  assert.equal(report(many(30, 1)).cards.some((c) => c.name === "LinkedIn"), false); // nothing at all from there
});

test("daily tasks are credited to the platform they name", () => {
  const habit = (title: string, unit: string | null, done: number, day = "2026-12-20") => ({ title, unit, day, done });
  const habits = [
    habit("Send LinkedIn connection requests", "requests", 60), habit("Send LinkedIn connection requests", "requests", 20, "2026-12-22"),
    habit("Publish a LinkedIn post", "posts", 1), habit("Reply on LinkedIn", null, 1), habit("Refresh the Naukri profile", "updates", 3),
    habit("Send LinkedIn connection requests", "requests", 500, "2026-10-01"), habit("Solve a problem", "problems", 9),
  ];
  const apps = [...many(30, 1), ...many(30, 1, linkedin)];
  const seen = (name: string, o: Partial<Outreach> = {}) => card(apps, name, { habits, ...o }).visibility;
  // Nothing saved yet: what was done in the last 30 days, and where the numbers are. A task without a unit has no amount to add up.
  assert.match(seen("LinkedIn")!.text, /^You logged 80 requests and 1 post in the last 30 days\. Only LinkedIn knows how many people found you\./);
  assert.match(seen("Naukri")!.text, /^You logged 3 updates in the last 30 days\. Only Naukri knows how many recruiters found you\./);
  assert.equal(card([...apps, ...many(12, 0, { portal: "Instahyre" })], "Instahyre").visibility, null);
  // Saved numbers are enough for a platform to be listed, even with no applications there.
  const only = analysePlatforms([], { ...none, readings: [{ key: "naukri_recruiter_actions", day: "2026-12-20", value: 4 }] }, today);
  assert.deepEqual(only.cards.map((c) => c.name), ["Naukri"]);
});

test("nothing to compare is said plainly", () => {
  assert.deepEqual(report([]).cards, []);
  assert.deepEqual(report(many(40, 2, site)).cards, []); // company sites alone
  assert.equal(report(many(40, 2)).title, "How is each platform affecting my search?");
  assert.equal(report([...many(30, 1), ...many(30, 1, linkedin)]).title, "How are LinkedIn and Naukri affecting my search?");
  assert.equal(platformOf("LinkedIn Easy Apply"), "LinkedIn");
  assert.equal(platformOf(null), null);
});

test("random records never give broken sentences or numbers that don't add up", () => {
  let seed = 7;
  const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const pick = <T,>(xs: T[]) => xs[rnd(xs.length)];
  const kinds = new Set<string>();
  for (let round = 0; round < 400; round++) {
    const back = 1 + rnd(12);
    const apps = Array.from({ length: rnd(90) }, () => {
      const reached = rnd(back) === 0 ? pick(["contacted", "assessment", "interview", "offer"] as const) : null;
      const dateApplied = new Date(Date.parse("2026-08-01") + rnd(150) * 86400_000).toISOString().slice(0, 10);
      return app({
        company: pick(["Amazon", "Dell", "Infosys", "X", `Co ${rnd(99)}`]), portal: pick(["Naukri", "LinkedIn Jobs", "Instahyre", "Acme", null]),
        dateApplied, callback: reached !== null, reached, rejected: rnd(4) === 0, withdrawn: rnd(9) === 0, referred: rnd(15) === 0,
        calledBackOn: reached && new Date(Date.parse(dateApplied) + rnd(20) * 86400_000).toISOString().slice(0, 10),
        boardPosted: rnd(2) ? new Date(Date.parse(dateApplied) - rnd(40) * 86400_000).toISOString().slice(0, 10) : null,
      });
    });
    const asked = rnd(5);
    const lately = () => new Date(Date.parse(today) - rnd(90) * 86400_000).toISOString().slice(0, 10);
    const habits = Array.from({ length: rnd(40) }, () => ({ title: pick(["Post on LinkedIn", "Refresh Naukri", "Read"]), unit: pick(["posts", "updates", null]), day: lately(), done: 1 + rnd(3) }));
    const readings = rnd(3) ? COUNTS.flatMap((c) => Array.from({ length: rnd(14) }, (_, i) => ({ key: c.key, day: new Date(Date.parse(today) - (i * 7 + rnd(5)) * 86400_000).toISOString().slice(0, 10), value: rnd(300) }))) : [];
    const r = report(apps, { asked, saidYes: Math.min(asked, rnd(3)), toAsk: rnd(3), habits, readings, watched: ["Amazon", "Dell", ...Array.from({ length: rnd(12) }, (_, i) => `W${i}`)] });
    assert.equal(r.cards.length ? r.cards.reduce((n, c) => n + c.counted, 0) : r.counted, r.counted);
    for (const c of r.cards) {
      assert.equal(c.callbacks + c.rejected + c.silent, c.counted);
      assert.ok(c.interviews <= c.callbacks && c.counted <= c.sent);
      assert.ok(c.todo.length <= 3);
      const seen = c.visibility ? [c.visibility.text, c.visibility.read ?? "", ...c.visibility.rows.flatMap((x) => [x.value ?? "", x.change?.replace(/^[+−]/, "") ?? ""])] : [];
      for (const s of [r.headline, r.basis, r.note, c.summary, c.comparison ?? "", ...c.facts.map((f) => f.text), ...c.todo, ...seen]) {
        assert.doesNotMatch(s, /NaN|undefined|null|Infinity|Invalid| 0 of | of 0\b|\b1 (applications|callbacks|rejections|people|interviews|posts|updates|days)\b|\s{2}|\.\./, s);
        if (s) assert.match(s, /^["“\dA-Z]/, s);
      }
      for (const s of [r.basis, r.note, ...c.facts.map((f) => f.text), ...c.todo, ...seen.slice(0, 1)]) assert.match(s, /\.$/, s);
      if (c.visibility) kinds.add(c.visibility.text.replace(/\d+/g, "#").replace(/^You .*? between .*?\.\s?/, "")).add(c.facts.find((f) => /a week/.test(f.text))?.tone ?? "-");
    }
  }
  // The rounds really reached the comparison of weeks, and not only the empty states.
  assert.ok(kinds.has("info") && [...kinds].some((k) => /more weekly/.test(k)), [...kinds].join("\n"));
});
