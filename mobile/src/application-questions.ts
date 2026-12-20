import type { CandidateProfile, ProfileAnswer } from "./api";

type ProfilePatch = Partial<CandidateProfile>;

/**
 * The questions job application forms keep asking (Naukri chatbots, LinkedIn Easy Apply,
 * company career sites). When a student has answered all of them once, an AI agent filling
 * forms for them never has to stop mid-application to ask. Answering is optional: the app
 * shows progress and nudges, it never blocks.
 *
 * Some are profile fields (experience, CTC, notice, locations); the rest are saved answers,
 * tagged with the question's `key`. Older answers without a key still count when their
 * question matches `match`, so nobody retypes what they already saved.
 *
 * Copied from the web app's src/lib/application-questions.ts: keep them in step.
 */

export type QuestionKind = "number" | "yesno" | "text" | "choice";
export type QuestionGroup = "pay" | "work" | "about" | "skills";
export type ProfileFieldKey =
  | "experienceYears" | "currentCompany" | "currentCtcLpa" | "expectedCtcLpa" | "noticeDays" | "location" | "preferredLocations";

export type AppQuestion = {
  key: string;
  group: QuestionGroup;
  q: string;
  kind: QuestionKind;
  options?: string[];
  unit?: string;
  hint?: string;
  placeholder?: string;
  /** Kept in this profile field rather than in saved answers. */
  field?: ProfileFieldKey;
  /** Counts an older saved answer (no key) whose question matches. */
  match?: RegExp;
  /** For "years with <skill>" questions: the skill. */
  skill?: string;
};

export const QUESTION_GROUPS: { key: QuestionGroup; label: string }[] = [
  { key: "pay", label: "Pay, notice and location" },
  { key: "work", label: "Work and interviews" },
  { key: "about", label: "About you" },
  { key: "skills", label: "Skills and experience" },
];

const YES_NO = ["Yes", "No"];

export const APPLICATION_QUESTIONS: AppQuestion[] = [
  // Pay, notice and location
  { key: "experience", group: "pay", q: "Total years of experience", kind: "number", unit: "years", field: "experienceYears" },
  { key: "current_company", group: "pay", q: "Current company", kind: "text", field: "currentCompany" },
  { key: "current_ctc", group: "pay", q: "Current CTC", kind: "number", unit: "LPA", field: "currentCtcLpa" },
  { key: "ctc_breakup", group: "pay", q: "How much of your current CTC is fixed, and how much variable?", kind: "text", placeholder: "e.g. 8 LPA fixed, no variable pay", match: /current ctc|fixed.*variable|ctc break/i },
  { key: "expected_ctc", group: "pay", q: "Expected CTC", kind: "number", unit: "LPA", field: "expectedCtcLpa", hint: "Your minimum. Forms that pay more for the role can be asked more." },
  { key: "in_hand", group: "pay", q: "Current monthly in-hand salary", kind: "number", unit: "₹ / month", match: /in.?hand (salary|pay)|monthly in.?hand|take.?home/i },
  { key: "notice", group: "pay", q: "Notice period", kind: "number", unit: "days", field: "noticeDays", hint: "0 means you can join immediately." },
  { key: "serving_notice", group: "pay", q: "Are you serving your notice? If so, your last working day", kind: "text", placeholder: "e.g. Not serving notice yet", match: /last working day|serving (your )?notice/i },
  { key: "join_early", group: "pay", q: "Can you join earlier than your notice period (e.g. within 15 days) if needed?", kind: "yesno", options: YES_NO, match: /join (earlier|immediately|within)|early joining|buy.?out/i },
  { key: "offer_in_hand", group: "pay", q: "Do you have an offer in hand?", kind: "yesno", options: YES_NO, match: /offer in hand/i },
  { key: "location", group: "pay", q: "Current city", kind: "text", field: "location" },
  { key: "preferred_locations", group: "pay", q: "Preferred locations, in order", kind: "text", field: "preferredLocations", placeholder: "e.g. Bengaluru, Pune, Remote" },
  { key: "relocate", group: "pay", q: "Are you willing to relocate?", kind: "yesno", options: YES_NO, match: /relocat/i },

  // Work and interviews
  { key: "office_5_days", group: "work", q: "OK to work from the office 5 days a week?", kind: "yesno", options: YES_NO, match: /(5|five) days a week|work(ing)? from (the )?office/i },
  { key: "shift", group: "work", q: "Open to shift or night-shift work?", kind: "yesno", options: YES_NO, match: /\bshift/i },
  { key: "in_person_interview", group: "work", q: "Can you attend in-person interviews or walk-in drives?", kind: "yesno", options: YES_NO, match: /in.?person|walk.?in|\bf2f\b|face.to.face/i },
  { key: "weekend_interview", group: "work", q: "Available for virtual interviews on Saturdays?", kind: "yesno", options: YES_NO, match: /saturday|weekend/i },
  { key: "interview_date", group: "work", q: "When an offered interview date doesn't suit you, what should be said?", kind: "text", placeholder: "e.g. Available any weekday this week", match: /interview date|date (offered )?has passed/i },
  { key: "contract", group: "work", q: "Open to contract or freelance roles?", kind: "yesno", options: YES_NO, match: /contract|freelanc/i },
  { key: "bond", group: "work", q: "OK signing a service agreement or bond?", kind: "yesno", options: YES_NO, match: /\bbond\b|service agreement/i },
  { key: "sponsorship", group: "work", q: "Do you need visa sponsorship?", kind: "yesno", options: YES_NO, match: /sponsor/i },
  { key: "non_compete", group: "work", q: "Are you bound by a non-compete agreement?", kind: "yesno", options: YES_NO, match: /non.?compete/i },

  // About you
  { key: "dob", group: "about", q: "Date of birth", kind: "text", placeholder: "DD/MM/YYYY", match: /date of birth|\bdob\b/i },
  { key: "gender", group: "about", q: "Gender", kind: "choice", options: ["Male", "Female", "Non-binary", "Prefer not to say"], match: /gender|salutation/i },
  { key: "disability", group: "about", q: "Do you have a disability?", kind: "choice", options: ["No", "Yes", "Prefer not to say"], match: /disabilit/i },
  { key: "citizenship", group: "about", q: "Nationality and citizenship", kind: "text", placeholder: "e.g. Indian; no permanent residency elsewhere", match: /citizenship|nationality/i },
  { key: "passport", group: "about", q: "Do you hold a valid passport?", kind: "yesno", options: YES_NO, match: /passport/i },
  { key: "qualification", group: "about", q: "Highest qualification (degree, college, years, score)", kind: "text", match: /highest qualification/i },
  { key: "marks", group: "about", q: "10th, 12th and graduation scores", kind: "text", placeholder: "e.g. 10th: 87%, 12th: 85%, B.Tech: 7.8 CGPA", match: /\b(10th|12th|ssc|hsc)\b.*\b(marks|score|percent|cgpa)|\bmarks\b|10th \/ 12th/i },
  { key: "gap", group: "about", q: "Any gap in education or career? Why?", kind: "text", placeholder: "e.g. No gap", match: /\bgap\b/i },
  { key: "product_company", group: "about", q: "Have you worked at a product-based company?", kind: "yesno", options: YES_NO, match: /product.based/i },
  { key: "people_management", group: "about", q: "People management: years, and how many people you manage", kind: "text", placeholder: "e.g. None", match: /people management|direct reports|team size/i },
  { key: "government_employee", group: "about", q: "Are you a government employee?", kind: "yesno", options: YES_NO, match: /government employee/i },
  { key: "pf", group: "about", q: "Was PF deducted in all your jobs?", kind: "yesno", options: YES_NO, match: /\bpf\b|provident/i },
  { key: "why_change", group: "about", q: "Why are you looking for a change?", kind: "text", match: /looking for a change|why .*(change|switch|leav)/i },

  // Skills and experience (plus one "years with <skill>" per profile skill)
  { key: "ai_tools", group: "skills", q: "AI coding tools you use, and for how long", kind: "text", placeholder: "e.g. GitHub Copilot (1 year), Claude Code (2 years)", match: /ai coding tools/i },
  { key: "ai_assisted", group: "skills", q: "Years of AI-assisted software development", kind: "number", unit: "years", match: /ai.assisted/i },
  { key: "llm_apps", group: "skills", q: "Years building AI / LLM features", kind: "number", unit: "years", match: /llm|large language|generative ai|gen ?ai/i },
  { key: "rag", group: "skills", q: "Years implementing RAG", kind: "number", unit: "years", match: /\brag\b|retrieval.augmented/i },
  { key: "dsa", group: "skills", q: "Rate your DSA skills from 1 to 10", kind: "number", match: /\bdsa\b|data structures/i },
  { key: "other_languages", group: "skills", q: "Experience in languages outside your main stack (e.g. Python, Java, .NET)", kind: "text", placeholder: "e.g. Python: none. Java: 0 years", match: /python|\bjava\b|\.net/i },
];

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** One "years with <skill>" question per profile skill (up to 20). */
export function skillQuestions(skills: string[]): AppQuestion[] {
  return skills.slice(0, 20).map((skill) => ({
    key: `skill:${slug(skill)}`,
    group: "skills" as const,
    q: `Years of experience with ${skill}`,
    kind: "number" as const,
    unit: "years",
    skill,
    match: new RegExp(`(^|[^a-z0-9])${esc(skill.toLowerCase())}([^a-z0-9]|$)`, "i"),
  }));
}

/** "4 years: React, Node.js\n2 years: Docker" style answers → skill (lowercase) → years. */
function skillYearsFrom(answers: ProfileAnswer[]) {
  const years = new Map<string, string>();
  let index = -1;
  answers.forEach((a, i) => {
    if (a.key || !/years of experience by skill|skill.?years/i.test(a.q)) return;
    for (const line of a.a.split(/\n|;/)) {
      const m = line.match(/^\s*(\d+(?:\.\d+)?)\+?\s*(?:years?|yrs?)\s*:\s*(.+)$/i);
      if (!m) continue;
      index = i;
      // "Redux / Redux Toolkit" counts for each name.
      for (const s of m[2].split(/,|\s\/\s/)) {
        const k = s.trim().toLowerCase();
        if (k && !years.has(k)) years.set(k, m[1]);
      }
    }
  });
  return { years, index };
}

function fieldValue(p: CandidateProfile, f: ProfileFieldKey): string | null {
  const v = p[f];
  if (Array.isArray(v)) return v.length ? v.join(", ") : null;
  return v === null || v === undefined || v === "" ? null : String(v);
}

export type ChecklistItem = AppQuestion & { value: string | null; answerIndex: number };

/** Every question with its current answer, and how many are answered. */
export function questionChecklist(p: CandidateProfile) {
  const questions = [...APPLICATION_QUESTIONS, ...skillQuestions(p.skills)];
  const used = new Set<number>();
  const combined = skillYearsFrom(p.answers);
  if (combined.index >= 0) used.add(combined.index);
  const items: ChecklistItem[] = questions.map((q) => {
    if (q.field) return { ...q, value: fieldValue(p, q.field), answerIndex: -1 };
    let i = p.answers.findIndex((a) => a.key === q.key);
    if (i < 0 && q.match) {
      i = p.answers.findIndex((a, j) =>
        !used.has(j) && !a.key && q.match!.test(a.q) && (!q.skill || /year|experience/i.test(a.q)));
    }
    if (i >= 0) {
      used.add(i);
      return { ...q, value: p.answers[i].a.trim() || null, answerIndex: i };
    }
    const fromCombined = q.skill ? combined.years.get(q.skill.toLowerCase()) ?? null : null;
    return { ...q, value: fromCombined, answerIndex: -1 };
  });
  const missing = items.filter((i) => i.value === null);
  return { items, answered: items.length - missing.length, total: items.length, missing, usedAnswers: used };
}

/** The profile change that saves `value` as the answer to `item`. */
export function answerPatch(p: CandidateProfile, item: ChecklistItem, value: string): ProfilePatch {
  const v = value.trim();
  if (item.field) {
    if (item.field === "preferredLocations") return { preferredLocations: v ? v.split(/[,\n]/).map((s) => s.trim()).filter(Boolean) : [] };
    if (item.kind === "number") return { [item.field]: v === "" ? null : Number(v) } as ProfilePatch;
    return { [item.field]: v || null } as ProfilePatch;
  }
  const answer: ProfileAnswer = { key: item.key, q: item.q, a: v };
  const answers = item.answerIndex >= 0
    ? p.answers.map((a, i) => (i === item.answerIndex ? { ...answer, q: a.key ? a.q : item.q } : a))
    : [...p.answers, answer];
  return { answers: answers.filter((a) => a.key !== item.key || a.a) };
}

/**
 * The standard question this exact wording is (for the AI connector's save_answer). Only an exact
 * match counts: a loose one could overwrite a different answer ("offer in hand" is not the in-hand
 * salary). Loosely worded answers are still recognised by questionChecklist when counting.
 */
export function standardQuestionFor(question: string, skills: string[]): AppQuestion | null {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const all = [...APPLICATION_QUESTIONS.filter((q) => !q.field), ...skillQuestions(skills)];
  return all.find((q) => norm(q.q) === norm(question)) ?? null;
}
