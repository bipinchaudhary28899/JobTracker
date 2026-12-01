import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import type { CandidateProfile } from "./api";

// Mirrors the web app's src/lib/candidate-profile.ts (labels, kit facts, completeness).

export const SEARCH_STATUSES = [
  { key: "active", label: "Actively looking", color: "#2BFF88" },
  { key: "open", label: "Open to offers", color: "#FFB020" },
  { key: "not_looking", label: "Not looking", color: "#9A9AA0" },
] as const;
export const searchStatusMeta = (k: string) => SEARCH_STATUSES.find((s) => s.key === k) ?? SEARCH_STATUSES[0];

export const WORK_MODES = ["Remote", "Hybrid", "On-site"] as const;

export const COMMON_QUESTIONS = [
  "Tell us about yourself",
  "Why are you looking for a change?",
  "What is your notice period / earliest joining date?",
  "Total and relevant experience",
  "Current and expected CTC",
  "Are you open to relocating?",
  "Why do you want to join us?",
  "Describe a project you're proud of",
];

const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export function kitFacts(p: CandidateProfile) {
  const notice = p.noticeDays === null ? null : p.noticeDays === 0 ? "Immediate joiner" : `${p.noticeDays} days`;
  return [
    { key: "experience", label: "Total experience", value: p.experienceYears === null ? null : `${num(p.experienceYears)} ${p.experienceYears === 1 ? "year" : "years"}` },
    { key: "current", label: "Current role", value: [p.currentTitle, p.currentCompany].filter(Boolean).join(" at ") || null },
    { key: "currentCtc", label: "Current CTC", value: p.currentCtcLpa === null ? null : `${num(p.currentCtcLpa)} LPA` },
    { key: "expectedCtc", label: "Expected CTC", value: p.expectedCtcLpa === null ? null : `${num(p.expectedCtcLpa)} LPA` },
    { key: "notice", label: "Notice period", value: notice },
    { key: "location", label: "Current location", value: p.location },
    { key: "preferred", label: "Preferred locations", value: p.preferredLocations.join(", ") || null },
    { key: "linkedin", label: "LinkedIn", value: p.linkedinUrl },
    { key: "github", label: "GitHub", value: p.githubUrl },
    { key: "portfolio", label: "Portfolio", value: p.portfolioUrl },
    { key: "resume", label: "Resume link", value: p.resumeUrl },
  ].filter((f): f is { key: string; label: string; value: string } => Boolean(f.value));
}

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

/** Copies text with a light haptic; returns false if the clipboard refused. */
export async function copyText(value: string) {
  try {
    await Clipboard.setStringAsync(value);
    Haptics.selectionAsync().catch(() => {});
    return true;
  } catch {
    return false;
  }
}
