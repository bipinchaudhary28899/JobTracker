// Shared, client-safe domain constants.
// Status colours follow the JobTracker stage signals (saved / applied / interview / offer / rejected).

export const STATUSES = [
  { key: "interested", label: "Interested", color: "#7C7C82", stage: "pre" },
  { key: "saved", label: "Saved", color: "#A0A0A5", stage: "pre" },
  { key: "applied", label: "Applied", color: "#5AA9FF", stage: "active" },
  { key: "resume_viewed", label: "Resume Viewed", color: "#8CC4FF", stage: "active" },
  { key: "recruiter_contacted", label: "Recruiter Contacted", color: "#7FD4FF", stage: "response" },
  { key: "online_assessment", label: "Online Assessment", color: "#FFD166", stage: "response" },
  { key: "interview_scheduled", label: "Interview Scheduled", color: "#FFB020", stage: "interview" },
  { key: "interview_completed", label: "Interview Completed", color: "#FF9500", stage: "interview" },
  { key: "offer", label: "Offer Received", color: "#2BFF88", stage: "offer" },
  { key: "rejected", label: "Rejected", color: "#FF5A5F", stage: "closed" },
  { key: "withdrawn", label: "Withdrawn", color: "#6E6E73", stage: "closed" },
  { key: "no_response", label: "No Response", color: "#4A4A4F", stage: "closed" },
] as const;

export type StatusKey = (typeof STATUSES)[number]["key"];
export const STATUS_KEYS = STATUSES.map((s) => s.key) as [StatusKey, ...StatusKey[]];
export const statusMeta = (key: string) => STATUSES.find((s) => s.key === key) ?? STATUSES[2];

/** Statuses that mean the application actually went out. */
export const SUBMITTED: StatusKey[] = [
  "applied", "resume_viewed", "recruiter_contacted", "online_assessment",
  "interview_scheduled", "interview_completed", "offer", "rejected", "withdrawn", "no_response",
];
/** A meaningful recruiter response (anything past "viewed", rejection included). */
export const RESPONDED: StatusKey[] = [
  "recruiter_contacted", "online_assessment", "interview_scheduled",
  "interview_completed", "offer", "rejected",
];
export const INTERVIEWED: StatusKey[] = ["interview_scheduled", "interview_completed", "offer"];
/** Still in play: submitted and not closed. */
export const ACTIVE: StatusKey[] = [
  "applied", "resume_viewed", "recruiter_contacted", "online_assessment",
  "interview_scheduled", "interview_completed",
];

export const ACTIVITY_TYPES = [
  { key: "applied", label: "Applied to jobs", short: "Applied", color: "#2BFF88" },
  { key: "explored_portal", label: "Explored a job portal", short: "Explored portal", color: "#5AA9FF" },
  { key: "searched_jobs", label: "Searched for jobs", short: "Searched", color: "#38bdf8" },
  { key: "saved_job", label: "Saved jobs", short: "Saved", color: "#a78bfa" },
  { key: "followed_up", label: "Followed up", short: "Follow-up", color: "#22d3ee" },
  { key: "recruiter_outreach", label: "Recruiter outreach", short: "Outreach", color: "#2dd4bf" },
  { key: "assessment", label: "Completed an assessment", short: "Assessment", color: "#f59e0b" },
  { key: "interview", label: "Attended an interview", short: "Interview", color: "#FFB020" },
  { key: "interview_prep", label: "Interview preparation", short: "Prep", color: "#e879f9" },
  { key: "resume_update", label: "Updated resume", short: "Resume", color: "#facc15" },
  { key: "profile_update", label: "Updated LinkedIn / GitHub / portfolio", short: "Profile", color: "#a3e635" },
] as const;

export type ActivityKey = (typeof ACTIVITY_TYPES)[number]["key"];
export const ACTIVITY_KEYS = ACTIVITY_TYPES.map((a) => a.key) as [ActivityKey, ...ActivityKey[]];
export const activityMeta = (key: string) =>
  ACTIVITY_TYPES.find((a) => a.key === key) ?? ACTIVITY_TYPES[0];

export const JOB_LEVELS = ["Intern", "Junior", "Mid-level", "Senior", "Lead"] as const;
export const WORK_MODES = ["Remote", "Hybrid", "On-site"] as const;
export const EMPLOYMENT_TYPES = ["Full-time", "Contract", "Internship", "Part-time"] as const;
export const PORTAL_CATEGORIES = [
  "Job Board", "Company Careers", "Startup", "Remote", "Community", "Other",
] as const;

/** Heatmap intensity from a day's contribution count. */
export function contributionLevel(count: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) return 0;
  if (count === 1) return 1;
  if (count <= 3) return 2;
  if (count <= 6) return 3;
  return 4;
}

export const MOTIVATION = [
  "Consistency beats intensity.",
  "Your next opportunity could be one application away.",
  "Small steps every day add up to offers.",
  "Show up today. Future you will thank you.",
];

export const ROUND_OUTCOMES = [
  { key: "scheduled", label: "Scheduled", color: "#60a5fa" },
  { key: "completed", label: "Done, awaiting result", color: "#f59e0b" },
  { key: "passed", label: "Passed", color: "#22c55e" },
  { key: "failed", label: "Not cleared", color: "#f43f5e" },
  { key: "cancelled", label: "Cancelled", color: "#71717a" },
] as const;
export type OutcomeKey = (typeof ROUND_OUTCOMES)[number]["key"];
export const OUTCOME_KEYS = ROUND_OUTCOMES.map((o) => o.key) as [OutcomeKey, ...OutcomeKey[]];
export const outcomeMeta = (key: string) => ROUND_OUTCOMES.find((o) => o.key === key) ?? ROUND_OUTCOMES[0];

export { ROUND_KEYS, roundMeta, type RoundKey } from "@/lib/tracks";
