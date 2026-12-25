// Compares a resume with a job description and suggests edits. Client-safe and pure.
//
// Nothing here writes new sentences. The suggestions only reorder what's there, or add a skill the
// student already has on record. Rewording comes from a connected AI, through resume-grounding.ts.

import { contentWords, numbersIn, type Evidence, type Fact } from "@/lib/resume-grounding";
import { closure, skillNamed, skillsIn, type Skill } from "@/lib/resume-skills";
import { fold, splitSkills, type Edit, type ParsedResume, type ResumeLine } from "@/lib/resume-text";

export type Requirement = {
  skill: string;
  must: boolean;
  /** The sentence of the job description that asks for it. */
  asked: string;
  mentions: number;
  /** Requirements with the same number are alternatives ("React, Angular or Vue"). */
  anyOf: number | null;
};
export type Job = { requirements: Requirement[]; years: { min: number; max: number | null } | null; words: string[] };

const NICE = /\b(nice[- ]to[- ]have|good[- ]to[- ]have|great[- ]to[- ]have|preferred|preferably|bonus|a plus|is a plus|plus points?|added advantage|an advantage|desirable|optional|brownie|ideally)\b/i;
const MUST = /\b(must[- ]have|required|requirements?|mandatory|minimum qualifications?|basic qualifications?|what you('|’)?ll need|what we('|’)?re looking for|you have|who you are)\b/i;
const SKIP = /^(about (us|the company|[A-Z]\w+$)|who we are|our (story|mission|culture|values)|benefits|perks|what we offer|why join|life at|equal (opportunity|employment)|diversity|compensation|how to apply|privacy)/i;
const CHOICE = /\bor\b|\bone of\b|\bany of\b|\bsimilar\b|\bequivalent\b|\be\.g\.|\bsuch as\b|\blike\b/i;
const isHeading = (l: string) => l.length <= 70 && !/[.;,]$/.test(l) && l.split(/\s+/).length <= 8;
/** Too general to report on its own once something more exact is asked for. */
const GENERIC = new Set(["APIs", "Containers", "Automated testing", "Relational databases"]);

export function readJob(text: string): Job {
  const found = new Map<string, Requirement>();
  let mode: "must" | "nice" | "skip" = "must";
  let years: Job["years"] = null;
  let choice = 0;
  const kept: string[] = [];
  const rows = text.replace(/\r/g, "").replace(/<[^>]{1,200}>/g, "\n").split("\n").map((l) => l.replace(/^[\s•·*▪●○–-]+/, "").trim()).filter(Boolean);
  for (const row of rows) {
    if (isHeading(row) && !skillsIn(row).length) {
      if (SKIP.test(row)) { mode = "skip"; continue; }
      if (NICE.test(row)) { mode = "nice"; continue; }
      if (MUST.test(row) || /:$/.test(row) || /^(responsibilities|qualifications|skills|the role|about (the|this) (role|job|position)|what you|your)/i.test(row)) { mode = "must"; continue; }
    }
    if (mode === "skip") continue;
    kept.push(row);
    for (const sentence of row.split(/(?<=[.;!?])\s+(?=[A-Z])/)) {
      if (!years) {
        const y = sentence.match(/(\d{1,2})\s*(?:\+|(?:-|–|to)\s*(\d{1,2}))?\s*\+?\s*(?:years?|yrs?)/i);
        if (y && +y[1] <= 20 && !/\b(founded|ago|history|over the (last|past))\b/i.test(sentence)) years = { min: +y[1], max: y[2] ? +y[2] : null };
      }
      const skills = skillsIn(sentence);
      const nice = mode === "nice" || NICE.test(sentence);
      // "X, Y or Z" is a choice only when the "or" sits among the skills.
      const group = skills.length > 1 && CHOICE.test(sentence) ? ++choice : null;
      for (const s of skills) {
        const old = found.get(s.name);
        if (!old) found.set(s.name, { skill: s.name, must: !nice, asked: sentence.slice(0, 300), mentions: 1, anyOf: group });
        else {
          old.mentions++;
          if (!nice && !old.must) Object.assign(old, { must: true, asked: sentence.slice(0, 300) });
          // Asked for plainly somewhere else: no longer just one of several choices.
          if (group === null) old.anyOf = null;
        }
      }
    }
  }
  const names = [...found.keys()];
  const requirements = [...found.values()].filter((r) => !(GENERIC.has(r.skill) && names.some((n) => n !== r.skill && closure(n).includes(r.skill))));
  requirements.sort((a, b) => Number(b.must) - Number(a.must) || b.mentions - a.mentions);
  return { requirements, years, words: [...new Set(contentWords(kept.join(" ")))] };
}

export type MatchState = "shown" | "listed" | "covered" | "elsewhere" | "alternative" | "missing";
export type Match = Requirement & {
  state: MatchState;
  /** Where it was found, or which skill covers it. */
  where: string[];
  evidence: Evidence | null;
};
export type Advice = { title: string; detail: string };
export type Suggestion = {
  id: string;
  title: string;
  where: string;
  edit: Edit;
  before: string;
  after: string;
  reason: string;
  evidence: Evidence[];
};
export type Experience = { text: string; source: string; entry: string | null; matches: string[]; inResume: boolean };
export type Comparison = {
  matches: Match[];
  must: { met: number; total: number };
  nice: { met: number; total: number };
  years: { asked: string; have: number; fits: boolean } | null;
  suggestions: Suggestion[];
  experience: Experience[];
  advice: Advice[];
};

const placeOf = (l: ResumeLine) => l.entry ?? (l.label ? `Skills: ${l.label}` : l.section);
const has = (text: string, skill: Skill) => skill.match.test(text) || skillsIn(text).some((s) => s.name === skill.name);
export const MET: MatchState[] = ["shown", "listed", "covered"];

export function compareWithJob(job: Job, resume: ParsedResume, facts: Fact[], experienceYears: number | null): Comparison {
  const skillLines = resume.lines.filter((l) => l.kind === "skills");
  // A summary claims a skill just as a list does; only a job or project line shows it in use.
  const named = resume.lines.filter((l) => l.kind !== "bullet");
  const proof = [...resume.lines.filter((l) => l.kind === "bullet").map((l) => ({ text: l.text, place: placeOf(l) })), ...resume.entries.map((e) => ({ text: e.text, place: e.entry }))];
  const inResume = new Set([...proof, ...named].flatMap((x) => skillsIn(x.text).map((s) => s.name)));

  const matches: Match[] = job.requirements.map((r) => {
    const skill = skillNamed(r.skill)!;
    const shown = [...new Set(proof.filter((p) => has(p.text, skill)).map((p) => p.place))];
    const quote = proof.find((p) => has(p.text, skill));
    if (quote) return { ...r, state: "shown", where: shown, evidence: { source: `This resume, ${quote.place}`, quote: quote.text } };
    const listed = named.filter((l) => has(l.text, skill));
    if (listed.length) return { ...r, state: "listed", where: listed.map(placeOf), evidence: { source: `This resume, ${placeOf(listed[0])}`, quote: listed[0].text } };
    const via = [...inResume].filter((n) => closure(n).includes(r.skill));
    if (via.length) return { ...r, state: "covered", where: via, evidence: null };
    const fact = facts.find((f) => has(f.text, skill));
    if (fact) return { ...r, state: "elsewhere", where: [fact.source], evidence: { source: fact.source, quote: fact.text } };
    return { ...r, state: "missing", where: [], evidence: null };
  });
  for (const m of matches) if (m.state === "missing" && m.anyOf !== null) {
    const other = matches.find((o) => o.anyOf === m.anyOf && MET.includes(o.state));
    if (other) Object.assign(m, { state: "alternative", where: [other.skill] });
  }
  const tally = (must: boolean) => {
    const of = matches.filter((m) => m.must === must && m.state !== "alternative");
    return { met: of.filter((m) => MET.includes(m.state)).length, total: of.length };
  };

  const wanted = new Map(matches.map((m) => [m.skill, m.must ? 3 : 1]));
  const jobWords = new Set(job.words);
  const score = (text: string) => {
    const names = [...new Set(skillsIn(text).flatMap((s) => closure(s.name)))].filter((n) => wanted.has(n));
    const common = new Set(contentWords(text).filter((w) => jobWords.has(w))).size;
    return { names, value: names.reduce((s, n) => s + wanted.get(n)!, 0) + Math.min(2, common * 0.25) };
  };

  const current = new Set(resume.lines.map((l) => fold(l.text)));
  const pool = new Map<string, Experience & { value: number }>();
  const offer = (text: string, source: string, entry: string | null) => {
    const k = fold(text);
    const s = score(text);
    if (entry && s.names.length && !pool.has(k)) pool.set(k, { text, source, entry, matches: s.names, inResume: current.has(k), value: s.value });
  };
  const headings = new Set(resume.entries.map((e) => fold(e.text)));
  for (const l of resume.lines) if (l.kind === "bullet") offer(l.text, "This resume", l.entry);
  for (const f of facts) if (!headings.has(fold(f.text)) && f.text.split(" ").length > 8 && !f.text.includes(" · ")) offer(f.text, f.source, f.entry);
  const experience = [...pool.values()].sort((a, b) => b.value - a.value).slice(0, 6).map(({ value: _, ...e }) => (void _, e));

  return {
    matches, must: tally(true), nice: tally(false), experience,
    years: job.years && experienceYears !== null
      ? { asked: job.years.max ? `${job.years.min}–${job.years.max}` : `${job.years.min}+`, have: experienceYears, fits: experienceYears >= job.years.min && (job.years.max === null || experienceYears <= job.years.max + 1) }
      : null,
    suggestions: suggest(matches, resume, skillLines, score),
    advice: advise(matches, resume, score),
  };
}

const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

function suggest(matches: Match[], resume: ParsedResume, skillLines: ResumeLine[], score: (t: string) => { names: string[]; value: number }): Suggestion[] {
  const out: Suggestion[] = [];
  const rank = new Map(matches.map((m) => [m.skill, m.must ? 0 : 1]));

  // Skills the student has on record that the list doesn't name.
  const adds = new Map<ResumeLine, Match[]>();
  for (const m of matches) {
    if (!skillLines.length || (m.state !== "elsewhere" && m.state !== "covered" && !((m.state === "shown" || m.state === "listed") && !skillLines.some((l) => has(l.text, skillNamed(m.skill)!))))) continue;
    const group = skillNamed(m.skill)!.group;
    if (group === "practice" || GENERIC.has(m.skill)) continue;
    const fits = (l: ResumeLine) => skillsIn(l.text).filter((s) => s.group === group).length;
    const best = [...skillLines].sort((a, b) => fits(b) - fits(a))[0];
    adds.set(best, [...(adds.get(best) ?? []), m]);
  }

  for (const [n, l] of skillLines.entries()) {
    const items = splitSkills(l.text);
    const added = adds.get(l) ?? [];
    const place = (item: string) => Math.min(2, ...skillsIn(item).map((s) => rank.get(s.name) ?? 2));
    const all = [...items, ...added.map((m) => m.skill)];
    const sorted = all.map((x, i) => ({ x, i, r: place(x) })).sort((a, b) => a.r - b.r || a.i - b.i).map((s) => s.x);
    const after = sorted.join(", ");
    if (after === items.join(", ")) continue;
    const moved = sorted.filter((x) => place(x) < 2 && items.includes(x) && items.slice(0, items.indexOf(x)).some((y) => place(y) > place(x)));
    const reasons = [
      added.length ? `Adds ${list(added.map((m) => m.skill))}, which the job asks for and you have on record.` : "",
      moved.length ? `Puts ${list(moved)} first, because the job asks for ${moved.length === 1 ? "it" : "them"}.` : "",
    ].filter(Boolean);
    // Three items are read at a glance whatever their order.
    if (!reasons.length || (!added.length && items.length <= 3)) continue;
    out.push({
      id: `skills:${l.label ?? n}`, title: added.length ? `Name ${list(added.map((m) => m.skill))} in your skills` : `Lead ${l.label ?? "your skills"} with what the job asks for`,
      where: placeOf(l), edit: { type: "replace", before: l.text, after }, before: l.text, after, reason: reasons.join(" "),
      evidence: added.map((m) => m.evidence ?? { source: "This resume", quote: `${m.where[0]} includes ${m.skill}` }),
    });
  }

  const entries = [...new Set(resume.lines.filter((l) => l.kind === "bullet").map((l) => `${l.section}\n${l.entry}`))];
  for (const key of entries) {
    const bullets = resume.lines.filter((l) => l.kind === "bullet" && `${l.section}\n${l.entry}` === key);
    const scored = bullets.map((l) => ({ l, ...score(l.text) }));
    const best = [...scored].sort((a, b) => b.value - a.value)[0];
    if (bullets.length < 2 || best.l === bullets[0] || best.value < scored[0].value + 2) continue;
    out.push({
      id: `first:${key}`, title: `Open ${best.l.entry ?? best.l.section} with its closest line`, where: placeOf(best.l),
      edit: { type: "first", before: best.l.text }, before: best.l.text, after: best.l.text,
      reason: `It shows ${list(best.names)}, which the job asks for. The first line of a job gets read most.`, evidence: [{ source: "This resume", quote: best.l.text }],
    });
  }
  return out;
}

function advise(matches: Match[], resume: ParsedResume, score: (t: string) => { names: string[]; value: number }): Advice[] {
  const out: Advice[] = [];
  const gaps = matches.filter((m) => m.state === "missing" && m.must).map((m) => m.skill);
  if (gaps.length) out.push({
    title: `Not on your profile: ${list(gaps)}`,
    detail: "Nothing you've recorded shows these, so nothing here will add them. If you have used one, add it to your profile or base resume first. If many are missing, this may be the wrong job.",
  });
  const thin = matches.filter((m) => m.state === "listed" && m.must).map((m) => m.skill);
  if (thin.length) out.push({ title: `Only in your skills list or summary: ${list(thin)}`, detail: "No job or project line mentions these. If you used one at work, say where: a line about real use counts for more than a list." });
  const flat = resume.lines.filter((l) => l.kind === "bullet" && !numbersIn(l.text).length).map((l) => ({ l, ...score(l.text) })).filter((x) => x.names.length).sort((a, b) => b.value - a.value)[0];
  if (flat) out.push({ title: `A relevant line without a result (${flat.l.entry ?? flat.l.section})`, detail: `“${flat.l.text}” If you know a real figure for this, such as users, time saved or volume, add it yourself.` });
  return out;
}
