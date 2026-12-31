// Design tokens and domain constants (mirrors the web app's src/lib/constants.ts and tracks.ts).

import { Appearance, StyleSheet } from "react-native";
import * as SecureStore from "expo-secure-store";

// ---- Themes. Dark is the JobTracker brand (Ink, Graphite, Signal, Mist). Light is "Paper & Emerald"
// (same as the web app): warm paper instead of stark white, the Signal green deepened to emerald so
// text and buttons keep their contrast (4.7:1 on paper; white on emerald 5.1:1).
export type Scheme = "dark" | "light";
export type ThemePref = Scheme | "system";

const DARK = {
  bg: "#0A0A0A", // Ink
  surface: "#1C1C1E", // Graphite
  surface2: "#262628",
  border: "rgba(238,238,238,0.09)",
  text: "#EEEEEE", // Mist
  muted: "#9A9AA0",
  primary: "#2BFF88", // Signal
  primaryText: "#0A0A0A",
  premium: "#3C3489",
  premiumText: "#CECBF6",
  danger: "#FF5A5F",
  warn: "#FFB020",
  info: "#5AA9FF",
  faint: "#6E6E73",
  bar: "#141416",
  sheet: "#18181A",
  toast: "#1E1E21",
  inputBorder: "rgba(238,238,238,0.14)",
};
const LIGHT: typeof DARK = {
  bg: "#F7F6F2", // Paper
  surface: "#FFFFFF",
  surface2: "#EFEEE8",
  border: "rgba(22,23,26,0.09)",
  text: "#16171A", // Ink
  muted: "#5F6168",
  primary: "#0B7F49", // Emerald
  primaryText: "#FFFFFF",
  premium: "#EEEDFE",
  premiumText: "#3C3489",
  danger: "#C9353B",
  warn: "#A65F00",
  info: "#2566C8",
  faint: "#8A8C93",
  bar: "#FFFFFF",
  sheet: "#FFFFFF",
  toast: "#FFFFFF",
  inputBorder: "rgba(22,23,26,0.16)",
};
const HEAT_DARK = ["#1C1C1E", "#123F25", "#187440", "#22B262", "#2BFF88"];
const HEAT_LIGHT = ["#ECEAE3", "#C3E7D0", "#85CFA4", "#3FAE72", "#0B7F49"];

const PREF_KEY = "jt_theme";
const readPref = (): ThemePref => {
  try {
    const v = SecureStore.getItem(PREF_KEY);
    return v === "light" || v === "dark" || v === "system" ? v : "dark";
  } catch {
    return "dark";
  }
};
const resolve = (pref: ThemePref): Scheme => (pref === "system" ? (Appearance.getColorScheme() === "light" ? "light" : "dark") : pref);

let pref: ThemePref = readPref();
let scheme: Scheme = resolve(pref);
/** Bumped on every switch; themed() styles rebuild when it changes. */
let version = 0;

/** The live colour tokens. Mutated in place on a theme switch, so `C.text` read at render is current. */
export const C = { ...(scheme === "light" ? LIGHT : DARK) };
/** Heatmap greens from empty to busiest (mutated in place like C). */
export const HEAT = [...(scheme === "light" ? HEAT_LIGHT : HEAT_DARK)];

export const getScheme = () => scheme;
export const getThemePref = () => pref;
export const themeVersion = () => version;

/** Applies a theme (saving the choice); returns true if the colours changed. */
export function setThemePref(next: ThemePref, opts: { save?: boolean } = {}) {
  pref = next;
  if (opts.save !== false) {
    try { SecureStore.setItem(PREF_KEY, next); } catch {}
  }
  const s = resolve(next);
  if (s === scheme && version > 0) return false;
  if (s === scheme && version === 0 && C.bg === (s === "light" ? LIGHT : DARK).bg) return false;
  scheme = s;
  Object.assign(C, s === "light" ? LIGHT : DARK);
  HEAT.splice(0, HEAT.length, ...(s === "light" ? HEAT_LIGHT : HEAT_DARK));
  version++;
  return true;
}

/**
 * A status or tier colour used as text: exact on dark; on light, blended 42% toward the ink so pale
 * hues (Resume Viewed blue, Assessment yellow, Platinum) stay readable on paper. Same as the web.
 */
export function ink(hex: string) {
  if (scheme !== "light" || !/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  const a = parseInt(hex.slice(1), 16);
  const b = parseInt(C.text.slice(1), 16);
  const mix = (sh: number) => Math.round(((a >> sh) & 255) * 0.58 + ((b >> sh) & 255) * 0.42);
  return "#" + [16, 8, 0].map((sh) => mix(sh).toString(16).padStart(2, "0")).join("");
}

/**
 * StyleSheet.create, but rebuilt whenever the theme changes. Use it for any styles that read C at
 * module level: `const st = themed(() => ({ row: { backgroundColor: C.surface } }))`.
 */
type StyleInput = Parameters<typeof StyleSheet.create>[0];
export function themed<T extends StyleInput>(make: () => T): Readonly<T> {
  let cache: Readonly<T> | null = null;
  let builtAt = -1;
  const get = () => {
    if (!cache || builtAt !== version) {
      cache = StyleSheet.create(make());
      builtAt = version;
    }
    return cache;
  };
  return new Proxy({} as Readonly<T>, {
    get: (_t, key) => (get() as Record<string | symbol, unknown>)[key],
    has: (_t, key) => key in (get() as object),
    ownKeys: () => Reflect.ownKeys(get() as object),
    getOwnPropertyDescriptor: (_t, key) => ({ ...Object.getOwnPropertyDescriptor(get() as object, key), configurable: true }),
  });
}

/** Inter Tight: bold for headings (tight tracking), regular for body. */
export const F = {
  regular: "InterTight_400Regular",
  medium: "InterTight_500Medium",
  semibold: "InterTight_600SemiBold",
  bold: "InterTight_700Bold",
};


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
    ? (iso.length === 10 ? new Date(iso + "T00:00:00Z") : parseTs(iso)).toLocaleDateString("en-US", {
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

/**
 * Parses a timestamp from the server. Besides ISO 8601 it accepts Postgres's text form
 * ("2026-12-05 22:56:52.342657+05:30"), which Hermes can't parse on its own (space separator,
 * microseconds, "+05" offsets), so dates never show as "Invalid Date".
 */
export function parseTs(v: string | null | undefined): Date {
  if (!v) return new Date(NaN);
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)(?:\.(\d+))?\s*(Z|[+-]\d{2}(?::?\d{2})?)?$/i.exec(v.trim());
  if (!m) return new Date(v);
  const [, d, t, frac, tz] = m;
  const ms = frac ? `.${(frac + "000").slice(0, 3)}` : "";
  const zone = !tz ? "" : /^z$/i.test(tz) ? "Z" : tz.length === 3 ? `${tz}:00` : tz.includes(":") ? tz : `${tz.slice(0, 3)}:${tz.slice(3)}`;
  return new Date(`${d}T${t.length === 5 ? `${t}:00` : t}${ms}${zone}`);
}

export const fmtTime = (iso: string) => parseTs(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

export const initials = (name: string) =>
  name.trim().split(/\s+/).map((p) => p[0] ?? "").slice(0, 2).join("").toUpperCase() || "?";

export const firstName = (name: string) => {
  const f = name.trim().split(/\s+/)[0] ?? "";
  return f ? f[0].toUpperCase() + f.slice(1) : "";
};
