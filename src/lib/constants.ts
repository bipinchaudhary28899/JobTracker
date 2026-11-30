// Shared, client-safe domain constants.

export const STATUSES = [
  { key: "interested", label: "Interested", color: "#94a3b8", stage: "pre" },
  { key: "saved", label: "Saved", color: "#a78bfa", stage: "pre" },
  { key: "applied", label: "Applied", color: "#60a5fa", stage: "active" },
  { key: "resume_viewed", label: "Resume Viewed", color: "#38bdf8", stage: "active" },
  { key: "recruiter_contacted", label: "Recruiter Contacted", color: "#22d3ee", stage: "response" },
  { key: "online_assessment", label: "Online Assessment", color: "#f59e0b", stage: "response" },
  { key: "interview_scheduled", label: "Interview Scheduled", color: "#f97316", stage: "interview" },
  { key: "interview_completed", label: "Interview Completed", color: "#fb923c", stage: "interview" },
  { key: "offer", label: "Offer Received", color: "#22c55e", stage: "offer" },
  { key: "rejected", label: "Rejected", color: "#f43f5e", stage: "closed" },
  { key: "withdrawn", label: "Withdrawn", color: "#71717a", stage: "closed" },
  { key: "no_response", label: "No Response", color: "#52525b", stage: "closed" },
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
  { key: "applied", label: "Applied to jobs", short: "Applied", color: "#22c55e" },
  { key: "explored_portal", label: "Explored a job portal", short: "Explored portal", color: "#60a5fa" },
  { key: "searched_jobs", label: "Searched for jobs", short: "Searched", color: "#38bdf8" },
  { key: "saved_job", label: "Saved jobs", short: "Saved", color: "#a78bfa" },
  { key: "followed_up", label: "Followed up", short: "Follow-up", color: "#22d3ee" },
  { key: "recruiter_outreach", label: "Recruiter outreach", short: "Outreach", color: "#2dd4bf" },
  { key: "assessment", label: "Completed an assessment", short: "Assessment", color: "#f59e0b" },
  { key: "interview", label: "Attended an interview", short: "Interview", color: "#f97316" },
  { key: "interview_prep", label: "Interview preparation", short: "Prep", color: "#e879f9" },
  { key: "resume_update", label: "Updated resume / portfolio", short: "Resume", color: "#facc15" },
] as const;

export type ActivityKey = (typeof ACTIVITY_TYPES)[number]["key"];
export const ACTIVITY_KEYS = ACTIVITY_TYPES.map((a) => a.key) as [ActivityKey, ...ActivityKey[]];
export const activityMeta = (key: string) =>
  ACTIVITY_TYPES.find((a) => a.key === key) ?? ACTIVITY_TYPES[0];

export const ROLE_CATEGORIES = [
  "SDE 1", "SDE 2", "SDE 3", "Software Engineer", "Backend Engineer", "Frontend Engineer",
  "Full Stack Developer", "Node.js Developer", "React.js Developer", "Java Developer",
  "Python Developer", "Data Engineer", "AI Engineer", "Machine Learning Engineer",
  "DevOps Engineer", "Cloud Engineer", "Platform Engineer", "Engineering Manager",
];

export const JOB_LEVELS = ["Intern", "Junior", "Mid-level", "Senior", "Lead"] as const;
export const WORK_MODES = ["Remote", "Hybrid", "On-site"] as const;
export const EMPLOYMENT_TYPES = ["Full-time", "Contract", "Internship", "Part-time"] as const;
export const PORTAL_CATEGORIES = [
  "Job Board", "Company Careers", "Startup", "Remote", "Community", "Other",
] as const;

export const TECH_SUGGESTIONS = [
  "JavaScript", "TypeScript", "Node.js", "Express", "NestJS", "React", "Next.js", "Angular",
  "Vue", "Java", "Spring Boot", "Python", "Django", "FastAPI", "Go", "C#", ".NET",
  "PostgreSQL", "MySQL", "MongoDB", "Redis", "Kafka", "GraphQL", "Docker", "Kubernetes",
  "AWS", "Azure", "GCP", "Microservices", "System Design", "DSA",
];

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
