import { z } from "zod";

// The candidate profile: what a student tells employers. Shared by the web page,
// its server actions and the /api/v1/profile endpoint the Android app uses.

export const SEARCH_STATUSES = [
  { key: "active", label: "Actively looking" },
  { key: "open", label: "Open to offers" },
  { key: "not_looking", label: "Not looking" },
] as const;
export type SearchStatus = (typeof SEARCH_STATUSES)[number]["key"];
export const searchStatusLabel = (key: string) => SEARCH_STATUSES.find((s) => s.key === key)?.label ?? "Actively looking";

export const PROFILE_WORK_MODES = ["Remote", "Hybrid", "On-site"] as const;

/** Questions application forms keep asking; offered as one-tap starters for saved answers. */
export const COMMON_QUESTIONS = [
  "Tell us about yourself",
  "Why are you looking for a change?",
  "What is your notice period / earliest joining date?",
  "Total and relevant experience",
  "Current and expected CTC",
  "Are you open to relocating?",
  "Why do you want to join us?",
  "Describe a project you're proud of",
] as const;

const blankToNull = (v: unknown) => (v === "" || v === undefined ? null : v);
const text = (max: number) => z.preprocess(blankToNull, z.string().trim().max(max).nullable());
const amount = (max: number) => z.preprocess(blankToNull, z.coerce.number().min(0).max(max).nullable());
// "linkedin.com/in/you" is fine: add the https:// people leave off. Only http(s) links are kept.
const link = z.preprocess(
  (v) => {
    const s = typeof v === "string" ? v.trim() : v;
    if (s === "" || s === undefined) return null;
    return typeof s === "string" && !/^[a-z][a-z0-9+.-]*:/i.test(s) ? `https://${s}` : s;
  },
  z.url({ protocol: /^https?$/, error: "Enter a link starting with https://" }).max(2000).nullable(),
);
// A list typed as "React, Node.js" or one per line; duplicates (any case) dropped.
const list = (maxItems: number, maxLen: number) =>
  z.preprocess(
    (v) => (typeof v === "string" ? v.split(/[,\n]/) : v),
    z.array(z.string().trim().max(maxLen))
      .transform((items) => {
        const seen = new Set<string>();
        return items.filter((s) => s && !seen.has(s.toLowerCase()) && seen.add(s.toLowerCase()));
      })
      .pipe(z.array(z.string()).max(maxItems, `Keep it to ${maxItems} or fewer.`)),
  );

export const AnswerSchema = z.object({
  /** Set when this answers one of the standard application questions (see application-questions.ts). */
  key: z.string().regex(/^[a-z0-9_:-]{1,80}$/).optional(),
  q: z.string().trim().min(1, "Add the question.").max(300),
  a: z.string().trim().max(2000),
});

/** Room for every standard application question plus the student's own. */
export const MAX_ANSWERS = 150;

export const CandidateProfileSchema = z.object({
  headline: text(160),
  currentTitle: text(120),
  currentCompany: text(120),
  experienceYears: amount(60),
  currentCtcLpa: amount(1000),
  expectedCtcLpa: amount(1000),
  noticeDays: z.preprocess(blankToNull, z.coerce.number().int().min(0).max(365).nullable()),
  location: text(120),
  preferredLocations: list(15, 80),
  workModes: z.array(z.enum(PROFILE_WORK_MODES)).max(3).transform((m) => [...new Set(m)]),
  searchStatus: z.enum(["active", "open", "not_looking"]),
  skills: list(40, 40),
  about: text(3000),
  linkedinUrl: link,
  githubUrl: link,
  portfolioUrl: link,
  resumeUrl: link,
  answers: z.array(AnswerSchema).max(MAX_ANSWERS, `Keep it to ${MAX_ANSWERS} saved answers.`),
});

export type CandidateProfile = z.infer<typeof CandidateProfileSchema>;
export type ProfileAnswer = CandidateProfile["answers"][number];

export const EMPTY_PROFILE: CandidateProfile = {
  headline: null, currentTitle: null, currentCompany: null, experienceYears: null, currentCtcLpa: null,
  expectedCtcLpa: null, noticeDays: null, location: null, preferredLocations: [], workModes: [],
  searchStatus: "active", skills: [], about: null, linkedinUrl: null, githubUrl: null, portfolioUrl: null,
  resumeUrl: null, answers: [],
};

/** Any subset of the profile, plus the account name (kept on users). */
export const ProfilePatchSchema = CandidateProfileSchema.partial().extend({
  name: z.string().trim().min(1, "Name is required.").max(100).optional(),
}).strict();
export type ProfilePatch = z.infer<typeof ProfilePatchSchema>;

const lpa = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)} LPA`;
const years = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)} ${n === 1 ? "year" : "years"}`;

/** The facts application forms ask for, ready to copy. Empty ones are left out. */
export function kitFacts(p: CandidateProfile) {
  const notice = p.noticeDays === null ? null : p.noticeDays === 0 ? "Immediate joiner" : `${p.noticeDays} days`;
  return [
    { key: "experience", label: "Total experience", value: p.experienceYears === null ? null : years(p.experienceYears) },
    { key: "current", label: "Current role", value: [p.currentTitle, p.currentCompany].filter(Boolean).join(" at ") || null },
    { key: "currentCtc", label: "Current CTC", value: p.currentCtcLpa === null ? null : lpa(p.currentCtcLpa) },
    { key: "expectedCtc", label: "Expected CTC", value: p.expectedCtcLpa === null ? null : lpa(p.expectedCtcLpa) },
    { key: "notice", label: "Notice period", value: notice },
    { key: "location", label: "Current location", value: p.location },
    { key: "preferred", label: "Preferred locations", value: p.preferredLocations.join(", ") || null },
    { key: "linkedin", label: "LinkedIn", value: p.linkedinUrl },
    { key: "github", label: "GitHub", value: p.githubUrl },
    { key: "portfolio", label: "Portfolio", value: p.portfolioUrl },
    { key: "resume", label: "Resume link", value: p.resumeUrl },
  ].filter((f): f is { key: string; label: string; value: string } => Boolean(f.value));
}

/** How much of the profile is filled in, 0-100, and the next thing worth adding. */
export function completeness(p: CandidateProfile) {
  const checks: [boolean, string][] = [
    [Boolean(p.headline || p.currentTitle), "Add a headline"],
    [p.experienceYears !== null, "Add your experience"],
    [p.expectedCtcLpa !== null, "Add your expected CTC"],
    [p.noticeDays !== null, "Add your notice period"],
    [Boolean(p.location), "Add your location"],
    [p.skills.length >= 3, "Add at least 3 skills"],
    [Boolean(p.linkedinUrl), "Add your LinkedIn"],
    [Boolean(p.resumeUrl || p.portfolioUrl || p.githubUrl), "Add a resume, portfolio or GitHub link"],
    [Boolean(p.about), "Write a short summary"],
    [p.answers.length >= 3, "Save 3 answers you reuse"],
  ];
  const done = checks.filter(([ok]) => ok).length;
  return { percent: Math.round((done / checks.length) * 100), next: checks.find(([ok]) => !ok)?.[1] ?? null };
}
