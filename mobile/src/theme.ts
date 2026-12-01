// Design tokens and domain constants (mirrors the web app's src/lib/constants.ts and tracks.ts).

export const C = {
  bg: "#0A0A0A", // Ink
  surface: "#1C1C1E", // Graphite
  surface2: "#262628",
  border: "rgba(238,238,238,0.09)",
  text: "#EEEEEE", // Mist
  muted: "#9A9AA0",
  primary: "#2BFF88", // Signal
  primaryText: "#0A0A0A",
  danger: "#FF5A5F",
  warn: "#FFB020",
  info: "#5AA9FF",
  faint: "#6E6E73",
  bar: "#141416",
  inputBorder: "rgba(238,238,238,0.14)",
};

/** Inter Tight: bold for headings (tight tracking), regular for body. */
export const F = {
  regular: "InterTight_400Regular",
  medium: "InterTight_500Medium",
  semibold: "InterTight_600SemiBold",
  bold: "InterTight_700Bold",
};

export const HEAT = ["#1C1C1E", "#123F25", "#187440", "#22B262", "#2BFF88"];

/** Same thresholds as the web heatmap: 0, 1, 2–3, 4–6, 7+. */
export function heatLevel(n: number) {
  if (n <= 0) return 0;
  if (n === 1) return 1;
  if (n <= 3) return 2;
  if (n <= 6) return 3;
  return 4;
}

export const STATUSES = [
  { key: "interested", label: "Interested", color: "#7C7C82" },
  { key: "saved", label: "Saved", color: "#A0A0A5" },
  { key: "applied", label: "Applied", color: "#5AA9FF" },
  { key: "resume_viewed", label: "Resume Viewed", color: "#8CC4FF" },
  { key: "recruiter_contacted", label: "Recruiter Contacted", color: "#7FD4FF" },
  { key: "online_assessment", label: "Online Assessment", color: "#FFD166" },
  { key: "interview_scheduled", label: "Interview Scheduled", color: "#FFB020" },
  { key: "interview_completed", label: "Interview Completed", color: "#FF9500" },
  { key: "offer", label: "Offer Received", color: "#2BFF88" },
  { key: "rejected", label: "Rejected", color: "#FF5A5F" },
  { key: "withdrawn", label: "Withdrawn", color: "#6E6E73" },
  { key: "no_response", label: "No Response", color: "#4A4A4F" },
] as const;
export const statusMeta = (k: string) => STATUSES.find((s) => s.key === k) ?? STATUSES[2];

export const ACTIVITY_TYPES = [
  { key: "applied", short: "Applied", color: "#2BFF88" },
  { key: "explored_portal", short: "Explored portal", color: "#5AA9FF" },
  { key: "searched_jobs", short: "Searched", color: "#8CC4FF" },
  { key: "saved_job", short: "Saved", color: "#A0A0A5" },
  { key: "followed_up", short: "Follow-up", color: "#7FD4FF" },
  { key: "recruiter_outreach", short: "Outreach", color: "#7FD4FF" },
  { key: "assessment", short: "Assessment", color: "#FFD166" },
  { key: "interview", short: "Interview", color: "#FFB020" },
  { key: "interview_prep", short: "Prep", color: "#FF9500" },
  { key: "resume_update", short: "Resume", color: "#EEEEEE" },
  { key: "profile_update", short: "Profile", color: "#22B262" },
] as const;
export const activityMeta = (k: string) => ACTIVITY_TYPES.find((a) => a.key === k) ?? ACTIVITY_TYPES[0];

export const TRACKS = [
  { key: "software", label: "Software Engineering" },
  { key: "data", label: "Data & Analytics" },
  { key: "design", label: "Design" },
  { key: "product", label: "Product Management" },
  { key: "marketing", label: "Marketing & Growth" },
  { key: "sales", label: "Sales & Business Development" },
  { key: "finance", label: "Finance & Accounting" },
  { key: "operations", label: "Operations, HR & Admin" },
  { key: "general", label: "Other / General" },
];
export const trackLabel = (k: string) => TRACKS.find((t) => t.key === k)?.label ?? "Other / General";

const ROUND_LABELS: Record<string, string> = {
  recruiter_screen: "Recruiter screening", online_assessment: "Online assessment", take_home: "Take-home assignment",
  dsa: "DSA round", machine_coding: "Machine coding", lld: "LLD round", hld: "HLD / system design",
  technical: "Technical interview", skills_interview: "Skills interview", case_study: "Case study",
  portfolio_review: "Portfolio review", presentation: "Presentation", panel: "Panel interview",
  hiring_manager: "Hiring manager", hr: "HR discussion",
};
export const roundLabel = (k: string) => ROUND_LABELS[k] ?? k.replace(/_/g, " ");

export const OUTCOMES: Record<string, { label: string; color: string }> = {
  scheduled: { label: "Scheduled", color: "#5AA9FF" },
  completed: { label: "Awaiting result", color: "#FFB020" },
  passed: { label: "Passed", color: "#2BFF88" },
  failed: { label: "Not cleared", color: "#FF5A5F" },
  cancelled: { label: "Cancelled", color: "#6E6E73" },
};

export const fmtDate = (iso: string | null | undefined, withYear = false) =>
  iso
    ? new Date(iso.length === 10 ? iso + "T00:00:00Z" : iso).toLocaleDateString("en-US", {
        month: "short", day: "numeric", ...(withYear ? { year: "numeric" } : {}), ...(iso.length === 10 ? { timeZone: "UTC" } : {}),
      })
    : "—";

/** "YYYY-MM-DD" ± n days, in UTC arithmetic (dates here are calendar days, not instants). */
export function addDays(day: string, n: number) {
  const d = new Date(day + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Today/Yesterday/Tomorrow or "Mon, Nov 30". */
export function relDay(day: string, today: string) {
  const diff = Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === -1) return "Yesterday";
  if (diff === 1) return "Tomorrow";
  return new Date(day + "T00:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

export const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

export const initials = (name: string) =>
  name.trim().split(/\s+/).map((p) => p[0] ?? "").slice(0, 2).join("").toUpperCase() || "?";

export const firstName = (name: string) => {
  const f = name.trim().split(/\s+/)[0] ?? "";
  return f ? f[0].toUpperCase() + f.slice(1) : "";
};
