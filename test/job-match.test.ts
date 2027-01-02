import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DISMISS_REASONS, isDismissReason, MAX_AGE_DAYS } from "../src/lib/job-advice";
import { countsToLimit, foldCopies, htmlToText, jobId, prioritise, rankJobs, readJob, sameJob, scoreJob, skillsInResume, titleLevel, type Me, type ResumeText } from "../src/lib/job-match";

const me: Me = {
  skills: ["React", "Node.js", "TypeScript", "JavaScript", "Next.js", "Angular", "Express", "MongoDB", "PostgreSQL", "AWS", "Docker", "CI/CD"],
  years: 4, location: "New Delhi", preferred: ["Delhi NCR", "Bengaluru"], workModes: ["Remote", "Hybrid", "On-site"], noticeDays: 30,
  relocate: true, contract: false, bond: false, shift: false, manages: false, qualification: "M.Tech CSE",
};
const job = (title: string, location = "Bengaluru, India") => ({ title, company: "Acme", location });
const filler = "We build software used by many teams around the world, and we care about quality, ownership and learning from each other every day.";
const posting = (...lines: string[]) => [filler, filler, ...lines].join("\n");
const score = (title: string, text: string | null, who: Me = me, resumes: ResumeText[] = []) => { const f = readJob(title, text); return { f, m: scoreJob(job(title), f, who, resumes) }; };
const needs = (text: string) => readJob("Software Engineer", posting("Requirements:", text)).must.map((n) => n.any.join("|"));

test("reads escaped HTML into lines", () => {
  assert.equal(htmlToText("&lt;p&gt;Skills &amp;amp; tools&lt;/p&gt;&lt;ul&gt;&lt;li&gt;React&lt;/li&gt;&lt;li&gt;3&amp;nbsp;years&lt;/li&gt;&lt;/ul&gt;"), "Skills & tools\n- React\n- 3 years");
});

test("alternatives are one requirement, lists are several", () => {
  assert.deepEqual(needs("- Experience with one of Java, Python, or Go"), ["java|python|go"]);
  assert.deepEqual(needs("- Strong React, Redux and Node.js"), ["react", "redux", "node"]);
  assert.deepEqual(needs("- Java or Python, and React"), ["java|python", "react"]);
  assert.deepEqual(needs("- React/Angular/Vue"), ["react|angular|vue"]);
});

test("ordinary words aren't read as skills", () => {
  assert.deepEqual(needs("- You express ideas clearly, react to change, go beyond and rest well"), []);
  assert.deepEqual(needs("- JavaScript"), ["javascript"]);
  assert.deepEqual(needs("- Go-to-market experience"), []);
});

test("hiring notices aren't requirements, and C isn't C++ or C#", () => {
  assert.deepEqual(needs("- We may use machine learning to assist in our recruitment and hiring process"), []);
  assert.deepEqual(needs("- Strong C programming"), ["c"]);
  assert.deepEqual(needs("- C# or C++"), ["csharp|cpp"]);
});

test("preferred skills don't count as required", () => {
  const f = readJob("Software Engineer", posting("Requirements:", "- React", "- Kafka is a plus", "Nice to have:", "- GraphQL"));
  assert.deepEqual(f.must.map((n) => n.any[0]), ["react"]);
  assert.deepEqual(f.nice.sort(), ["graphql", "kafka"]);
  const mixed = readJob("Engineer", posting("Requirements:", "- Mandatory Ruby or Go (e.g. Go 1.20). Kafka is a strong plus. Java is not mandatory"));
  assert.deepEqual(mixed.must.map((n) => n.any.slice().sort().join("|")), ["go|ruby"]);
  assert.deepEqual(mixed.nice.sort(), ["java", "kafka"]);
});

test("years: the main bar, ranges, degree alternatives, and not the company's age", () => {
  const y = (...l: string[]) => readJob("Software Engineer", posting("Requirements:", ...l)).years;
  assert.equal(y("- 5+ years of software development experience", "- 2+ years of React")?.min, 5);
  assert.deepEqual([y("- 3-5 years of experience")?.min, y("- 3-5 years of experience")?.max], [3, 5]);
  assert.equal(y("- Bachelor's degree and 6 years of experience, or a Master's degree and 4 years")?.min, 4);
  assert.equal(readJob("Software Engineer (5-7) YOE", null).years?.min, 5);
  assert.equal(y("- Five or more years of experience")?.min, 5);
  assert.equal(readJob("Software Engineer", posting("About us:", "- 25 years of experience in payments", "Requirements:", "- React")).years, null);
});

test("too few years caps the score even when every skill matches", () => {
  const text = (n: number) => posting("Requirements:", `- ${n}+ years of experience`, "- React, Node.js and TypeScript");
  const fits = score("Software Engineer II", text(4)).m, stretch = score("Software Engineer", text(5)).m, far = score("Software Engineer", text(8)).m;
  assert.ok(fits.score >= 95, String(fits.score));
  assert.ok(stretch.score <= 74 && stretch.blocker);
  assert.ok(far.score <= 35 && /8\+ years/.test(far.blocker!));
});

test("a main language the student lacks caps the score", () => {
  const { m } = score("Backend Engineer", posting("Requirements:", "- 3+ years of experience", "- Strong Java and Spring Boot", "- PostgreSQL, Docker, AWS and MongoDB"));
  assert.ok(m.score <= 45, String(m.score));
  assert.match(m.blocker!, /Java|Spring/);
});

test("one known language out of several offered is enough", () => {
  const { m } = score("Software Engineer", posting("Requirements:", "- 3+ years of experience", "- Proficiency in at least one of Java, Python, or JavaScript"));
  assert.equal(m.blocker, null);
  assert.deepEqual(m.missing, []);
});

test("a language given only as an example can be met by another one", () => {
  const { f, m } = score("Software Engineer II", posting("Requirements:", "- 3+ years of experience", "- At least one modern language such as Java, C++, or C#"));
  assert.deepEqual(f.stack, []);
  assert.equal(m.blocker, null);
  assert.deepEqual(m.missing, []);
  assert.ok(m.checks.some((c) => c.status === "check" && /something close/.test(c.text)));
  assert.deepEqual(needs("- Proficient in object-oriented languages (i.e. Java , C#)"), ["java|csharp"]);
});

test("work that is mostly in another language is capped, even if one listed language is known", () => {
  const { m } = score("Software Engineer", posting("You'll work mostly in Python or Go.", "Our services are written in Python.", "Requirements:", "- 3+ years of experience", "- Familiarity with Python, Go, Ruby or JavaScript"));
  assert.ok(m.score <= 58, String(m.score));
  assert.match(m.blocker!, /Mainly Python/);
});

test("a short description counts when it names skills", () => {
  assert.equal(readJob("Engineer", "Requirements:\n- 3-5 years of experience\n- Strong in React, TypeScript and Node.js\n- PostgreSQL or MySQL").read, true);
  assert.equal(readJob("Engineer", "Please visit our careers page to read the whole description and to apply for this position today.").read, false);
});

test("a posting that names no skills isn't a perfect match", () => {
  const { m } = score("Software Development Engineer II", posting("Basic qualifications:", "- 3+ years of professional software development experience", "- Experience programming with at least one software programming language"));
  assert.ok(m.score > 70 && m.score < 90, String(m.score));
  assert.equal(m.parts.find((p) => p.key === "skills")!.value, null);
});

test("title only: says so, and is never 'apply immediately'", () => {
  const { m } = score("React Developer", null);
  assert.equal(m.titleOnly, true);
  assert.equal(prioritise(m, { ageDays: 0, companyPriority: 1, contacts: 2, openAtCompany: 0, applied: null }).advice, "read");
});

test("conditions are checked against saved answers", () => {
  const contract = score("React Developer (Contract)", posting("Requirements:", "- 3+ years of experience with React"));
  assert.ok(contract.m.score <= 45 && /contract/i.test(contract.m.blocker!));
  const unsaved = score("React Developer (Contract)", posting("Requirements:", "- 3+ years of experience with React"), { ...me, contract: null });
  assert.equal(unsaved.m.blocker, null);
  assert.ok(unsaved.m.checks.some((c) => c.status === "check" && /Contract/.test(c.text)));
  assert.equal(readJob("Engineer", posting("Requirements:", "- Experience with smart contracts and API contract testing")).flags.length, 0);
});

test("a student with no profile gets unknowns, not a crash or a high score", () => {
  const { m } = score("React Developer", posting("Requirements:", "- 3+ years with React"), { ...me, skills: [], years: null, location: null, preferred: [], qualification: null });
  assert.equal(m.score, 70);
  assert.equal(m.blocker, null);
});

test("levels in titles", () => {
  assert.equal(titleLevel("SDE-2, Payments")?.name, "Level 2");
  assert.equal(titleLevel("Software Development Engineer III")?.name, "Level 3");
  assert.equal(titleLevel("Sr. Engineer")?.name, "Senior");
  assert.equal(titleLevel("Member of Technical Staff"), null);
  assert.equal(titleLevel("Software Engineer"), null);
});

test("the resume that shows most of the asked skills is picked, and what it leaves out is named", () => {
  const resumes: ResumeText[] = [
    { names: ["cv_base", "cv_acme"], companies: [null, "Acme"], skills: skillsInResume("\\textbf{React}, Angular, \\href{https://x.y/java}{site}") },
    { names: ["cv_backend"], companies: ["Other"], skills: ["node", "postgres", "docker"] },
  ];
  const backend = readJob("Backend Engineer", posting("Requirements:", "- Node.js, PostgreSQL, Docker and AWS"));
  const r = scoreJob(job("Backend Engineer"), backend, me, resumes).resume!;
  assert.equal(r.name, "cv_backend");
  assert.equal(r.percent, 75);
  assert.deepEqual(r.add, ["AWS"]);
  const ui = readJob("Frontend Engineer", posting("Requirements:", "- React"));
  assert.equal(scoreJob(job("Frontend Engineer"), ui, me, resumes).resume!.name, "cv_acme");
  assert.ok(!resumes[0].skills.includes("java"), "a link isn't a skill");
});

test("the same job across boards, but not every opening with one title", () => {
  const at = (company: string, title: string, url: string, location = "Bengaluru") => ({ company, title, url, location });
  assert.equal(sameJob(at("Acme Pvt Ltd", "SDE II, Payments", "https://linkedin.com/jobs/view/4504067142"), at("Acme", "Software Development Engineer 2 - Payments", "https://acme.com/jobs/123456")), "same");
  assert.equal(sameJob(at("Amazon", "SDE II", "https://www.amazon.jobs/en/jobs/10614382"), at("Amazon", "SDE II", "https://www.amazon.jobs/en/jobs/10613545")), null);
  assert.equal(sameJob(at("Amazon", "SDE II", "https://www.amazon.jobs/en/jobs/10614382/sde-ii"), at("Amazon", "Something else", "https://www.amazon.jobs/jobs/10614382")), "same");
  assert.equal(sameJob(at("Acme", "Senior Software Engineer", "https://naukri.com/x-1"), at("Acme", "Senior Software Engineer", "https://acme.com/2")), "likely");
  assert.equal(sameJob(at("Acme", "Software Engineer, Backend (3-5 years)", "https://a.com/1"), at("Acme", "Software Engineer - Backend (3-5) YOE", "https://b.com/2")), "likely");
  assert.equal(sameJob(at("Acme", "Payments Engineer", "https://a.com/1", "Pune"), at("Acme", "Payments Engineer", "https://b.com/2", "Chennai")), null);
  assert.equal(sameJob(at("Acme", "Payments Engineer", "https://a.com/1"), at("Zenith", "Payments Engineer", "https://a.com/1")), null);
  assert.equal(jobId("https://x.wd1.myworkdayjobs.com/en-US/jobs/job/Pune/Software-Engineer_R0139731"), "r0139731");
});

test("the same text in another city gives the same fingerprint", () => {
  const text = (city: string) => posting("Requirements:", `- React, based in ${city}`, filler, filler);
  assert.equal(readJob("Engineer", text("Pune")).print, readJob("Engineer", text("Bengaluru")).print);
  assert.notEqual(readJob("Engineer", text("Pune")).print, readJob("Engineer", `${text("Pune")} Kafka team`).print);
});

test("advice: fresh strong matches first, then limits per company", () => {
  const { m } = score("Software Engineer II", posting("Requirements:", "- 3+ years of experience", "- React and Node.js"));
  const c = { ageDays: 1, companyPriority: 1, contacts: 0, openAtCompany: 0, applied: null };
  assert.equal(prioritise(m, c).advice, "now");
  assert.equal(prioritise(m, { ...c, ageDays: 3 }).advice, "now");
  assert.equal(prioritise(m, { ...c, ageDays: 7 }).advice, "now");
  assert.equal(prioritise(m, { ...c, ageDays: 8 }).advice, "low");
  assert.ok(prioritise(m, c).priority > prioritise(m, { ...c, ageDays: 6 }).priority, "newer still ranks first");
  assert.equal(prioritise(m, { ...c, ageDays: null }).advice, "apply");
  assert.equal(prioritise(m, { ...c, ageDays: null, seenDays: 20 }).advice, "low");
  assert.equal(prioritise(m, { ...c, ageDays: null, seenDays: 0 }).advice, "apply");
  assert.equal(prioritise(m, { ...c, openAtCompany: 2 }).advice, "low");
  assert.match(prioritise(m, { ...c, openAtCompany: 2 }).why, /2 open applications here from the last 30 days$/);
  assert.match(prioritise(m, { ...c, openAtCompany: 3, undatedAtCompany: 1 }).why, /3 open applications here from the last 30 days, counting 1 without a date$/);
  assert.equal(prioritise(m, { ...c, applied: { certain: true, where: "You applied" } }).advice, "done");
  assert.equal(prioritise(m, { ...c, applied: { certain: false, where: "Maybe" } }).advice, "low");
  assert.ok(prioritise(m, { ...c, contacts: 1 }).priority > prioritise(m, c).priority);

  const row = (company: string, priority: number, openAtCompany = 0) => ({ company, priority, score: priority, openAtCompany, advice: "now" as const, why: "" });
  const ranked = rankJobs([row("Acme", 80), row("Acme", 90), row("Acme", 85), row("Zen", 70, 1), row("Zen", 60, 1)]);
  assert.deepEqual(ranked.map((r) => `${r.company}${r.priority}:${r.advice}`), ["Acme90:now", "Acme85:now", "Zen70:now", "Acme80:low", "Zen60:low"]);
});

test("a job listed twice shows the copy that was read, not the one with nothing known about it", () => {
  const copy = (id: string, url: string, o: object = {}) => ({
    id, company: "Acme", title: "Senior Engineer, Payments", location: "Bengaluru", url, status: "new", facts: {} as { print?: string | null },
    titleOnly: false, advice: "low" as const, priority: 60, score: 70, copies: [] as { location: string | null; url: string }[], ...o,
  });
  const fold = (...jobs: ReturnType<typeof copy>[]) => foldCopies(jobs.map((j): ReturnType<typeof copy> => ({ ...j, copies: [] })));
  // The company changed its links, so the board's list no longer matches the older copy and it stays unread.
  const old = copy("old", "https://acme.test/opportunity/8440001?gh_jid=8440001", { titleOnly: true });
  const now = copy("now", "https://acme.test/job-listing/?gh_jid=8440001", { facts: { print: "p1" }, advice: "skip", priority: 20, score: 35 });
  for (const jobs of [[old, now], [now, old]]) {
    const kept = fold(...jobs);
    assert.deepEqual(kept.map((j) => [j.id, j.copies.map((c) => c.url)]), [["now", [old.url]]]);
  }
  // Among copies that were read, the best one still stands for the job.
  const city = copy("city", "https://acme.test/job-listing/?gh_jid=8440002", { facts: { print: "p1" }, location: "Pune" });
  assert.deepEqual(fold(now, city, old).map((j) => [j.id, j.copies.length]), [["city", 2]]);
  // One saved and one new stay apart, and so do different jobs with one title.
  assert.equal(fold(now, { ...old, status: "saved" }).length, 2);
  assert.equal(fold(now, copy("other", "https://acme.test/job-listing/?gh_jid=8440003")).length, 2);
});

const advise = (m: ReturnType<typeof scoreJob>) => prioritise(m, { ageDays: 0, companyPriority: null, contacts: 0, openAtCompany: 0, applied: null });

test("a job below the student's level isn't marked Apply", () => {
  const text = (years: string) => posting("Requirements:", `- ${years} of experience`, "- React, Node.js and TypeScript");
  const starter = score("Software Development Engineer I", text("0 - 3 years")).m;
  assert.equal(advise(starter).advice, "low");
  assert.match(advise(starter).why, /Below your level: asks for 0 to 3 years, you have 4/);
  assert.equal(advise(score("SDE 1", posting("Requirements:", "- React, Node.js and TypeScript")).m).advice, "low", "the title is enough");
  // A year over is close enough to apply, but not at once.
  const near = advise(score("Frontend Engineer", text("1-3 years")).m);
  assert.equal(near.advice, "apply");
  assert.match(near.why, /1 to 3 years, you have 4/);
  for (const ok of ["1 - 4 years", "3-5 years", "3+ years"]) assert.equal(advise(score("Software Engineer", text(ok)).m).advice, "now", ok);
  const fresher = { ...me, years: 1 };
  assert.equal(advise(score("Software Development Engineer I", text("0 - 3 years"), fresher).m).advice, "now", "right for someone starting out");
});

test("a role in another field isn't marked Apply, unless the student works in it", () => {
  const plain = posting("Requirements:", "- 3+ years of experience", "- Programming in at least one language", "- Strong communication");
  for (const t of ["Data and AI Engineer", "System Software Engineer", "Senior Systems Software Engineer", "Linux Software Engineer", "Cloud Infrastructure / Platform Engineer - FinOps", "Machine Learning Engineer", "Android Developer", "SDET II", "DevOps Engineer"])
    assert.equal(advise(score(t, plain).m).advice, "low", t);
  for (const t of ["Software Engineer II", "Full Stack Engineer, Cloud Infrastructure", "Software Engineer - AI", "Distributed Systems Software Engineer", "Platform Software Engineer", "Software Engineer, Knowledge Catalog Data Products"])
    assert.equal(advise(score(t, plain).m).advice, "now", t);
  assert.equal(advise(score("DevOps Engineer", plain, { ...me, skills: [...me.skills, "Terraform"] }).m).advice, "now");
});

test("only languages the student doesn't have: read it first, not Apply", () => {
  const { m } = score("Software Engineer", posting("Requirements:", "- 3+ years of experience", "- At least one programming language (e.g., Java, C, C++)"));
  assert.equal(advise(m).advice, "read");
  assert.match(advise(m).why, /Java, C, C\+\+/);
  assert.equal(advise(score("Software Engineer", posting("Requirements:", "- 3+ years of experience", "- A language such as Java, Python or JavaScript")).m).advice, "now");
});

test("knowing Docker doesn't cover a choice of languages", () => {
  assert.deepEqual(needs("- Java, Kotlin, Python, Docker or Kubernetes"), ["java|kotlin|python", "docker|kubernetes"]);
  assert.deepEqual(needs("- Java, Python or Node.js"), ["java|python|node"]);
});

test("requirements outside a usual list are read", () => {
  const above = readJob("Engineer", posting("Java development experience is required.", "Requirements:", "- 3+ years of experience"));
  assert.deepEqual(above.must.map((n) => n.any[0]), ["java"]);
  const preferred = readJob("Engineer", posting("Qualifications", "Preferred Qualifications:", "- 7+ year of experience in coding", "- Programming in any of C++/C#/Java"));
  assert.equal(preferred.years?.min, 7);
  assert.deepEqual(preferred.must.map((n) => n.any.length), [3]);
  // With real requirements, or as a bonus list, they stay optional.
  assert.equal(readJob("Engineer", posting("Requirements:", "- 3+ years of experience", "Preferred Qualifications:", "- 7+ years of experience")).years?.min, 3);
  assert.equal(readJob("Engineer", posting("What we need to see:", "- 8 + years of proven experience", "Ways to stand out from the crowd:", "- Rust")).years?.min, 8);
  const para = readJob("Engineer", `${filler} Our company grows every year. `.repeat(4) + "What we ask for BS in computer science or equivalent work experience 6+ years of cloud experience Strong fundamentals in distributed systems Proficiency in Java, Scala, Go or other languages Experience with public clouds (AWS, Azure or GCP)");
  assert.equal(para.years?.min, 6);
  assert.ok(para.must.some((n) => n.any.join() === "java,scala,go"), JSON.stringify(para.must));
});

test("strong wording says what the work is in, wherever it stands", () => {
  const { m } = score("Software Engineer", posting("The ideal candidate has strong expertise in modern C++ development.", "Requirements:", "- 2+ years of experience", "Preferred Qualifications:", "- Strong proficiency in C, C++, and Python"));
  assert.match(m.blocker ?? "", /Mainly C\+\+/);
  assert.equal(advise(m).advice, "low");
});

test("senior titles are recognised, and judged against the student's own years", () => {
  const at = (t: string, company?: string) => titleLevel(t, company)?.name ?? null;
  assert.equal(at("Vice President, Software Engineering", "Mastercard"), "Vice President");
  assert.equal(at("VP Engineering"), "Vice President");
  assert.equal(at("Vice President - Java", "JPMorgan Chase & Co"), "Vice President (at a bank)");
  assert.equal(at("Senior Vice President, Engineering", "Citi"), "Vice President");
  assert.equal(at("Director of Engineering"), "Director");
  assert.equal(at("Associate Director, Software"), "Director");
  assert.equal(at("Head of Engineering"), "Head");
  assert.equal(at("Software Engineer IV"), "Level 4");
  assert.equal(at("Software Engineering LMTS", "Salesforce"), "Lead");
  assert.equal(at("Software Engineering PMTS", "Salesforce"), "Principal");
  // Words that only look like a level.
  for (const t of ["Software Engineer, Active Directory", "Headless CMS Engineer", "Software Engineer, Head Office Systems", "Software Engineer, Chief Data Office", "Assistant Vice President", "AVP - Full Stack"]) assert.equal(at(t), null, t);
  const text = posting("Requirements:", "- React, Node.js and TypeScript", "- Strong leadership");
  const vp = score("Vice President, Software Engineering", text).m;
  assert.ok(vp.score <= 45 && /12\+ years/.test(vp.blocker!), JSON.stringify(vp.blocker));
  assert.equal(score("Director of Engineering", text, { ...me, years: 15 }).m.blocker, null, "right for someone with 15 years");
});

test("a company's own level codes count only there", () => {
  assert.deepEqual([titleLevel("Software Engineering IC4", "Microsoft")?.name, titleLevel("Software Engineering IC4", "Microsoft")?.min], ["Senior (IC4 at Microsoft)", 4]);
  assert.equal(titleLevel("Software Engineering IC5", "Microsoft")?.min, 10);
  assert.equal(titleLevel("Software Developer 4", "Oracle")?.min, 6);
  for (const t of ["Software Engineering IC4", "Software Engineer L5", "Software Engineer E4", "Software Engineer 4"]) assert.equal(titleLevel(t, "Acme"), null, t);
});

test("a language in the title is asked for, and C isn't read into other words", () => {
  const text = posting("Requirements:", "- 3+ years of experience", "- Good communication");
  const lang = (t: string) => readJob(t, text).must.flatMap((n) => n.any);
  for (const t of ["Senior Software Engineer - C", "Software Engineer (C)", "C Developer", "Software Engineer, C"]) {
    assert.deepEqual(lang(t), ["c"], t);
    assert.ok(score(t, text).m.score <= 45 && /Needs C,/.test(score(t, text).m.blocker!), t);
  }
  assert.deepEqual(lang("Software Engineer - C/C++"), ["c", "cpp"]);
  assert.deepEqual(lang("Software Engineer - C++"), ["cpp"]);
  assert.deepEqual(lang("Software Engineer - C#"), ["csharp"]);
  for (const t of ["Engineer - Series C startup", "Objective-C Engineer", "Engineer, C-suite Tools", "Software Engineer I/C", "Software Engineer - B2C", "Software Engineer, Tower C"]) assert.ok(!lang(t).includes("c"), t);
  assert.equal(score("Software Engineer - C", text, { ...me, skills: [...me.skills, "C programming"] }).m.blocker, null, "fine for someone who knows C");
  assert.equal(score("Software Engineer (Java/Node.js)", text).m.blocker, null, "one of the two is enough");
});

test("without years or skills in the posting: read it first, and it says what's missing", () => {
  const noYears = advise(score("Full Stack Engineer", posting("Requirements:", "- React, Node.js and TypeScript")).m);
  assert.equal(noYears.advice, "read");
  assert.match(noYears.why, /Couldn't find how many years it asks for/);
  const noSkills = advise(score("Software Engineer", posting("Requirements:", "- 3+ years of experience", "- Strong communication")).m);
  assert.equal(noSkills.advice, "read");
  assert.match(noSkills.why, /which skills it needs/);
  assert.equal(advise(score("Software Engineer II", posting("Requirements:", "- 3+ years of experience", "- Experience programming with at least one software programming language")).m).advice, "now", "any language is an answer");
});

test("years are found in lines that are partly a preference, under other headings and in the introduction", () => {
  const y = (...l: string[]) => readJob("Software Engineer", posting(...l)).years?.text;
  assert.equal(y("Requirements:", "- 5-8 years of software engineering experience, preferably in backend"), "5-8 years");
  assert.equal(y("Requirements:", "- 5+ years of administration; 8+ years preferred."), "5+ years");
  assert.equal(y("Requirements:", "- 5+ years of React, preferred"), undefined);
  assert.equal(y("What You Need to Bring", "- 8+ years of frontend engineering experience"), "8+ years");
  assert.equal(y("The ideal candidate with 5+ years of hands-on experience can apply.", "Requirements:", "- React"), "5+ years");
  assert.equal(y("We have 12 years of experience in payments.", "Requirements:", "- React"), undefined);
  assert.equal(y("Requirements:", "- Bachelor's degree (4+ years)", "- 3 to 6 years of experience"), "3 to 6 years");
});

test("a short bullet that names a skill is a requirement, not a heading", () => {
  const f = readJob("Engineer", posting("What you will bring", "• Strong C/C++ programming skills - mandatory", "• 3+ years of experience"));
  assert.deepEqual(f.must.map((n) => n.any.join("|")), ["c|cpp"]);
  assert.deepEqual(readJob("Engineer", posting("Requirements", "Strong Java skills", "React experience")).must.map((n) => n.any[0]), ["java", "react"]);
  assert.deepEqual(readJob("Engineer", posting("Skills: React, Node.js")).must.map((n) => n.any[0]), ["react", "node"]);
});

test("only open applications from the last 30 days count towards a company's limit", () => {
  const now = Date.parse("2027-01-02T10:00:00Z");
  assert.equal(countsToLimit("2027-01-02", now), true);
  assert.equal(countsToLimit("2026-12-03", now), true, "30 days ago");
  assert.equal(countsToLimit("2026-12-02", now), false, "31 days ago");
  assert.equal(countsToLimit(null, now), true, "no date might be new");
});

test("the phone app shows the same reasons and the same number of days", () => {
  const app = readFileSync("mobile/src/components/OpeningMatch.tsx", "utf8");
  for (const [k, label] of Object.entries(DISMISS_REASONS)) assert.ok(app.includes(`${k}: "${label}"`), k);
  assert.ok(app.includes(`MAX_AGE_DAYS = ${MAX_AGE_DAYS};`));
  assert.ok(!isDismissReason("toString") && !isDismissReason("") && isDismissReason("low_pay"));
});
