// Decides which jobs are worth applying to: reads a posting's description, compares it with the
// student's profile and resumes, and says how well it fits and why. Pure functions, no database
// (test/job-match.test.ts); src/lib/openings.ts feeds them.
//
// It is a rule-based estimate of fit, not a chance of being shortlisted. Three things keep it honest:
//  - What the posting doesn't say counts as "unknown" (a neutral share), never as a match.
//  - A real gap (years, main language, another field, a junior role) caps the score, however many keywords match.
//  - "Java, Python or similar" is met by any one of them; only firm requirements count as missing.

import { ADVICE, MAX_AGE_DAYS, type Advice } from "./job-advice";

/** Raise when reading a description changes, so saved facts are worked out again. */
export const FACTS_VERSION = 3;

// ---------------------------------------------------------------- skills

type Kind = "language" | "frontend" | "backend" | "data" | "cloud" | "other";
type Skill = { key: string; label: string; re: RegExp; kind: Kind; family?: string; implies?: string[] };
const skill = (key: string, label: string, re: RegExp, kind: Kind, family?: string, implies?: string[]): Skill => ({ key, label, re, kind, family, implies });

// Case matters where the word is also ordinary English (Go, React, Express, Swift, REST).
const SKILLS: Skill[] = [
  skill("javascript", "JavaScript", /\bjava\s?script\b|\bES6\b|(?<![.\w])(?<!node |next |react |vue |nest )JS\b/i, "language"),
  skill("typescript", "TypeScript", /\btype\s?script\b/i, "language", undefined, ["javascript"]),
  skill("java", "Java", /\bjava\b(?!\s?script)/i, "language"),
  skill("python", "Python", /\bpython\b/i, "language"),
  skill("go", "Go", /\b[Gg]olang\b|\bGo\b(?=\s*(?:[,/;.)]|$|or\b|and\b|lang))|(?<=[,/]\s?|\bin |\bor )Go\b(?![- ]?to\b)/m, "language"),
  skill("csharp", "C#/.NET", /\bC#|\.NET\b|\bASP\.NET/i, "language"),
  skill("c", "C", /(?<![\w+#.&-])C\b(?=\s*(?:\/\s*C\+\+|,\s*C\+\+|\)|programming|language))|C\x01/, "language"),
  skill("cpp", "C++", /\bC\+\+/i, "language"),
  skill("ruby", "Ruby", /\bruby\b/i, "language"),
  skill("php", "PHP", /\bphp\b|\blaravel\b/i, "language"),
  skill("kotlin", "Kotlin", /\bkotlin\b/i, "language"),
  skill("swift", "Swift", /\bSwift\b/, "language"),
  skill("scala", "Scala", /\bscala\b/i, "language"),
  skill("rust", "Rust", /\bRust\b/, "language"),
  skill("react", "React", /\bReact(?:\.?js)?\b(?!\s*Native)|\breactjs\b/, "frontend", "ui", ["javascript", "html"]),
  skill("angular", "Angular", /\bangular(?:\.?js)?\b/i, "frontend", "ui", ["javascript", "typescript", "html"]),
  skill("vue", "Vue", /\bvue(?:\.?js)?\b/i, "frontend", "ui", ["javascript", "html"]),
  skill("nextjs", "Next.js", /\bnext\.?js\b/i, "frontend", undefined, ["react"]),
  skill("reactnative", "React Native", /\breact[\s-]?native\b/i, "frontend"),
  skill("redux", "Redux", /\bredux\b/i, "frontend", undefined, ["react"]),
  skill("html", "HTML/CSS", /\bhtml5?\b|\bcss3?\b/i, "frontend"),
  skill("tailwind", "Tailwind CSS", /\btailwind\b/i, "frontend", undefined, ["html"]),
  skill("webpack", "Webpack/Vite", /\bwebpack\b|\bvite\b|module federation/i, "frontend"),
  skill("node", "Node.js", /\bnode\.?\s?js\b|\bNode\b(?!s)/, "backend", undefined, ["javascript", "rest"]),
  skill("express", "Express", /\bexpress\.?js\b|(?<!American )\bExpress\b(?=\s*(?:[,/;.)]|$|or\b|and\b))/m, "backend", "nodefw", ["node"]),
  skill("nestjs", "NestJS", /\bnest\.?js\b/i, "backend", "nodefw", ["node", "typescript"]),
  skill("spring", "Spring Boot", /\bspring(?:\s?boot)?\b(?!\s?(?:20|semester))/i, "backend", undefined, ["java"]),
  skill("django", "Django/FastAPI", /\bdjango\b|\bfastapi\b|\bflask\b/i, "backend", undefined, ["python"]),
  skill("rest", "REST APIs", /\bREST(?:ful)?\b|\brest(?:ful)? apis?\b/, "backend"),
  skill("graphql", "GraphQL", /\bgraphql\b/i, "backend"),
  skill("grpc", "gRPC", /\bgrpc\b/i, "backend"),
  skill("microservices", "Microservices", /\bmicro[\s-]?services?\b/i, "backend"),
  skill("kafka", "Kafka", /\bkafka\b/i, "backend", "queue"),
  skill("rabbitmq", "RabbitMQ", /\brabbit\s?mq\b/i, "backend", "queue"),
  skill("sql", "SQL", /\bSQL\b|relational database/i, "data"),
  skill("postgres", "PostgreSQL", /\bpostgres(?:ql)?\b/i, "data", "rdbms", ["sql"]),
  skill("mysql", "MySQL", /\bmysql\b/i, "data", "rdbms", ["sql"]),
  skill("oracle", "Oracle/SQL Server", /\boracle (?:db|database|sql)\b|\bsql server\b|\bPL\/?SQL\b/i, "data", "rdbms", ["sql"]),
  skill("nosql", "NoSQL", /\bno-?sql\b/i, "data"),
  skill("mongodb", "MongoDB", /\bmongo(?:db)?\b/i, "data", "docdb", ["nosql"]),
  skill("dynamodb", "DynamoDB", /\bdynamo\s?db\b/i, "data", "docdb", ["nosql"]),
  skill("cassandra", "Cassandra", /\bcassandra\b/i, "data", undefined, ["nosql"]),
  skill("redis", "Redis", /\bredis\b/i, "data"),
  skill("elasticsearch", "Elasticsearch", /\belastic\s?search\b|\bopensearch\b/i, "data"),
  skill("spark", "Spark", /\b(?:apache |py)spark\b|\bSpark\b/, "data"),
  skill("aws", "AWS", /\bAWS\b|amazon web services/i, "cloud", "cloud", ["cloud"]),
  skill("azure", "Azure", /\bazure\b/i, "cloud", "cloud", ["cloud"]),
  skill("gcp", "GCP", /\bGCP\b|google cloud/i, "cloud", "cloud", ["cloud"]),
  skill("cloud", "Cloud", /\bcloud (?:platform|service|technolog|infrastructure|environment|provider|native)|\bpublic cloud\b/i, "cloud"),
  skill("docker", "Docker", /\bdocker\b|containeri[sz]/i, "cloud"),
  skill("kubernetes", "Kubernetes", /\bkubernetes\b|\bk8s\b/i, "cloud"),
  skill("terraform", "Terraform", /\bterraform\b/i, "cloud"),
  skill("cicd", "CI/CD", /\bCI\s?\/\s?CD\b|continuous (?:integration|delivery|deployment)|\bjenkins\b|github actions/i, "cloud"),
  skill("ml", "Machine learning", /\bmachine learning\b|\bpytorch\b|\btensorflow\b/i, "other"),
  skill("llm", "LLMs / AI features", /\bLLMs?\b|large language model|generative ai|\bgen\s?ai\b|\bRAG\b|agentic/i, "other"),
];
const BY_KEY = new Map(SKILLS.map((s) => [s.key, s]));
const label = (key: string) => BY_KEY.get(key)?.label ?? key;
const isLanguage = (k: string) => BY_KEY.get(k)?.kind === "language";

/** Skills named in a text, in the order they appear. */
function findSkills(text: string): { key: string; at: number; end: number }[] {
  const hits: { key: string; at: number; end: number }[] = [];
  for (const s of SKILLS) {
    const m = s.re.exec(text);
    if (m) hits.push({ key: s.key, at: m.index, end: m.index + m[0].length });
  }
  return hits.sort((a, b) => a.at - b.at);
}

/** Everything someone with these skills also has: Next.js brings React, which brings JavaScript. */
function withImplied(keys: Iterable<string>) {
  const out = new Set<string>();
  const add = (k: string) => {
    if (out.has(k)) return;
    out.add(k);
    BY_KEY.get(k)?.implies?.forEach(add);
  };
  for (const k of keys) add(k);
  return out;
}

/**
 * "Senior Software Engineer - C", "Developer (C)": a C that stands alone in a title is the language. Not
 * C++ or C#, nor the C of "Series C", "Objective-C", "I/C" or "C-suite". Marked so the skill rule above sees it.
 */
const C_IN_TITLE = /(^\s*|\s[-–—|]\s*|[,(:&]\s*|(?<!\b[A-Z])\/\s?|\b(?:and|or|in)\s+)C(?=\s*$|\s+[-–—|]|\s*[,)/:&]|\s+(?:and|or|[Dd]eveloper|[Ee]ngineer|[Pp]rogrammer)\b)/g;
const markC = (title: string) => title.replace(C_IN_TITLE, "$1C\x01");
const skillsInTitle = (title: string) => skillsInText(markC(title));

/** LaTeX source to words, so commands and links aren't read as skills. */
const plainTex = (tex: string) =>
  tex.replace(/(?<!\\)%.*$/gm, " ").replace(/\\href\{[^}]*\}/g, " ").replace(/\\(?:usepackage|documentclass|input|definecolor)(?:\[[^\]]*\])?\{[^}]*\}/g, " ")
    .replace(/\\([#&%$_])/g, "$1").replace(/\\[a-zA-Z]+\*?/g, " ").replace(/[{}]/g, " ");
export const skillsInText = (text: string) => findSkills(text).map((h) => h.key);
export const skillsInResume = (tex: string) => skillsInText(plainTex(tex));

// ---------------------------------------------------------------- reading a description

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "'", lsquo: "'", ndash: "-", mdash: "-", bull: "-", middot: "-", hellip: "...", ldquo: '"', rdquo: '"' };
const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e: string) => {
    if (e[0] !== "#") return ENTITIES[e.toLowerCase()] ?? all;
    const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : " ";
  });

/** A posting's HTML (sometimes escaped twice) as plain text, one line per paragraph or bullet. */
export function htmlToText(html: string, max = 20000) {
  let s = html;
  if (/&lt;\/?[a-z]/i.test(s)) s = decode(s);
  s = s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<li[^>]*>/gi, "\n- ").replace(/<\/?(?:p|div|br|ul|ol|h\d|tr|section)[^>]*>/gi, "\n").replace(/<[^>]+>/g, "");
  return decode(s).replace(/[\u00a0\u2007\u202f\t]/g, " ").replace(/[\u2010-\u2015]/g, "-").replace(/[\u200b-\u200d\ufeff\u0000]/g, "")
    .split("\n").map((l) => l.replace(/ {2,}/g, " ").trim()).filter(Boolean).join("\n").slice(0, max);
}

type Section = "must" | "nice" | "duties" | "skip";
const HEADINGS: [Section, RegExp][] = [
  ["nice", /nice[\s-]to[\s-]have|preferred|good[\s-]to[\s-]have|bonus|desir(?:ed|able)|extra credit|added advantage|stand out|\bpluses\b/i],
  ["skip", /about (?:us|the company|our company|[A-Z]\w+)$|benefits|perks|what we offer|we offer|equal opportunit|our culture|compensation|why (?:join|work)|life at|accommodation|privacy|disclaimer/i],
  ["must", /what (?:do |will )?you(?:'ll)? need to (?:bring|have|succeed)|needed to succeed|you will (?:need|bring)$|requirement|qualification|must[\s-]have|(?:what|who) (?:you|we)(?:'ll| will|'re| are)? ?(?:bring|need|have|looking for|look for)?$|who you are|skills|need to see|you have|you bring|you.ll (?:need|bring)|looking for|minimum|experience|expertise|ideal candidate/i],
  ["duties", /responsibilit|what you.?ll (?:do|be doing)|what you will do|the role|role overview|job description|key job|day[\s-]to[\s-]day|your impact|the opportunity|about the (?:job|role|team|position)/i],
];
const headingOf = (line: string): Section | null => {
  const t = line.replace(/^[-*•\s]+/, "").replace(/[:\s-]+$/, "");
  if (t.length > 70 || t.split(" ").length > 9 || /[.;,]$/.test(t) || (/^-/.test(line) && !/:\s*$/.test(line))) return null;
  if (/\d\s*\+?\s*(?:years|yrs)/i.test(t)) return null;
  // "Strong Java skills" on a line of its own is a requirement, not the start of a list.
  if (!/:\s*$/.test(line) && skillsInText(t).length) return null;
  return HEADINGS.find(([, re]) => re.test(t))?.[0] ?? null;
};
/** "Skills: Java, Kafka": the heading and what it asks for on one line. */
const INLINE = /^((?:\S+ ){0,3}\S+):\s+(\S.*)$/;
/** Every kind of bullet as "- ", and a bullet alone on its line joined to its text (a short line there is a heading). */
const evenBullets = (text: string) => text.replace(/^[•·▪●◦*]\s*|^o\s+(?=[A-Z])/gm, "- ").replace(/^-\s*\n(?=\S.{40})/gm, "- ");
const SOFT = /\b(?:a|an added|definite|big|strong) plus\b|\bnice to have\b|\bpreferred\b|\bpreferably\b|\bbonus\b|\badvantage(?:ous)?\b|\bdesirable\b|\bgood to have\b|\bnot (?:required|mandatory|necessary)\b|\boptional\b/i;
/** Between sentences, but not after "e.g." or "i.e.". */
const SENTENCE = /(?<=[.;])(?<!\b[ei]\.\s?[eg]\.)\s+(?=[A-Z(])/;
/** Some boards send the whole posting as one paragraph: its bullets still start like this. */
const RUN_ON = 400;
const BULLET = /(?<=[a-z\d)+]) (?=(?:Experience|Proficien(?:cy|t)|Strong|Solid|Deep|Expertise|In-depth|Familiar(?:ity)?|Knowledge|Understanding|Hands-on|Ability|Excellent|Good|Bachelor|Master|BS\b|\d{1,2}\+? years|What You|Who You|Nice to Have|Preferred)\b)/;
/** Outside the requirements list too, this is one. */
const REQUIRED = /\b(?:is|are) (?:required|mandatory|a must)\b|\bmust[\s-]have\b/i;
/** Notices about the hiring itself ("we may use machine learning to review applicants"), not the job. */
const LEGAL = /equal (?:employment )?opportunit|reasonable accommodation|(?:recruitment|recruiting|hiring) (?:and \w+ )?process|(?:qualified|all) applicants|applicants (?:&|and) employees|regardless of (?:race|gender)/i;
const EXAMPLES = /\b(?:such as|eg|ie|like|including|(?:one|any|some)(?: or more)? of|at least one|similar|equivalent|etc)\b/i;
/** The list is only examples, so another language could do as well. */
const OPEN = /\b(?:such as|eg|like|including|similar|equivalent|comparable|etc)\b/i;

/** One requirement: met by any of `any`. `open`: those were only examples ("a language such as Java"). */
export type Need = { any: string[]; open?: boolean };
export type JobFacts = {
  v: number;
  /** Firm requirements; `nice` are the preferred ones. */
  must: Need[];
  nice: string[];
  /** The languages and frameworks the job is mainly about, most important first. */
  stack: string[];
  years: { min: number; max: number | null; text: string } | null;
  degree: "bachelor" | "master" | "phd" | null;
  flags: Flag[];
  /** It asks for any programming language, whichever one that is. */
  anyLanguage?: boolean;
  /** The same text gives the same value, whatever city it's posted for. */
  print: string | null;
  /** False when there was no description to read, only the title. */
  read: boolean;
};
export type Flag = "contract" | "immediate" | "bond" | "shift" | "manager";

const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12 };
const N = String.raw`(\d{1,2}(?:\.\d)?|one|two|three|four|five|six|seven|eight|nine|ten|twelve)`;
const YEARS = new RegExp(String.raw`\b${N}\s*\+?\s*(?:\(\d+\)\s*)?(?:(?:-|to|and)\s*${N}\s*\+?\s*)?(?:or more\s+|plus\s+)?(?:years?|yrs?)\b`, "gi");
const num = (s: string) => WORDS[s.toLowerCase()] ?? Number(s);

/** The years a line asks for. "Bachelor's with 5 years or Master's with 3" asks for the smaller. */
function yearsIn(raw: string) {
  // "Bachelor's degree (4+ years)" is how long the degree takes.
  const line = raw.replace(/\b(degree|diploma)\s*\([^)]*\b(?:years?|yrs?)\)/gi, "$1");
  const all = [...line.matchAll(YEARS)].map((m) => ({ min: num(m[1]), max: m[2] ? num(m[2]) : null, text: m[0].trim() })).filter((y) => y.min <= 20 && (y.max === null || y.max >= y.min));
  if (!all.length) return null;
  const either = /\bor\b/i.test(line) && /bachelor|master|ph\.?d|degree|b\.?\s?tech|m\.?\s?tech/i.test(line);
  return all.reduce((a, b) => ((either ? b.min < a.min : b.min > a.min) ? b : a));
}

/** The years in a line that is partly a preference: "5-8 years of experience, preferably in backend" asks for 5. */
function firmYears(line: string) {
  if (!SOFT.test(line)) return yearsIn(line);
  const parts = line.split(/[,;]\s+|\s+-\s+/);
  // "5+ years of Java, preferred": the preference is about all of it.
  if (parts.some((c) => /^\W*(?:(?:is|are|strongly|highly) )*(?:preferred|desirable|optional|(?:a |an )?(?:plus|bonus|advantage)|nice to have|good to have)\W*$/i.test(c))) return null;
  return yearsIn(parts.filter((c) => !SOFT.test(c)).join("; "));
}
/** "We have 15 years of experience" is about the company. */
const OURS = /\b(?:we|we've|our|us|company|founded|years ago|over the (?:last|past)|for the (?:last|past))\b/i;
const ANY_LANGUAGE = /\b(?:one|any)(?: or more)?(?: of)?(?: [^\s,;.]+){0,4} languages?\b/i;

/** Languages, and what is written in one of them: React, Node.js, Spring. */
const isCoding = (k: string) => { const s = BY_KEY.get(k); return s?.kind === "frontend" || [...withImplied([k])].some(isLanguage); };
/** "Java, Kotlin, Docker or Kubernetes": knowing Docker doesn't cover the language. */
const choice = (keys: string[], open: boolean): Need[] => {
  const code = keys.filter(isCoding), rest = keys.filter((k) => !isCoding(k));
  return (code.length > 1 && rest.length ? [code, rest] : [keys]).map((any) => ({ any, ...(open ? { open: true } : {}) }));
};

/** Splits a requirement into needs: "React and Node.js" is two, "Java, Python or Go" is one. */
function needsIn(raw: string): Need[] {
  const out: Need[] = [];
  // Written without dots, "e.g." and "i.e." don't look like the end of a sentence.
  const line = raw.replace(/\be\.\s?g\b\.?/gi, "eg").replace(/\bi\.\s?e\b\.?/gi, "ie");
  // Examples ("languages such as Java, Python, and Go") are alternatives, commas and all.
  const parts = EXAMPLES.test(line) ? line.split(/[;.](?=\s|$)/) : line.split(/[;.](?=\s|$)|,?\s+and\s+|\s+&\s+|\s+with\s+/i);
  for (const part of parts) {
    const hits = findSkills(part);
    if (!hits.length) continue;
    if (EXAMPLES.test(part) || /\bor\b/i.test(part)) { out.push(...choice(hits.map((h) => h.key), OPEN.test(part))); continue; }
    // "React/Angular" is a choice; "React, Redux" is both.
    let group: string[] = [];
    hits.forEach((h, i) => {
      if (i && /^\s*\/\s*$/.test(part.slice(hits[i - 1].end, h.at))) group.push(h.key);
      else { if (group.length) out.push({ any: group }); group = [h.key]; }
    });
    out.push({ any: group });
  }
  return out;
}

const CITY = /\b(?:bengaluru|bangalore|gurgaon|gurugram|noida|(?:new )?delhi|hyderabad|pune|mumbai|chennai|kolkata|ahmedabad|jaipur|kochi|indore|india|karnataka|telangana|maharashtra|haryana|tamil nadu)\b/gi;
function fingerprint(text: string) {
  const t = text.toLowerCase().replace(CITY, " ").replace(/\d+/g, " ").replace(/[^a-z]+/g, " ").trim();
  if (t.length < 400) return null;
  let a = 0x811c9dc5, b = 5381;
  for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = (Math.imul(b, 33) + c) | 0; }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

/** What a posting asks for. Without a description only the title is read. */
export function readJob(title: string, description: string | null | undefined): JobFacts {
  const text = description?.trim() ?? "";
  // A few lines are enough when they name the skills; "Apply on our site" isn't a description.
  const read = text.length >= 200 || (text.length >= 80 && skillsInText(text).length > 0);
  const lines = read ? evenBullets(text).split("\n") : [];
  const tagged: { line: string; in: Section | null; wanted?: boolean }[] = [];
  let wanted = false;
  let section: Section | null = null;
  for (const line of lines) {
    const h = headingOf(line);
    if (h) { section = h; wanted = h === "nice" && /qualification|requirement|experience|skills/i.test(line); continue; }
    if (LEGAL.test(line)) continue;
    const inline = INLINE.exec(line);
    if (inline && !/^-/.test(line) && headingOf(`${inline[1]}:`) === "must") { tagged.push({ line: inline[2], in: "must", wanted: false }); continue; }
    // One bullet can hold both: "Mandatory Ruby or Go. Kafka is a plus."
    for (const s of line.split(SENTENCE)) for (const l of s.length > RUN_ON ? s.split(BULLET) : [s]) tagged.push({ line: l, in: section, wanted });
  }
  // Without a requirements heading, everything outside "about us" and "nice to have" is read as one.
  const sectioned = tagged.some((t) => t.in === "must");
  // Some postings have only a "preferred" list. Then that is what they're looking for.
  if (!sectioned && !tagged.some((t) => t.in !== "nice" && t.in !== "skip" && yearsIn(t.line))) for (const t of tagged) if (t.wanted) t.in = "must";
  const wants = sectioned || tagged.some((t) => t.in === "must");
  const firm = tagged.filter((t) => (wants ? t.in === "must" || (t.in !== "nice" && t.in !== "skip" && REQUIRED.test(t.line)) : t.in !== "nice" && t.in !== "skip") && !SOFT.test(t.line)).map((t) => t.line);
  const soft = tagged.filter((t) => t.in === "nice" || (t.in !== "skip" && SOFT.test(t.line))).map((t) => t.line);
  const duties = tagged.filter((t) => t.in === "duties" || t.in === null).map((t) => t.line);

  const needs = new Map<string, Need>();
  const single = new Set<string>();
  for (const n of [...needsIn(markC(title)), ...(wants || !read ? firm.flatMap(needsIn) : firm.filter((l) => /experience|proficien|knowledge|skill|expert|hands-on|familiar|strong|must/i.test(l)).flatMap(needsIn))]) {
    const any = [...new Set(n.any)];
    needs.set([...any].sort().join("|"), { any, ...("open" in n && n.open ? { open: true } : {}) });
    if (any.length === 1) single.add(any[0]);
  }
  // "Java" on its own already covers a looser "Java, Python or Go".
  const must = [...needs.values()].filter((n) => n.any.length === 1 || !n.any.some((k) => single.has(k)));
  const inMust = new Set(must.flatMap((n) => n.any));
  const nice = [...new Set(soft.flatMap(skillsInText))].filter((k) => !inMust.has(k));

  // The main stack: languages and frameworks by where and how often they come up.
  const weight = new Map<string, number>();
  const bump = (k: string, n: number) => { const s = BY_KEY.get(k); if (s && (s.kind === "language" || s.family === "ui" || k === "node" || k === "spring" || k === "django" || k === "reactnative")) weight.set(k, (weight.get(k) ?? 0) + n); };
  skillsInTitle(title).forEach((k) => bump(k, 5));
  // A choice ("Java, Python or Go") doesn't say which one the work is in; the duties do.
  must.forEach((n) => { if (n.any.length === 1 && !n.open) bump(n.any[0], 3); });
  duties.forEach((l) => skillsInText(l).forEach((k) => bump(k, 1)));
  tagged.forEach((t) => {
    for (const m of t.line.matchAll(/\b(?:mostly|primarily|mainly|predominantly|largely) (?:in|with|using|on)\b([^.;]*)/gi)) skillsInText(m[1]).forEach((k) => bump(k, 4));
  });
  // "Strong expertise in modern C++" says so too, wherever it stands.
  tagged.forEach((t) => {
    if (t.in === "skip") return;
    for (const m of t.line.matchAll(/\b(?:strong|expert(?:ise)?|extensive|deep|proficien\w+|hands[\s-]on|\d\+? years)\b([^.;]*)/gi)) if (!EXAMPLES.test(m[1]) && !/\bor\b|\//i.test(m[1])) skillsInText(m[1]).slice(0, 3).forEach((k) => { if (isLanguage(k)) bump(k, 1); });
  });
  const stack = [...weight].filter(([k, w]) => w >= 2 || must.some((n) => !n.open && n.any.length === 1 && n.any[0] === k)).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k]) => k);

  // The largest firm figure is the bar: "5+ years building software" outranks "2+ years of React".
  let years: JobFacts["years"] = null;
  const asked = tagged.filter((t) => (wants ? t.in === "must" : t.in !== "nice" && t.in !== "skip")).map((t) => t.line);
  for (const l of [...asked, ...firm.filter((l) => !asked.includes(l))]) {
    if (!wants && !/experience|professional|background|working|building|developing/i.test(l)) continue;
    const y = firmYears(l);
    const at = y ? l.indexOf(y.text) : 0;
    if (y && /\b(?:founded|years ago|over the (?:last|past)|for the (?:last|past)|company|age)\b/i.test(l.slice(Math.max(0, at - 80), at + y.text.length + 80))) continue;
    if (y && (!years || y.min > years.min)) years = y;
  }

  // Some say it in the introduction: "The ideal candidate with 5+ years of hands-on experience".
  if (!years) for (const t of tagged) {
    if (t.in === "nice" || t.in === "skip" || !/\b(?:years?|yrs?)\b.{0,80}\bexperience\b/i.test(t.line) || OURS.test(t.line)) continue;
    const y = firmYears(t.line);
    if (y && (!years || y.min > years.min)) years = y;
  }

  // "Software Engineer (3-5 years)" says it in the title.
  if (!years) {
    const t = /\(?(\d{1,2})\s*(?:-|to)\s*(\d{1,2})\)?\s*(?:years|yrs|yoe)/i.exec(title);
    if (t && +t[1] < +t[2]) years = { min: +t[1], max: +t[2], text: t[0] };
  }

  const firmText = firm.join("\n");
  const degree = /\bph\.?d\b[^.\n]{0,40}\brequired\b/i.test(firmText) ? "phd"
    : /\bmaster'?s\b[^.\n]{0,40}\brequired\b/i.test(firmText) ? "master"
      : /\b(?:bachelor|b\.?\s?tech|b\.?\s?e\b|bs\b|undergraduate degree|degree in)/i.test(firmText) && !/equivalent (?:practical |work |professional )?experience/i.test(firmText) ? "bachelor" : null;

  const body = tagged.filter((t) => t.in !== "skip").map((t) => t.line).join("\n");
  const flags: Flag[] = [];
  if (/\bcontract(?:ual|or)?\b|fixed[\s-]term|\bFTC\b|\bC2H\b|freelanc/i.test(title) || /\b(?:contract (?:role|position|basis|to hire)|contractual (?:role|position)|fixed[\s-]term contract|(?:\d+|six|twelve)[\s-]months? contract)\b/i.test(body)) flags.push("contract");
  if (/\bimmediate (?:joiners?|joining)\b|\bjoin (?:immediately|within (?:7|10|15) days)\b/i.test(`${title}\n${body}`)) flags.push("immediate");
  if (/\b(?:service (?:agreement|bond)|employment bond|\d[\s-]year bond)\b/i.test(body)) flags.push("bond");
  if (/\b(?:night|rotational|rotating|us|uk) shifts?\b|\bshift timings?\b/i.test(body)) flags.push("shift");
  if (firm.some((l) => /\b(?:people management|managing (?:a team|engineers|people)|direct reports|manage(?:d|ment of)? (?:a )?teams?)\b/i.test(l))) flags.push("manager");

  return { v: FACTS_VERSION, must, nice, stack, years, degree, flags, anyLanguage: firm.some((l) => ANY_LANGUAGE.test(l)), print: read ? fingerprint(text) : null, read };
}

// ---------------------------------------------------------------- the student

export type Me = {
  skills: string[];
  years: number | null;
  location: string | null;
  preferred: string[];
  workModes: string[];
  noticeDays: number | null;
  /** Saved answers to standard questions; null when not answered. */
  relocate: boolean | null;
  contract: boolean | null;
  bond: boolean | null;
  shift: boolean | null;
  manages: boolean | null;
  qualification: string | null;
};
export type ResumeText = { names: string[]; companies: (string | null)[]; skills: string[] };

const REGION: [RegExp, string][] = [
  [/delhi|\bncr\b|noida|gurgaon|gurugram|ghaziabad|faridabad/i, "delhi"], [/bengaluru|bangalore/i, "bengaluru"], [/hyderabad|secunderabad/i, "hyderabad"],
  [/pune/i, "pune"], [/mumbai|thane/i, "mumbai"], [/chennai/i, "chennai"], [/kolkata/i, "kolkata"], [/ahmedabad|gandhinagar/i, "ahmedabad"],
  [/jaipur/i, "jaipur"], [/kochi|cochin/i, "kochi"], [/trivandrum|thiruvananthapuram/i, "trivandrum"], [/chandigarh|mohali/i, "chandigarh"], [/indore/i, "indore"], [/coimbatore/i, "coimbatore"],
];
export const cities = (s: string | null | undefined) => new Set(REGION.filter(([re]) => re.test(s ?? "")).map(([, k]) => k));
const overlap = (a: Set<string>, b: Set<string>) => [...a].some((x) => b.has(x));

type Level = { name: string; min: number; max: number };
const LEVELS = {
  1: { name: "Level 1", min: 0, max: 3 }, 2: { name: "Level 2", min: 2, max: 6 }, 3: { name: "Level 3", min: 5, max: 10 },
  senior: { name: "Senior", min: 4, max: 9 }, lead: { name: "Lead", min: 6, max: 15 }, principal: { name: "Principal", min: 10, max: 30 },
} satisfies Record<string, Level>;
/**
 * Codes that mean something only at one company. Left out on purpose: an "IC4", "L5" or "E4" anywhere
 * else, because the same code is a different level at each company. Those stay unknown.
 */
const CODES: { company: RegExp; code: RegExp; levels: Record<string, Level> }[] = [
  // Microsoft: IC3 is Software Engineer II, IC4 Senior, IC5 Principal.
  { company: /^microsoft/, code: /\bic\s?-?(\d)\b/, levels: { 2: LEVELS[1], 3: LEVELS[2], 4: LEVELS.senior, 5: LEVELS.principal, 6: LEVELS.principal } },
  // Oracle: Software Developer 3 is Senior, 4 Principal, which there asks for 6 to 10 years.
  { company: /^oracle/, code: /\b(?:ic\s?-?|(?:developer|engineer)\s)(\d)\b/, levels: { 1: LEVELS[1], 2: LEVELS[2], 3: LEVELS.senior, 4: { name: "Principal", min: 6, max: 15 }, 5: LEVELS.principal } },
];
/** At a bank, Vice President is a grade many engineers reach after six or so years. */
const BANK = /^(?:jpmorgan|jpmc|jpmorganchase|goldman|morganstanley|barclays|citi|deutsche|hsbc|ubs|nomura|bankofamerica|bofa|wellsfargo|bny|statestreet|bnpparibas|standardchartered|natwest|macquarie|blackrock|societegenerale|creditsuisse)/;

/** The level a title implies, as years of experience. Null when it doesn't say, or the code isn't one that's known. */
export function titleLevel(title: string, company = ""): Level | null {
  const t = title.toLowerCase();
  const at = companyKey(company);
  const own = CODES.find((c) => c.company.test(at));
  const code = own?.code.exec(t);
  if (own && code && own.levels[code[1]]) return { ...own.levels[code[1]], name: `${own.levels[code[1]].name} (${code[0].startsWith("ic") ? "IC" : "level "}${code[1]} at ${company.trim()})` };
  // "Head Office" and "Office of the Vice President" are places, not levels.
  const role = t.replace(/\boffice of (?:the )?[\w ]+|\b(?:head|director'?s?|chief(?: \w+)?) office\b/g, " ");
  if (/\b(?:vice[\s-]president|[as]?vp)\b/.test(role)) {
    // An assistant or associate VP can have four years or fourteen.
    if (/\b(?:assistant|associate|asst\.?) (?:vice|vp)|\bavp\b/.test(role)) return null;
    return BANK.test(at) && !/\bsvp\b|\b(?:senior|executive) vice\b/.test(role) ? { name: "Vice President (at a bank)", min: 6, max: 15 } : { name: "Vice President", min: 12, max: 35 };
  }
  if (/\bdirector\b/.test(role)) return { name: "Director", min: 10, max: 30 };
  if (/\bhead\b(?!\s?(?:count|less|quarter|unit|set))|^chief\b|\bchief (?:technology|engineer|architect)/.test(role)) return { name: "Head", min: 10, max: 30 };
  if (/\b(?:principal|distinguished|architect|pmts)\b/.test(t)) return LEVELS.principal;
  if (/\bstaff\b/.test(t) && !/member of technical staff/.test(t)) return { name: "Staff", min: 8, max: 20 };
  // LMTS, SMTS and AMTS: Lead, Senior and Associate Member of Technical Staff.
  if (/\blead\b|\bmanager\b|\blmts\b/.test(t)) return LEVELS.lead;
  if (/\biv\b/.test(t)) return { name: "Level 4", min: 7, max: 15 };
  if (/\biii\b|\b(?:sde|swe|engineer|developer)[\s-]*3\b/.test(t)) return LEVELS[3];
  if (/\bsenior\b|\bsr\b\.?|\bsmts\b/.test(t)) return LEVELS.senior;
  if (/\bii\b|\b(?:sde|swe|engineer|developer)[\s-]*2\b/.test(t)) return LEVELS[2];
  if (/\bintern(?:ship)?\b|\bgraduate\b|\btrainee\b/.test(t)) return { name: "Entry", min: 0, max: 1 };
  if (/\bjunior\b|\bjr\b|\bassociate\b|\bamts\b|\bi\b|\b(?:sde|swe|engineer|developer)[\s-]*1\b/.test(t)) return LEVELS[1];
  return null;
}

/** Kinds of engineering that need their own background, by the job's title, and the skills that show it. */
const FIELDS: { name: string; title: RegExp; skills: string[]; says?: RegExp }[] = [
  { name: "systems", title: /\b(?:embedded|firmware|kernel|device drivers?|bios|linux|networking)\b|^(?:(?:senior|sr\.?|staff|lead|principal|junior)\s+)?systems?[\s/]+(?:software|engineer|developer)/i, skills: ["c", "cpp", "rust"] },
  { name: "infrastructure", title: /\bdev\s?ops\b|\bsre\b|site reliability|\bfinops\b|\bcloud (?:infrastructure|engineer|operations)|\b(?:infrastructure|platform) engineer\b/i, skills: ["terraform", "kubernetes"] },
  { name: "data", title: /\bdata (?:(?:and|&) \w+ )?(?:engineer|scientist|analyst|architect|warehouse|systems)|\b(?:big data|etl)\b/i, skills: ["spark"] },
  { name: "machine learning", title: /\bmachine learning\b|\bml\s?(?:ops)?\b|\bdeep learning\b|\bcomputer vision\b/i, skills: ["ml"] },
  { name: "mobile", title: /\bandroid\b|\bios\b|\bmobile (?:app|engineer|developer|software)/i, skills: ["kotlin", "swift", "reactnative"] },
  { name: "testing", title: /\bqa\b|\bsdet\b|\bquality (?:assurance|engineer)|\b(?:test|automation) engineer|\bengineer in test\b/i, skills: [], says: /selenium|cypress|playwright|appium|\bqa\b|test automation/i },
];
/** The field a title is in, unless it's web work as well ("Full Stack Engineer, ML Platform"). */
const fieldOf = (title: string) => (/full[\s-]?stack|front[\s-]?end|back[\s-]?end|\bweb\b|react|angular|node/i.test(title) ? undefined : FIELDS.find((f) => f.title.test(title)));

// ---------------------------------------------------------------- scoring

export type Part = { key: "skills" | "stack" | "experience" | "seniority" | "location"; label: string; weight: number; /** 0-1, or null when the posting doesn't say. */ value: number | null; note: string };
export type Check = { status: "met" | "gap" | "check"; text: string };
export type ResumeFit = { name: string; /** Share of the skills asked for that this resume shows; null when none are named. */ percent: number | null; /** Skills the student has that the job wants and this resume leaves out. */ add: string[]; versions: number };
export type Match = {
  score: number;
  /** True when only the title could be read, so the score is a rough guess. */
  titleOnly: boolean;
  parts: Part[];
  checks: Check[];
  have: string[];
  missing: string[];
  resume: ResumeFit | null;
  /** The most serious gap, if any. */
  blocker: string | null;
  /** What the student should look at before applying: it may not be their stack, but the posting leaves it open. */
  doubt: string | null;
  /** What the posting doesn't seem to say. Without it, a good score is only a guess. */
  unknown: string | null;
};

const UNKNOWN = 0.7;
const NEAR = 0.5;
const yrs = (n: number) => `${n} ${n === 1 ? "year" : "years"}`;
const listed = (xs: string[], max = 4) => (xs.length > max ? `${xs.slice(0, max).join(", ")} and ${xs.length - max} more` : xs.join(", "));

/** 1 when one of the alternatives is known, half when something close is: MySQL for PostgreSQL, or another language when those named are examples. */
function met(need: Need, have: Set<string>) {
  if (need.any.some((k) => have.has(k))) return 1;
  if (need.open && need.any.every(isLanguage) && [...have].some(isLanguage)) return NEAR;
  const families = new Set([...have].map((k) => BY_KEY.get(k)?.family).filter(Boolean));
  return need.any.some((k) => { const f = BY_KEY.get(k)?.family; return f && families.has(f); }) ? NEAR : 0;
}

export function mySkills(me: Pick<Me, "skills">, resumes: ResumeText[]) {
  return withImplied([...skillsInText(me.skills.join(", ")), ...resumes.flatMap((r) => r.skills)]);
}

const companyWords = (s: string) =>
  s.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[^a-z0-9]+/g, " ").replace(/\b(?:pvt|private|ltd|limited|inc|llc|llp|corp|corporation|co|careers?|india|jobs|group|the)\b/g, " ").replace(/\s+/g, " ").trim();
export const companyKey = (s: string) => companyWords(s).replace(/ /g, "") || s.toLowerCase().trim();

function pickResume(facts: JobFacts, company: string, have: Set<string>, resumes: ResumeText[]): ResumeFit | null {
  if (!resumes.length) return null;
  const asked = facts.must.length + facts.nice.length;
  const mine = companyKey(company);
  const rated = resumes.map((r) => {
    const shows = withImplied(r.skills);
    const got = facts.must.reduce((n, need) => n + (need.any.some((k) => shows.has(k)) ? 1 : 0), 0) + facts.nice.reduce((n, k) => n + (shows.has(k) ? 0.3 : 0), 0);
    const own = r.companies.findIndex((c) => c !== null && companyKey(c) === mine);
    return { r, shows, own, share: asked ? got / (facts.must.length + facts.nice.length * 0.3) : null };
  });
  // The most skills shown wins; the one made for this company breaks a tie, then the most used text.
  rated.sort((a, b) => (b.share ?? 0) - (a.share ?? 0) || Number(b.own >= 0) - Number(a.own >= 0) || b.r.names.length - a.r.names.length);
  const best = rated[0];
  const base = best.r.names.findIndex((n) => /base/i.test(n));
  return {
    name: best.r.names[best.own >= 0 ? best.own : Math.max(base, 0)],
    percent: best.share === null ? null : Math.round(best.share * 100),
    add: [...new Set([...facts.must.filter((n) => !n.any.some((k) => best.shows.has(k))).flatMap((n) => n.any), ...facts.nice])].filter((k) => have.has(k) && !best.shows.has(k)).map(label),
    versions: resumes.length,
  };
}

/** How well a job fits: 0-100, with every reason behind it. */
export function scoreJob(job: { title: string; company: string; location: string | null }, facts: JobFacts, me: Me, resumes: ResumeText[]): Match {
  const have = mySkills(me, resumes);
  const parts: Part[] = [];
  const checks: Check[] = [];
  /** Hard limits on the score, each with the reason. */
  const caps: { max: number; why: string }[] = [];

  // Skills: every firm requirement counts fully, preferred ones a little.
  const got = facts.must.map((n) => ({ n, m: met(n, have) }));
  const missing = got.filter((g) => g.m === 0).map((g) => g.n.any.slice(0, 3).map(label).join(" or "));
  const near = got.filter((g) => g.m === NEAR).map((g) => g.n.any.slice(0, 3).map(label).join(" or "));
  const matched = [...new Set([...facts.must.flatMap((n) => n.any), ...facts.nice].filter((k) => have.has(k)))].map(label);
  const total = facts.must.length + facts.nice.length * 0.3;
  const known = facts.must.length > 0 && have.size > 0;
  parts.push({
    key: "skills", label: "Skills", weight: 35,
    value: known ? (got.reduce((s, g) => s + g.m, 0) + facts.nice.filter((k) => have.has(k)).length * 0.3) / total : null,
    note: !have.size ? "Add your skills in Profile to compare them." : !facts.must.length ? "It doesn't name specific skills." : `You have ${got.filter((g) => g.m === 1).length} of the ${facts.must.length} it asks for.`,
  });
  if (known && missing.length) checks.push({ status: "gap", text: `Not on your profile or resume: ${listed(missing)}` });
  if (known && near.length) checks.push({ status: "check", text: `You have something close to: ${listed(near)}` });

  // Tech stack: is the job built on what the student works with?
  const stackHave = facts.stack.filter((k) => have.has(k));
  const main = facts.stack[0];
  const stackFit = facts.stack.length && have.size ? facts.stack.reduce((s, k, i) => s + (have.has(k) ? 1 / (i + 1) : 0), 0) / facts.stack.reduce((s, _, i) => s + 1 / (i + 1), 0) : null;
  const languageNeeds = got.filter((g) => g.n.any.every((k) => isLanguage(k) || k === "spring" || k === "django"));
  const wrongLanguage = have.size ? languageNeeds.find((g) => g.m === 0) : undefined;
  parts.push({
    key: "stack", label: "Tech stack", weight: 20,
    value: stackFit,
    note: facts.stack.length ? `Mainly ${listed(facts.stack.map(label), 3)}.` : "It doesn't say which language or framework.",
  });
  // Every requirement can be met on paper ("Python, Go or JavaScript") while the work is in something else.
  if (stackFit !== null && stackFit < 1 / 3) caps.push({ max: 58, why: `Mainly ${listed(facts.stack.filter((k) => !have.has(k)).slice(0, 2).map(label))}, which isn't what you work in` });
  if (wrongLanguage) {
    const lang = wrongLanguage.n.any.map(label).join(" or ");
    const isMain = main !== undefined && wrongLanguage.n.any.includes(main);
    caps.push({ max: isMain || !stackHave.length ? 45 : 65, why: `Needs ${lang}, which isn't in your skills` });
  }

  const field = fieldOf(job.title);
  if (field && have.size && !field.skills.some((k) => have.has(k)) && !field.says?.test(me.skills.join(", "))) {
    const why = `${/^[aeiou]/.test(field.name) ? "An" : "A"} ${field.name} role, which your skills don't show`;
    caps.push({ max: 60, why });
    checks.push({ status: "gap", text: why });
  }
  // "A language such as Java or C++", and none of the ones named: often a Java shop, but it doesn't say so.
  const others = languageNeeds.find((g) => g.m === NEAR);
  const doubt = others && !stackHave.length && !languageNeeds.some((g) => g.m === 1) ? (others.n.any.length > 1 ? `The languages it names are ${listed(others.n.any.map(label), 3)}. You don't have any of them` : `The language it names is ${label(others.n.any[0])}, which you don't have`) : null;

  // Experience: the years asked for, against the years the student has.
  const y = facts.years;
  if (y && me.years !== null) {
    const short = y.min - me.years;
    const over = me.years - (y.max ?? y.min + 6);
    const range = y.max ? `${y.min} to ${y.max} years` : `${y.min}+ years`;
    parts.push({ key: "experience", label: "Experience", weight: 25, value: short > 0 ? Math.max(0, 1 - short * 0.35) : over > 1 ? Math.max(0.4, 1 - over * 0.15) : 1, note: `Asks for ${range}; you have ${yrs(me.years)}.` });
    // Under a year short is close enough that many teams still look.
    checks.push({ status: short >= 1 ? "gap" : short > 0 || (y.max !== null && over > 0) ? "check" : "met", text: `Experience: asks for ${range}, you have ${me.years}` });
    if (short >= 3) caps.push({ max: 35, why: `Asks for ${range}, you have ${me.years}` });
    else if (short >= 2) caps.push({ max: 48, why: `Asks for ${range}, you have ${me.years}` });
    else if (short >= 1) caps.push({ max: 74, why: `Asks for ${range}, you have ${me.years}` });
  } else {
    parts.push({ key: "experience", label: "Experience", weight: 25, value: null, note: me.years === null ? "Add your experience in Profile to compare it." : "It doesn't say how many years." });
    if (me.years !== null) checks.push({ status: "check", text: "No years of experience found in the posting" });
  }

  // Seniority: what the title implies, even when the years look fine.
  const level = titleLevel(job.title, job.company);
  const junior = level !== null && level.max <= 3;
  if (y && me.years !== null && y.max !== null && me.years > y.max) {
    const why = `Asks for ${y.min} to ${y.max} years, you have ${me.years}`;
    // "0 to 3 years" is a job for people starting out; "1 to 3" may still take someone with 4.
    const below = me.years - y.max > 1 || (me.years - y.max >= 1 && (y.min === 0 || junior));
    caps.push(below ? { max: 60, why: `Below your level: ${why.charAt(0).toLowerCase()}${why.slice(1)}` } : { max: 79, why });
  } else if (junior && me.years !== null && me.years > level.max && !(y && y.min >= 2)) {
    caps.push({ max: 60, why: `Below your level: ${level.name === "Entry" ? "entry-level" : level.name} roles usually want ${level.min} to ${yrs(level.max)}` });
  }
  if (level && me.years !== null) {
    const short = level.min - me.years;
    const over = me.years - level.max;
    parts.push({ key: "seniority", label: "Seniority", weight: 10, value: short > 0 ? Math.max(0, 1 - short * 0.25) : over > 0 ? Math.max(0.4, 1 - over * 0.2) : 1, note: `${level.name} roles usually want ${level.min} to ${level.max} years.` });
    if (short >= 3) caps.push({ max: 45, why: `${level.name} roles usually want ${level.min}+ years` });
  } else parts.push({ key: "seniority", label: "Seniority", weight: 10, value: null, note: "The title doesn't show a level." });

  // Location.
  const at = cities(job.location);
  const mine = cities([me.location, ...me.preferred].join(" "));
  const remote = /\bremote\b/i.test(`${job.title} ${job.location ?? ""}`) && (!me.workModes.length || me.workModes.includes("Remote"));
  const place = remote ? { v: 1, n: "Remote." }
    : !at.size || !mine.size ? { v: null, n: at.size ? "Add your preferred locations in Profile to compare." : "It doesn't name a city." }
      : overlap(at, mine) ? { v: 1, n: "In a city you prefer." }
        : { v: me.relocate ? 0.6 : 0.2, n: me.relocate ? "Not a preferred city, but you'd relocate." : "Not one of your preferred cities." };
  parts.push({ key: "location", label: "Location", weight: 10, value: place.v, note: place.n });
  if (place.v !== null && place.v < 0.5) checks.push({ status: "gap", text: "Not in a city you prefer" });

  // Mandatory conditions, against the student's saved answers.
  const rule = (flag: Flag, says: string, ok: boolean | null, no: string) => {
    if (!facts.flags.includes(flag) || ok === true) return;
    checks.push({ status: ok === false ? "gap" : "check", text: ok === false ? `${says}, and ${no}` : `${says}. Check that's fine for you` });
    if (ok === false) caps.push({ max: 45, why: `${says}, and ${no}` });
  };
  rule("contract", "Contract role", me.contract, "you said no to contracts");
  rule("bond", "Needs a service agreement or bond", me.bond, "you said no to bonds");
  rule("shift", "Shift work", me.shift, "you said no to shifts");
  rule("manager", "Needs people management", me.manages, "you have none");
  if (facts.flags.includes("immediate")) rule("immediate", "Wants someone who can join right away", me.noticeDays === null ? null : me.noticeDays <= 15, `your notice is ${me.noticeDays} days`);
  if (facts.degree) {
    const q = me.qualification ?? "";
    const rank = /ph\.?d|doctora/i.test(q) ? 3 : /m\.?\s?tech|master|\bm\.?s\b|\bmca\b|\bm\.?e\b/i.test(q) ? 2 : /b\.?\s?tech|bachelor|\bb\.?e\b|\bb\.?sc?\b|\bbca\b/i.test(q) ? 1 : 0;
    const want = { bachelor: 1, master: 2, phd: 3 }[facts.degree];
    const name = { bachelor: "a bachelor's degree", master: "a master's degree", phd: "a PhD" }[facts.degree];
    checks.push(rank >= want ? { status: "met", text: `Asks for ${name}, which you have` } : { status: rank ? "gap" : "check", text: rank ? `Asks for ${name}` : `Asks for ${name}. Save your highest qualification to check this` });
    if (rank && rank < want) caps.push({ max: 45, why: `Asks for ${name}` });
  }

  const unsaid = [!y && "how many years it asks for", !facts.must.length && !facts.stack.length && !facts.anyLanguage && "which skills it needs"].filter(Boolean);
  const unknown = facts.read && unsaid.length ? `Couldn't find ${unsaid.join(" or ")}` : null;

  const raw = parts.reduce((s, p) => s + p.weight * (p.value ?? UNKNOWN), 0);
  const cap = caps.sort((a, b) => a.max - b.max)[0];
  const order = { gap: 0, check: 1, met: 2 };
  return {
    score: Math.round(Math.min(raw, cap?.max ?? 100)), titleOnly: !facts.read, parts,
    checks: checks.sort((a, b) => order[a.status] - order[b.status]), have: matched, missing,
    resume: pickResume(facts, job.company, have, resumes), blocker: cap?.why ?? null, doubt, unknown,
  };
}

// ---------------------------------------------------------------- the same job twice

const GENERIC = new Set(["software", "engineer", "senior", "junior", "1", "2", "3", "full", "stack", "frontend", "backend", "web", "development", "fullstack"]);
/** A title's words without the noise: "SDE-II (Bengaluru)" and "Software Development Engineer 2" agree. */
export function titleWords(title: string) {
  return new Set(
    title.toLowerCase().replace(CITY, " ").replace(/\br?-?\d{4,}\b/g, " ").replace(/\(?\d+\s*(?:-|to|\+)\s*\d*\)?\s*(?:years?|yrs?|yoe)\b|\(\d+\s*-\s*\d+\)/g, " ").replace(/\b(?:sde|swe)(?=\b|\d)/g, "software engineer ")
      .replace(/\bsoftware dev(?:eloper|elopment)? engineer\b/g, "software engineer").replace(/\bdeveloper\b/g, "engineer").replace(/\bsr\b/g, "senior").replace(/\bjr\b/g, "junior")
      .replace(/\bfull[\s-]?stack\b/g, "fullstack").replace(/\bfront[\s-]?end\b/g, "frontend").replace(/\bback[\s-]?end\b/g, "backend").replace(/\bnode\.?js\b/g, "node").replace(/\breact\.?js\b/g, "react")
      .replace(/\biii\b/g, "3").replace(/\bii\b/g, "2").replace(/\bi\b/g, "1").replace(/[^a-z0-9+#]+/g, " ").trim().split(" ")
      .filter((w) => w && !["the", "a", "an", "of", "for", "and", "in", "at", "remote", "hybrid", "onsite"].includes(w)),
  );
}
const sameWords = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((w) => b.has(w));

/** The job's own id in its link (a long number or a code like R0139731), for matching across link styles. */
export function jobId(url: string | null | undefined) {
  if (!url) return null;
  try {
    const u = new URL(url);
    const s = decodeURIComponent(`${u.pathname}${u.search}`);
    return (/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.exec(s)?.[0] ?? /(?:^|[/_=-])((?:JR|R|REQ)[-_]?\d{4,}|\d{6,})(?=$|[/?&_-])/i.exec(s)?.[1])?.toLowerCase().replace(/[-_]/g, "") ?? null;
  } catch { return null; }
}
const host = (url: string | null | undefined) => { try { return new URL(url!).hostname.replace(/^www\./, ""); } catch { return null; } };

export type Listing = { company: string; title: string; location: string | null; url: string | null; print?: string | null };
/** "same": the same job. "likely": same company and title elsewhere, but the title is too common to be sure. */
export function sameJob(a: Listing, b: Listing): "same" | "likely" | null {
  if (companyKey(a.company) !== companyKey(b.company)) return null;
  const [ia, ib] = [jobId(a.url), jobId(b.url)];
  if (ia && ia === ib) return "same";
  if (a.print && a.print === b.print) return "same";
  const [wa, wb] = [titleWords(a.title), titleWords(b.title)];
  if (!wa.size || !sameWords(wa, wb)) return null;
  // Two ids on one board are two openings, even with one title (Amazon lists dozens of "SDE II").
  if (ia && ib && host(a.url) === host(b.url)) return null;
  const [ca, cb] = [cities(a.location), cities(b.location)];
  if (ca.size && cb.size && !overlap(ca, cb)) return null;
  return [...wa].every((w) => GENERIC.has(w)) ? "likely" : "same";
}

/**
 * Whether a listing is one more copy of a job, given the copies found so far, the main one first. A
 * shared id or text with any of them is enough; a similar title only counts against the main one.
 */
export const isCopy = (found: Listing[], o: Listing) =>
  sameJob(found[0], o) === "same" || found.some((f) => (!!f.print && f.print === o.print) || (jobId(f.url) !== null && jobId(f.url) === jobId(o.url)));

// ---------------------------------------------------------------- what to do about it

/** More open applications than this at one company and another adds little. */
export const COMPANY_LIMIT = 2;
/** Only applications this recent count towards it: an older one that heard nothing isn't in the way any more. */
export const COMPANY_DAYS = 30;
/** Whether an open application still counts towards the limit. One without a date might be new, so it does. */
export const countsToLimit = (applied: string | null, now = Date.now()) => !applied || (now - Date.parse(`${applied}T00:00:00Z`)) / 86400_000 < COMPANY_DAYS + 1;
export type Chance = {
  /** Days since it was posted; null when the board doesn't say. */
  ageDays: number | null;
  /** Days since it was first seen: with no posting date, it's at least this old. */
  seenDays?: number;
  /** The student's own ranking of the company, 1 (top) to 9. */
  companyPriority: number | null;
  contacts: number;
  /** Open applications there that count towards the limit, and how many of those have no date. */
  openAtCompany: number;
  undatedAtCompany?: number;
  applied: { certain: boolean; where: string } | null;
};

/** Fit first, then how good the chance is: how new it is, how wanted the company, who could refer. */
export function prioritise(m: Match, c: Chance): { advice: Advice; priority: number; why: string } {
  const undated = c.ageDays === null;
  const days = c.ageDays ?? ((c.seenDays ?? 0) > MAX_AGE_DAYS ? c.seenDays! : null);
  const fresh = days === null ? 0.4 : days <= 1 ? 1 : days <= 3 ? 0.9 : days <= 7 ? 0.6 : days <= 14 ? 0.3 : 0.1;
  const wanted = c.companyPriority === null ? 0.4 : Math.max(0.4, 1.1 - c.companyPriority * 0.1);
  const priority = Math.round(m.score * 0.75 + (fresh * 13 + wanted * 6 + (c.contacts ? 6 : 1)));
  const out = (advice: Advice, why: string) => ({ advice, priority, why });
  const age = days === null ? "" : days <= 0 ? "Posted today" : `Posted ${undated ? "at least " : ""}${days} ${days === 1 ? "day" : "days"} ago`;

  if (c.applied?.certain) return out("done", c.applied.where);
  if (m.score < 50) return out("skip", m.blocker ?? "Too little of it matches your profile");
  if (c.applied) return out("low", `${c.applied.where}. Check it's a different role`);
  if (c.openAtCompany >= COMPANY_LIMIT) {
    const u = c.undatedAtCompany ?? 0;
    return out("low", `You already have ${c.openAtCompany} open applications here from the last ${COMPANY_DAYS} days${u ? `, counting ${u} without a date` : ""}`);
  }
  if (days !== null && days > MAX_AGE_DAYS) return out("low", `${age}. Jobs from the last ${MAX_AGE_DAYS} days come first`);
  if (m.titleOnly) return out("read", "Only the title could be read");
  if (m.score < 70) return out("low", m.blocker ?? "A partial match");
  if (m.doubt) return out("read", m.doubt);
  if (m.unknown) return out("read", `${m.unknown}${age ? `. ${age}` : ""}`);
  const plus = c.contacts ? `. You know ${c.contacts === 1 ? "someone" : `${c.contacts} people`} here` : "";
  if (m.score >= 80 && !m.blocker && !undated) return out("now", `Strong match. ${age}${plus}`);
  return out("apply", `${m.blocker ?? "Good match"}${age ? `. ${age}` : ""}${plus}`);
}

type Ranked = { advice: Advice; priority: number; score: number };
export const byBest = (a: Ranked, b: Ranked) => ADVICE[a.advice].rank - ADVICE[b.advice].rank || b.priority - a.priority || b.score - a.score;

type Copy = Ranked & Omit<Listing, "url" | "print"> & { url: string; status: string; titleOnly: boolean; facts: { print?: string | null }; copies: { location: string | null; url: string }[] };
/**
 * One entry per job: the same role listed again (another city, another link) is folded into the best
 * copy. A copy that was read comes before one that wasn't, which only looks better for want of facts.
 */
export function foldCopies<T extends Copy>(jobs: T[]): T[] {
  const listing = (o: T): Listing => ({ company: o.company, title: o.title, location: o.location, url: o.url, print: o.facts.print });
  const kept: T[] = [];
  const byCompany = new Map<string, { main: T; found: Listing[] }[]>();
  for (const o of [...jobs].sort((a, b) => Number(a.titleOnly) - Number(b.titleOnly) || byBest(a, b))) {
    const k = companyKey(o.company);
    const jobsHere = byCompany.get(k) ?? [];
    const job = jobsHere.find((j) => j.main.status === o.status && isCopy(j.found, listing(o)));
    if (job) {
      job.main.copies.push({ location: o.location, url: o.url });
      job.found.push(listing(o));
      continue;
    }
    byCompany.set(k, [...jobsHere, { main: o, found: [listing(o)] }]);
    kept.push(o);
  }
  return kept;
}

/** Orders jobs by what to do first, and keeps each company to its best few. */
export function rankJobs<T extends Ranked & { company: string; why: string; openAtCompany: number }>(jobs: T[]): T[] {
  const taken = new Map<string, number>();
  return [...jobs].sort(byBest).map((j) => {
    if (j.advice !== "now" && j.advice !== "apply") return j;
    const k = companyKey(j.company);
    const n = (taken.get(k) ?? j.openAtCompany) + 1;
    taken.set(k, n);
    return n > COMPANY_LIMIT ? { ...j, advice: "low" as const, why: "Better matches at this company come first" } : j;
  }).sort(byBest);
}
