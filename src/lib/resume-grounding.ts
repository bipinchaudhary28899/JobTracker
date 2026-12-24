// Keeps resume edits honest. Client-safe and pure.
//
// The facts are the student's profile and their base resume, nothing else. An edit may only use a
// number, skill, name or claim that is in the line it replaces or in evidence quoted word for word
// from those facts, and a line about one job can't borrow from another. Rewording is allowed; the
// words that are new are listed so the student can check them.
//
// This catches invented facts, not every misleading sentence: the student still reads and approves
// each edit.

import { closure, skillsIn } from "@/lib/resume-skills";
import { fold, withoutBold, type LineKind, type ParsedResume } from "@/lib/resume-text";

export type Fact = {
  /** Where it's from, in words: "Your profile", "Base resume, SAP Labs". */
  source: string;
  text: string;
  /** The job or project it is about; null for the profile, the summary and the skills list. */
  entry: string | null;
};
export type Evidence = { source: string; quote: string };

export function factsFrom(profile: { skills: string[]; headline: string | null; about: string | null; currentTitle?: string | null; experienceYears?: number | null }, resumes: { name: string; parsed: ParsedResume }[]): Fact[] {
  const facts: Fact[] = profile.skills.map((s) => ({ source: "Your profile skills", text: s, entry: null }));
  for (const text of [profile.headline, profile.about, profile.currentTitle]) if (text) facts.push({ source: "Your profile", text, entry: null });
  if (profile.experienceYears) facts.push({ source: "Your profile", text: `${profile.experienceYears} years of experience`, entry: null });
  for (const r of resumes) {
    for (const l of r.parsed.lines) facts.push({ source: `${r.name}, ${l.entry ?? (l.label ? `${l.section}: ${l.label}` : l.section)}`, text: l.text, entry: l.entry });
    for (const e of r.parsed.entries) facts.push({ source: `${r.name}, ${e.entry}`, text: e.text, entry: e.entry });
  }
  return facts;
}

const WORD_NUMBERS = /\b(two|three|four|five|six|seven|eight|nine|ten|dozens?|hundreds?|thousands?|millions?|billions?|lakhs?|crores?|doubl(?:ed|ing)|tripl(?:ed|ing)|halv(?:ed|ing)|twice|half)\b/gi;
const units: Record<string, string> = { "×": "x", percent: "%", thousand: "k", million: "m" };
/** Numbers with their unit, so 20% and 20 are different facts. "HTML5", "S3" and "OAuth 2.0" are names. */
export function numbersIn(text: string): string[] {
  const t = withoutBold(text);
  const out = [...t.matchAll(/(?<![A-Za-z\d.])(\d[\d,]*(?:\.\d+)?)\s?(%|percent\b|×|x\b|k\b|thousand\b|m\b|million\b|gb\b|tb\b|ms\b)?/gi)].map((m) => {
    const u = (m[2] ?? "").toLowerCase();
    return m[1].replace(/,/g, "").replace(/\.$/, "") + (units[u] ?? u);
  });
  return [...new Set([...out, ...[...t.matchAll(WORD_NUMBERS)].map((m) => m[0].toLowerCase())])];
}

// Words that claim a role, a scale or an honour. Each group means roughly the same.
const CLAIMS: [string, RegExp][] = [
  ["leading people", /\b(led|leads?|leading|headed|spearhead\w*|managed|managing|manager|supervis\w*|mentor\w*|coach\w*)\b/i],
  ["sole ownership", /\b(own|owned|owns|owner\w*|owning|sole\w*|single-handed\w*|independently)\b/i],
  ["founding", /\b(found(?:ed|er|ing)|co-?found\w*|pioneer\w*)\b/i],
  ["architecture", /\b(architect\w*)\b/i],
  ["awards or certificates", /\b(award\w*|certifi\w*|patent\w*|publish\w*|winner|won|ranked)\b/i],
  ["expert level", /\b(expert\w*|specialist|guru|mastery|extensive\w*|world-class|industry-leading)\b/i],
  ["live use", /\b(production|enterprise|customers?|clients?|revenue|global\w*|worldwide|millions)\b/i],
  ["a measured gain", /\b(reduc\w*|increas\w*|improv\w*|boost\w*|cut|sav(?:ed|ing)|faster|accelerat\w*|grew|optimi[sz]\w*)\b/i],
];

const NAME = /[A-Za-z][A-Za-z0-9+#./&-]*/g;
/** Words written like a name (Kafka, SAP, iOS), leaving out the first word of a sentence. */
function namesIn(text: string): string[] {
  const out: string[] = [];
  const t = withoutBold(text);
  for (const m of t.matchAll(NAME)) {
    const w = m[0].replace(/[./&-]+$/, "");
    const starts = /(^|[.!?:|]\s+)["'(]*$/.test(t.slice(0, m.index));
    if (/^[A-Z]{2,}|[a-z][A-Z]|[A-Za-z]\d/.test(w) || (!starts && /^[A-Z][a-z]/.test(w))) out.push(w);
  }
  return out;
}

const SMALL = new Set("a an and are as at be been being by for from had has have in into is it its of on or over per so than that the their them these this those to up using use used via was were which while who with within across through under out all any both each more most other such also not no my i".split(" "));
const stem = (w: string) => w.replace(/(isation|ization)$/, "ise").replace(/ize$/, "ise").replace(/(ations?|ings?|ments?|ed|es|s|e|ly)$/, "");
export const contentWords = (text: string) => (withoutBold(text).toLowerCase().match(/[a-z][a-z0-9+#.-]*[a-z0-9+#]|[a-z]/g) ?? []).filter((w) => w.length > 2 && !SMALL.has(w));

const allSkills = (text: string) => new Set(skillsIn(text).flatMap((s) => closure(s.name)));

/** Facts in `text` that `allowed` doesn't contain, in words. */
export function unsupported(text: string, allowed: string): string[] {
  const out: string[] = [];
  const have = new Set(numbersIn(allowed));
  for (const n of numbersIn(text)) if (!have.has(n)) out.push(`the number ${n}`);
  const skills = allSkills(allowed);
  const missing = skillsIn(text).filter((s) => !skills.has(s.name));
  for (const s of missing) out.push(s.name);
  const words = new Set(fold(allowed).match(/[a-z0-9+#]+/g) ?? []);
  for (const w of new Set(namesIn(text))) {
    const parts = w.toLowerCase().match(/[a-z0-9+#]+/g) ?? [];
    if (parts.every((p) => words.has(p) || words.has(p.replace(/s$/, "")))) continue;
    // A known skill was judged above, spelling differences included.
    if (skillsIn(w).length || missing.some((s) => s.name.includes(w))) continue;
    out.push(`the name ${w}`);
  }
  for (const [what, re] of CLAIMS) {
    const m = withoutBold(text).match(re);
    if (m && !re.test(allowed)) out.push(`a claim of ${what} (“${m[0]}”)`);
  }
  return out;
}

export type GroundingResult = { ok: boolean; problems: string[]; evidence: Evidence[]; newWords: string[] };

/** Checks one edit. `line` is the line being replaced, `quotes` what the edit rests on. */
export function checkEdit(line: { text: string; entry: string | null; kind: LineKind }, after: string, quotes: string[], facts: Fact[]): GroundingResult {
  const problems: string[] = [];
  const evidence: Evidence[] = [];
  for (const q of quotes) {
    const want = fold(q);
    if (!want) continue;
    const at = facts.filter((f) => (want.length < 12 ? skillsIn(f.text).some((s) => s.match.test(q)) || fold(f.text) === want : fold(f.text).includes(want)));
    if (!at.length) { problems.push(`This quote isn't in your profile or base resume: “${q.slice(0, 120)}”`); continue; }
    // What was done in one job can't be claimed for another.
    const usable = line.entry === null ? at[0] : at.find((f) => f.entry !== null && fold(f.entry) === fold(line.entry!));
    if (!usable) problems.push(`“${q.slice(0, 120)}” is from ${at[0].source}, so it can't support a line about ${line.entry}.`);
    else evidence.push({ source: usable.source, quote: q });
  }
  const allowed = [line.text, ...evidence.map((e) => e.quote)].join("\n");
  const extra = unsupported(after, allowed);
  if (extra.length) problems.push(`Nothing quoted supports ${extra.join(", ")}.`);

  const known = new Set(contentWords(allowed).map(stem));
  const words = [...new Set(contentWords(after))];
  const newWords = words.filter((w) => !known.has(stem(w)));
  if (newWords.length >= 6 && newWords.length > words.length / 2) problems.push("Most of the wording is new, so it can't be checked against what you wrote. Stay closer to the original line.");
  return { ok: problems.length === 0, problems, evidence, newWords };
}
