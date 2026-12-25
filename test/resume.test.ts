// Run with: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { diffResumes } from "../src/lib/resume-diff";
import { checkEdit, factsFrom, numbersIn, unsupported } from "../src/lib/resume-grounding";
import { compareWithJob, readJob } from "../src/lib/resume-match";
import { skillsIn } from "../src/lib/resume-skills";
import { applyEdit, parseResume, plain, toLatex } from "../src/lib/resume-text";

const TEX = String.raw`\newcommand{\resumeItem}[1]{\item\small{#1}}
\begin{document}
\section{Summary}
\small{Engineer with \textbf{4+ years} building APIs in Node.js.}
\section{Technical Skills}
\begin{itemize}\small{\item{
\textbf{Frontend}{: Angular, React, Tailwind CSS} \\
\textbf{Cloud \& Databases}{: AWS (S3, Lambda), PostgreSQL, Redis} \\
}}\end{itemize}
\section{Experience}
\resumeSubheading{Acme}{2024 - Now}{Engineer}{Delhi}
\resumeItemListStart
  % TODO: check this one
  \resumeItem{Built \href{https://a.example/}{a booking site} in React, 100\% on time.}
  % keep: second
  \resumeItem{Cut query time by \textbf{25\%} ($\sim$3$\times$) with a PostgreSQL index.}
\resumeItemListEnd
\resumeSubheading{Globex}{2021 - 2024}{Developer}{Remote}
\resumeItemListStart
  \resumeItem{Added Jasmine unit tests and CI/CD pipelines.}
\resumeItemListEnd
\end{document}`;
const parsed = parseResume(TEX);
const facts = factsFrom({ skills: ["GraphQL"], headline: null, about: null }, [{ name: "Base", parsed }]);
const line = (start: string) => parsed.lines.find((l) => l.text.startsWith(start))!;
const names = (t: string) => skillsIn(t).map((s) => s.name);

test("reads the lines of a LaTeX resume, without comments or commands", () => {
  assert.deepEqual(parsed.lines.map((l) => [l.kind, l.entry ?? l.label, l.text]), [
    ["summary", null, "Engineer with 4+ years building APIs in Node.js."],
    ["skills", "Frontend", "Angular, React, Tailwind CSS"],
    ["skills", "Cloud & Databases", "AWS (S3, Lambda), PostgreSQL, Redis"],
    ["bullet", "Acme", "Built a booking site in React, 100% on time."],
    ["bullet", "Acme", "Cut query time by 25% (~3×) with a PostgreSQL index."],
    ["bullet", "Globex", "Added Jasmine unit tests and CI/CD pipelines."],
  ]);
});

test("reads skills however they are laid out, and an edit keeps the file whole", () => {
  const doc = (body: string, heading = "Skills") => `\\begin{document}\\section{${heading}}${body}\n\\section{Education} Delhi\\end{document}`;
  const balanced = (s: string) => {
    let depth = 0;
    for (let i = 0; i < s.length; i++) {
      if (s[i] === "\\") i++;
      else if (s[i] === "{") depth++;
      else if (s[i] === "}" && --depth < 0) return false;
    }
    return depth === 0;
  };
  const cases: [string, [string | null, string][], string?][] = [
    ["\nReact, Node.js, Redis", [[null, "React, Node.js, Redis"]]],
    [" React, Redis", [[null, "React, Redis"]], "Tech Stack"],
    ["\n\\small{React, Redis \\\\ Docker, AWS}", [[null, "React, Redis"], [null, "Docker, AWS"]]],
    ["\nReact, \\textbf{Node.js}, Redis", [[null, "React, Node.js, Redis"]]],
    ["\nLanguages: Go, SQL \\\\\nTools: Git", [["Languages", "Go, SQL"], ["Tools", "Git"]]],
    ["\n\\begin{tabular}{@{}ll}\nLanguages & Go, SQL \\\\\nTools: & Git \\\\ \\end{tabular}", [["Languages", "Go, SQL"], ["Tools", "Git"]]],
    ["\n\\cvitem{Languages}{Go, SQL}\n\\cvitem{Tools}{Git}", [["Languages", "Go, SQL"], ["Tools", "Git"]]],
    ["\nReact, Redis \\\\\n\\textbf{Tools}: Git, Docker \\\\\nJira, Figma", [[null, "React, Redis"], ["Tools", "Git, Docker"], [null, "Jira, Figma"]]],
    ["\n\\textbf{Tools}: \\textit{Git}, Docker \\\\\n\\textbf{Data}: SQL", [["Tools", "Git, Docker"], ["Data", "SQL"]]],
    ["\n\\vspace{2pt}", []],
  ];
  for (const [body, want, heading] of cases) {
    const tex = doc(body, heading);
    const rows = parseResume(tex).lines;
    assert.deepEqual(rows.map((l) => [l.kind, l.label, l.text]), want.map(([label, text]) => ["skills", label, text]), body);
    for (const l of rows) {
      const out = applyEdit(tex, { type: "replace", before: l.text, after: "Zig, Elm" });
      assert.ok(balanced(out), body);
      assert.deepEqual(parseResume(out).lines.map((x) => x.text), rows.map((x) => (x === l ? "Zig, Elm" : x.text)), body);
    }
  }
  // A heading that only mentions a stack isn't a skills list.
  assert.ok(parseResume(doc("\n\\textbf{Shop}: a store in React", "Full-Stack Projects")).lines.every((l) => l.kind !== "skills"));
});

test("an edit to an item keeps the braces around it", () => {
  const doc = (body: string) => `\\begin{document}\\section{Skills}\n\\begin{itemize}${body}\\end{itemize}\\end{document}`;
  const edited = (body: string) => applyEdit(doc(body), { type: "replace", before: "React, Redis", after: "Go" });
  assert.equal(edited("\\small{\\item{React, Redis\n}}"), doc("\\small{\\item{Go\n}}"));
  assert.equal(edited("\\item\\small{React, Redis}"), doc("\\item\\small{Go}"));
  assert.equal(edited("\\item\\textbf{React}, Redis"), doc("\\item Go"));
  // Moving an item leaves the group's closing brace where it is.
  assert.equal(applyEdit(doc("\\small{\\item{A}\\item{B}}"), { type: "first", before: "B" }), doc("\\small{\\item{B}\\item{A}}"));
});

test("a skill in a plain list counts as on the resume", () => {
  const plainList = parseResume("\\begin{document}\\section{Skills}\nReact, Redis\n\\section{Education} Delhi\\end{document}");
  const c = compareWithJob(readJob("Requirements\n- Strong Redis and React experience\n- Docker"), plainList, [], null);
  const state = (n: string) => c.matches.find((m) => m.skill === n)?.state;
  assert.deepEqual([state("Redis"), state("React"), state("Docker")], ["listed", "listed", "missing"]);
});

test("an edit changes only its line, keeps links and can't run LaTeX", () => {
  const before = line("Built").text;
  const out = applyEdit(TEX, { type: "replace", before, after: "Shipped **a booking site** in React & more" });
  assert.match(out, /Shipped \\textbf\{\\href\{https:\/\/a\.example\/\}\{a booking site\}\} in React \\& more/);
  assert.equal(out.replace(/\\resumeItem\{Shipped.*\n/, ""), TEX.replace(/\\resumeItem\{Built.*\n/, ""));
  assert.equal(plain(toLatex("\\input{/etc/passwd} 5% $x$")), "input/etc/passwd 5% $x$");
  assert.doesNotMatch(toLatex("\\input{x}"), /\\input/);
  for (const l of parsed.lines) assert.equal(plain(toLatex(l.text)), l.text);
  assert.throws(() => applyEdit(TEX, { type: "replace", before: "Not there", after: "x" }));
});

test("moving a line first takes its comment along", () => {
  const out = applyEdit(TEX, { type: "first", before: line("Cut").text });
  assert.deepEqual(parseResume(out).lines.filter((l) => l.entry === "Acme").map((l) => l.text.slice(0, 3)), ["Cut", "Bui"]);
  assert.ok(out.indexOf("% keep: second") < out.indexOf("Cut query"));
  assert.ok(out.indexOf("Cut query") < out.indexOf("% TODO"));
  assert.equal(out.length, TEX.length);
});

test("skill names: spellings match and look-alikes don't", () => {
  assert.deepEqual(names("ReactJS, NodeJS and Postgres"), ["React", "Node.js", "PostgreSQL"]);
  assert.deepEqual(names("JavaScript"), ["JavaScript"]);
  assert.deepEqual(names("React Native"), ["React Native"]);
  assert.deepEqual(names("Ready to go the extra mile, express yourself, rest well"), []);
  assert.deepEqual(names("Go, C++ and C#"), ["Go", "C++", "C#"]);
  assert.deepEqual(names("React/Angular"), ["React", "Angular"]);
});

test("numbers keep their unit", () => {
  assert.deepEqual(numbersIn("1,400+ schools, 20% faster, 3 × and 1.4M"), ["1400", "20%", "3x", "1.4m"]);
  assert.deepEqual(numbersIn("HTML5 and S3"), []);
});

test("an edit can't invent a number, skill, name or claim", () => {
  const cut = line("Cut");
  const bad = (after: string, quotes: string[] = []) => checkEdit(cut, after, quotes, facts).problems.join(" ");
  assert.equal(bad("With a PostgreSQL index, cut query time by 25% (~3×)."), "");
  assert.match(bad("Cut query time by 45% with a PostgreSQL index."), /the number 45%/);
  assert.match(bad("Cut query time by 25 with a PostgreSQL index."), /the number 25/);
  assert.match(bad("Cut query time by 25% with a PostgreSQL index and Kafka."), /Kafka/);
  assert.match(bad("Led the team and cut query time by 25%."), /leading people/);
  assert.match(bad("Cut query time by 25% for Infosys."), /the name Infosys/);
  assert.match(bad("Cut query time tenfold, saving millions."), /millions/);
});

test("evidence must be quoted word for word, from the same job", () => {
  const cut = line("Cut");
  const after = "Cut query time by 25% with a PostgreSQL index, behind a React site.";
  assert.equal(checkEdit(cut, after, [line("Built").text], facts).ok, true);
  assert.equal(checkEdit(cut, after, ["I used React at Acme every day"], facts).ok, false);
  // Unit tests were written at Globex, not Acme; the skills list says nothing about where.
  assert.match(checkEdit(cut, "Cut query time by 25% with a PostgreSQL index and Jasmine unit tests.", [line("Added").text], facts).problems.join(" "), /can't support a line about Acme/);
  assert.equal(checkEdit(cut, "Cut query time by 25% with a PostgreSQL index and Redis.", ["Redis"], facts).ok, false);
  // The summary may draw on everything.
  assert.equal(checkEdit(line("Engineer"), "Engineer with 4+ years building APIs in Node.js and GraphQL.", ["GraphQL"], facts).ok, true);
});

const JD = `About Initech
We love Python here.
Requirements:
- 3-6 years building REST APIs in Node.js
- React, Vue or Svelte
- SQL and Kubernetes
Nice to have
- GraphQL`;

test("reads a job description: must, nice, choices, years, company blurb", () => {
  const j = readJob(JD);
  assert.deepEqual(j.years, { min: 3, max: 6 });
  assert.deepEqual(j.requirements.filter((r) => r.must).map((r) => r.skill).sort(), ["Kubernetes", "Node.js", "REST APIs", "React", "SQL", "Svelte", "Vue"]);
  assert.deepEqual(j.requirements.filter((r) => !r.must).map((r) => r.skill), ["GraphQL"]);
});

test("compares honestly: gaps stay gaps, and nothing missing is ever suggested", () => {
  const c = compareWithJob(readJob(JD), parsed, facts, 4);
  const state = Object.fromEntries(c.matches.map((m) => [m.skill, m.state]));
  assert.deepEqual(state, { "Node.js": "listed", "REST APIs": "missing", React: "shown", Vue: "alternative", Svelte: "alternative", SQL: "covered", Kubernetes: "missing", GraphQL: "elsewhere" });
  assert.deepEqual(c.must, { met: 3, total: 5 });
  const text = c.suggestions.map((s) => s.after).join(" ");
  assert.doesNotMatch(text, /Kubernetes|REST|Vue|Svelte/);
  assert.match(text, /GraphQL/);
  let tex = TEX;
  for (const s of c.suggestions) { tex = applyEdit(tex, s.edit); assert.ok(s.reason && s.evidence); }
  const known = facts.map((f) => f.text).join("\n");
  for (const l of parseResume(tex).lines) assert.deepEqual(unsupported(l.text, known), []);
});

test("diff: words, moves, recorded reasons and unsupported facts", () => {
  const moved = applyEdit(TEX, { type: "first", before: line("Cut").text });
  const tex = applyEdit(moved, { type: "replace", before: "Angular, React, Tailwind CSS", after: "React, Angular, Kafka" });
  const known = facts.map((f) => f.text).join("\n");
  const d = diffResumes(TEX, tex, [{ before: "Angular, React, Tailwind CSS", after: "React, Angular, Kafka", reason: "The job asks for React.", evidence: [] }], known);
  assert.deepEqual(d.counts, { added: 0, removed: 0, changed: 1, moved: 1 });
  const row = d.groups.flatMap((g) => g.rows).find((r) => r.op === "changed")!;
  assert.equal(row.what, "Adds Kafka. Drops Tailwind CSS. Reordered");
  assert.equal(row.why[0].reason, "The job asks for React.");
  assert.deepEqual(row.unbacked, ["Kafka"]);
  // Of two swapped lines, the one that went up is the one that moved.
  assert.match(d.groups.flatMap((g) => g.rows).find((r) => r.op === "moved")!.after!, /^Cut query/);
  const same = diffResumes(TEX, TEX.replace("% TODO: check this one", "% done"));
  assert.equal(same.layoutOnly, true);
  assert.equal(diffResumes(TEX, TEX).layoutOnly, false);
});
