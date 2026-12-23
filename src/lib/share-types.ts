// "Share my journey" cards: what can go on a public card and how it reads. Client-safe.
// The numbers on a card are always worked out on the server from the student's real tracker data
// at the moment they create the link; the student only chooses which ones to show.

import type { Tier } from "@/lib/achievements";

export type ShareStatKey =
  | "applications" | "companies" | "interviews" | "offers" | "responseRate" | "bestStreak" | "activeDays" | "roundsCleared";

export const SHARE_STATS: { key: ShareStatKey; label: string; suffix?: string }[] = [
  { key: "applications", label: "Applications sent" },
  { key: "companies", label: "Companies" },
  { key: "interviews", label: "Interview calls" },
  { key: "roundsCleared", label: "Rounds cleared" },
  { key: "offers", label: "Offers" },
  { key: "responseRate", label: "Response rate", suffix: "%" },
  { key: "bestStreak", label: "Best streak", suffix: " days" },
  { key: "activeDays", label: "Active days" },
];
export const DEFAULT_STATS: ShareStatKey[] = ["applications", "interviews", "offers", "bestStreak"];

/** Which stretch of time the numbers cover. from/to are YYYY-MM-DD; null means open-ended. */
export type SharePeriod = { mode: "all" | "current" | "custom"; from: string | null; to: string | null };

/**
 * A moment to celebrate on the card. Interview calls, online assessments and offers come from the
 * student's own applications (so they're real); a new job can also be typed in.
 */
export type MomentKind = "interview" | "assessment" | "offer" | "landed";
export const MOMENTS: { kind: MomentKind; label: string; pill: string; none: string }[] = [
  { kind: "interview", label: "Interview call", pill: "Interview call 🎯", none: "No interview calls in your tracker yet. Move an application to Interview Scheduled (or add an interview round) and it shows up here." },
  { kind: "assessment", label: "Online assessment", pill: "Online assessment 📝", none: "No online assessments in your tracker yet. Move an application to Online Assessment (or add an OA round) and it shows up here." },
  { kind: "offer", label: "Offer", pill: "Offer 🎉", none: "No offers in your tracker yet. Move an application to Offer Received and it shows up here." },
  { kind: "landed", label: "New job", pill: "New role 🎉", none: "" },
];
export const momentMeta = (kind: MomentKind) => MOMENTS.find((m) => m.kind === kind)!;

/** An application that reached a moment, for the picker. `on` is YYYY-MM-DD. */
export type MomentChoice = { id: string; company: string; role: string; on: string | null };
export type MomentChoices = Record<"interview" | "assessment" | "offer", MomentChoice[]>;

export type ShareOptions = {
  /** How the name appears: full name, first name only, or anonymous. */
  name: "full" | "first" | "none";
  headline: boolean;
  stats: ShareStatKey[];
  badges: boolean;
  /** The moment on the card: an application of theirs (interview/assessment/offer) or a typed new job. */
  moment: { kind: MomentKind; applicationId: string | null; role: string; company: string } | null;
  period: SharePeriod;
};

/** The frozen contents of a card. */
export type ShareSnapshot = {
  v: 1;
  name: string | null;
  headline: string | null;
  stats: { key: ShareStatKey; value: number }[];
  badges: { id: string; tier: Tier; label: string; title: string; icon: string; shape: string }[];
  moment: { kind: MomentKind; role: string; company: string } | null;
  /** First application month ("2026-06") and length of the search in days, when known. */
  since: string | null;
  days: number | null;
  /** The period the numbers cover, when it isn't "all time" (YYYY-MM-DD, to may be null = up to the share day). */
  range?: { from: string; to: string | null } | null;
  /** Day the card was made (YYYY-MM-DD). */
  on: string;
};

const SINGULAR: Partial<Record<ShareStatKey, string>> = {
  applications: "Application sent", companies: "Company", interviews: "Interview call",
  roundsCleared: "Round cleared", offers: "Offer", activeDays: "Active day",
};

/** The stat's label, singular when the value is 1 ("1 interview call"). */
export function statLabel(key: ShareStatKey, value?: number) {
  if (value === 1 && SINGULAR[key]) return SINGULAR[key]!;
  return SHARE_STATS.find((s) => s.key === key)?.label ?? key;
}

export function statValue(key: ShareStatKey, value: number) {
  const s = SHARE_STATS.find((x) => x.key === key);
  return `${value.toLocaleString("en-IN")}${s?.suffix ?? ""}`;
}

/** A stat as a phrase: "84 applications sent", "17-day best streak", "44% response rate". */
export function statPhrase(key: ShareStatKey, value: number) {
  if (key === "bestStreak") return `${value}-day best streak`;
  if (key === "responseRate") return `${value}% response rate`;
  return `${value.toLocaleString("en-IN")} ${statLabel(key, value).toLowerCase()}`;
}

/** Number and unit separately, for big-number tiles ("17" + "days"). */
export function statParts(key: ShareStatKey, value: number) {
  if (key === "bestStreak") return { num: String(value), unit: value === 1 ? "day" : "days" };
  if (key === "responseRate") return { num: String(value), unit: "%" };
  return { num: value.toLocaleString("en-IN"), unit: "" };
}

/** The card's main line. */
export function shareTitle(s: ShareSnapshot) {
  const m = s.moment;
  if (m?.kind === "interview" && m.company) return `Got an interview call from ${m.company}`;
  if (m?.kind === "assessment" && m.company) return `Got an online assessment from ${m.company}`;
  if (m?.kind === "offer" && m.company) return `Got an offer from ${m.company}`;
  if (m?.kind === "landed") {
    if (m.role && m.company) return `Landed ${m.role} at ${m.company}`;
    if (m.company) return `Landed a new role at ${m.company}`;
    if (m.role) return `Landed a new role: ${m.role}`;
  }
  return "My job search, by the numbers";
}

/** The role under the title for interview/OA/offer moments ("for SDE 1"). */
export function momentRole(s: ShareSnapshot) {
  const m = s.moment;
  return m && m.kind !== "landed" && m.role ? `for ${m.role}` : null;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const monthLabel = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;

/** "Sep 2026 – Dec 2026 · 95 days" / "Tracking since Jun 2026 · 185 days" for the card footer. */
export function periodLabel(s: ShareSnapshot) {
  const days = s.days ? ` · ${s.days} ${s.days === 1 ? "day" : "days"}` : "";
  if (s.range) return `${monthLabel(s.range.from.slice(0, 7))} – ${monthLabel((s.range.to ?? s.on).slice(0, 7))}${days}`;
  return `${s.since ? `Tracking since ${monthLabel(s.since)}` : "Tracked"}${days}`;
}
