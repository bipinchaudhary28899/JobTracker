import Constants from "expo-constants";
import { fetch as streamFetch } from "expo/fetch";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { CheckError, LIVE, readSteps, type CheckResult, type Step } from "./check-all";

// ---- Server address
// Build-time default: EXPO_PUBLIC_API_URL, then app.json extra.apiUrl, then the Android
// emulator's alias for the host Mac. Users can change it on the sign-in screen
// (stored on the device), so one APK works against any JobTracker server.
const asUrl = (v: unknown) => (typeof v === "string" && /^https?:\/\//i.test(v.trim()) ? v.trim() : undefined);
const fromConfig = asUrl((Constants.expoConfig?.extra as { apiUrl?: unknown } | undefined)?.apiUrl);
const fromEnv = asUrl(process.env.EXPO_PUBLIC_API_URL);
const fallback = Platform.OS === "android" ? "http://10.0.2.2:3100" : "http://localhost:3100";

function clean(url: string) {
  return url.trim().replace(/\/+$/, "").replace(/\/api\/v1$/i, "");
}

export const DEFAULT_API_URL = clean(fromEnv ?? fromConfig ?? fallback);

const TOKEN_KEY = "cq_token";
const SERVER_KEY = "jt_server";
let baseUrl = DEFAULT_API_URL;
let memoryToken: string | null = null;
/** The admin panel's own sign-in (POST /admin/login). Kept in memory only, so it ends with the app or the account's sign-in. */
let adminToken: string | null = null;
let onUnauthorized: (() => void) | null = null;
let onConsentRequired: (() => void) | null = null;
let onAccountChanged: (() => void) | null = null;
let screensFor: string | null = null;

const store = {
  get: async (k: string) => (Platform.OS === "web" ? globalThis.localStorage?.getItem(k) ?? null : SecureStore.getItemAsync(k)),
  set: async (k: string, v: string) => (Platform.OS === "web" ? globalThis.localStorage?.setItem(k, v) : SecureStore.setItemAsync(k, v)),
  del: async (k: string) => (Platform.OS === "web" ? globalThis.localStorage?.removeItem(k) : SecureStore.deleteItemAsync(k)),
};

export const getServerUrl = () => baseUrl;

export async function loadServerUrl() {
  const saved = asUrl(await store.get(SERVER_KEY).catch(() => null));
  baseUrl = saved ? clean(saved) : DEFAULT_API_URL;
  return baseUrl;
}

/** Saves a server address after checking it answers as a JobTracker server. */
export async function setServerUrl(input: string) {
  let url = input.trim();
  if (!/^https?:\/\//i.test(url)) url = `http://${url}`;
  url = clean(url);
  await checkServer(url);
  baseUrl = url;
  if (url === DEFAULT_API_URL) await store.del(SERVER_KEY);
  else await store.set(SERVER_KEY, url);
  return url;
}

export async function checkServer(url: string) {
  let res: Response;
  try {
    res = await withTimeout(fetch(`${clean(url)}/api/v1/health`), 8000);
  } catch {
    throw new ApiError(`Couldn't reach ${clean(url)}. Check the address and that you're on the same network.`, 0);
  }
  const data = (await res.json().catch(() => ({}))) as { app?: string };
  if (!res.ok || data.app !== "jobtracker") throw new ApiError("That address isn't a JobTracker server.", res.status);
}

// ---- Session token
export async function loadToken() {
  memoryToken = await store.get(TOKEN_KEY);
  return memoryToken;
}
export function setAdminToken(t: string | null) {
  adminToken = t;
}
export async function saveToken(t: string) {
  memoryToken = t;
  adminToken = null;
  await store.set(TOKEN_KEY, t);
}
export async function clearToken() {
  memoryToken = null;
  adminToken = null;
  await store.del(TOKEN_KEY);
}
export const getToken = () => memoryToken;
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}
/** Called when the server says the privacy notice must be agreed to first (403 consent_required). */
export function setConsentRequiredHandler(fn: () => void) {
  onConsentRequired = fn;
}

/** The account whose data is on screen. Sent with every change, so the server refuses it if the sign-in is another account's. */
export function setScreensAccount(id: string | null) {
  screensFor = id;
}
export const accountHeader = (): Record<string, string> => (screensFor ? { "X-JT-Account": screensFor } : {});
/** Called when the server refused a change because the sign-in is now another account's (409 account_changed). */
export function setAccountChangedHandler(fn: () => void) {
  onAccountChanged = fn;
}

export class ApiError extends Error {
  constructor(message: string, public status: number, public fieldErrors?: Record<string, string[]>, public code?: string) {
    super(message);
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout")), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

type Init = { method?: string; body?: unknown; timeoutMs?: number };
const request = (path: string, init: Init, accept = "application/json") => ({
  method: init.method ?? "GET",
  headers: {
    Accept: accept,
    ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
    ...(memoryToken ? { Authorization: `Bearer ${memoryToken}` } : {}),
    ...(init.method && init.method !== "GET" ? accountHeader() : {}),
    ...(adminToken && path.startsWith("/admin") ? { "X-JT-Admin": adminToken } : {}),
  } as Record<string, string>,
  body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
});
const unreachable = (e: unknown) => new ApiError(
  e instanceof Error && e.message === "timeout"
    ? "The server took too long to answer. Try again."
    : "Can't reach JobTracker. Check your connection and try again.",
  0,
);

/** What can earn a badge. */
const COUNTS = /^\/(applications|activities|rounds|interviews|portals|referrals|openings|import)\b/;
const savedListeners = new Set<() => void>();
/** Called after something that can earn a badge is saved. Returns the way to stop listening. */
export function onSaved(fn: () => void) {
  savedListeners.add(fn);
  return () => { savedListeners.delete(fn); };
}

export async function api<T = unknown>(path: string, init: Init = {}): Promise<T> {
  let res: Response;
  try {
    res = await withTimeout(fetch(`${baseUrl}/api/v1${path}`, request(path, init)), init.timeoutMs ?? 20000);
  } catch (e) {
    throw unreachable(e);
  }
  const data = await answer<T>(path, res);
  if (init.method && init.method !== "GET" && COUNTS.test(path)) savedListeners.forEach((fn) => fn());
  return data;
}

/** The openings check, which tells how far it is while it runs. React Native's own fetch can't read an answer as it arrives; Expo's can. */
export async function apiCheck(body: { since?: string }, onStep: (s: Step) => void): Promise<CheckResult> {
  const path = "/openings/refresh", init = { method: "POST", body };
  let res: Awaited<ReturnType<typeof streamFetch>>;
  try {
    res = await withTimeout(streamFetch(`${baseUrl}/api/v1${path}`, request(path, init, `${LIVE}, application/json`)), 300_000);
  } catch (e) {
    throw unreachable(e);
  }
  // Refused, or a server from before live progress, which answers once at the end.
  if (!res.ok || !res.body || !res.headers.get("content-type")?.includes(LIVE)) return answer<CheckResult>(path, res);
  try {
    return await readSteps(res.body.getReader(), onStep);
  } catch (e) {
    throw e instanceof CheckError ? new ApiError(e.message, 500) : unreachable(e);
  }
}

/** The answer's data, or the error it stands for. */
async function answer<T>(path: string, res: { ok: boolean; status: number; json(): Promise<unknown> }): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string; fieldErrors?: Record<string, string[]> };
  if (res.status === 401 && memoryToken && !path.startsWith("/auth/")) {
    await clearToken();
    onUnauthorized?.();
    throw new ApiError("Your session ended. Sign in again.", 401);
  }
  if (res.status === 403 && data.code === "consent_required") onConsentRequired?.();
  if (res.status === 409 && data.code === "account_changed") onAccountChanged?.();
  if (res.status === 429) throw new ApiError(data.error ?? "Too many attempts. Wait a few minutes and try again.", 429);
  if (!res.ok) {
    const msg = res.status >= 500 ? "Something went wrong on the server. Try again in a moment." : data.error ?? `Request failed (${res.status})`;
    throw new ApiError(msg, res.status, data.fieldErrors, data.code);
  }
  return data as T;
}

/** Message for any error thrown by `api` (or anything else). */
export const errorMessage = (e: unknown, fallbackMsg = "Something went wrong.") => (e instanceof ApiError ? e.message : fallbackMsg);

/** Absolute URL for an API path (used for authenticated downloads). */
export const apiUrl = (path: string) => `${baseUrl}/api/v1${path}`;

// ---- API types (subset of what the server returns)
export type Me = {
  user: { id: string; name: string; email: string; timezone: string; track: string; today: string };
  track: { key: string; label: string; roles: string[]; skills: string[]; skillLabel: string; rounds: string[] };
  options: {
    portals: { id: string; name: string }[]; resumes: { id: string; name: string }[];
    /** Every experiment's groups. Missing on servers from before experiments. */
    groups?: { id: string; label: string; experiment: string; running: boolean; assigned: number }[];
  };
  /** Missing on servers older than 1.3.0. */
  privacy?: { consentRequired: boolean; version: string; noticePath: string; changes?: string | null };
  /** Missing on servers older than 1.5.0. */
  account?: {
    admin: boolean; plan: "free" | "premium";
    /** Just got Premium and hasn't seen the celebration. Missing on older servers. */
    premiumWelcome?: boolean;
  };
};

export type BadgeLevel = { tier: AchievementBadge["tier"]; at: number | null };
/** One badge to celebrate (the web app's src/lib/badge-celebration.ts). `from` is null for a new badge. */
export type BadgeMoment = {
  key: string; name: string; shape: "hex" | "shield" | "round" | "crest"; from: BadgeLevel | null; to: BadgeLevel;
  word: string; detail: string; tiers: AchievementBadge["tier"][];
};
/** GET /achievements/celebrate. `levels` goes back with POST once it plays. */
export type DueBadges = { show: BadgeMoment[]; more: number; levels: Record<string, number> };

/** The server's privacy notice, in English or Hindi. */
export const privacyNoticeUrl = (lang: "en" | "hi" = "en") => `${baseUrl}/privacy${lang === "hi" ? "?lang=hi" : ""}`;

export type DayStat = { date: string; count: number; byType: Record<string, number> };
export type Activity = {
  id: string; type: string; title: string; quantity: number; duration_minutes?: number | null;
  occurred_at: string; is_auto: boolean; day?: string; portal_name?: string | null; company?: string | null;
};

export type Dashboard = {
  today: string; year: number; years: number[]; heatmap: DayStat[];
  streaks: { current: number; longest: number; activeToday: boolean; totalActiveDays: number };
  metrics: Record<string, number>;
  week: { contributions: number; applications: number; start: string };
  month: { contributions: number };
  weekly: { start: string; current: Record<string, number>; previous: Record<string, number> };
  recent: Activity[];
  followUps: { id: string; company: string; title: string; status: string; nextFollowUp: string | null }[];
  pipeline: { status: string; n: number }[];
  goals: Record<string, number>;
  user: { name: string; track: string };
};

export type Application = {
  id: string; company: string; title: string; status: string; location: string | null; workMode: string | null;
  dateApplied: string | null; nextFollowUp: string | null; portalId: string | null; portalName: string | null;
  salaryMinLpa: number | null; salaryMaxLpa: number | null; techStack: string[]; roleCategory: string | null;
  jobUrl: string | null; notes: string | null; recruiterName: string | null; recruiterEmail: string | null;
  jobLevel?: string | null; updatedAt?: string; resumeName?: string | null;
};

export type Round = {
  id: string; round_type: string; title: string | null; scheduled_at: string | null; outcome: string;
  difficulty: number | null; topics: string[]; questions: string | null; performance_notes: string | null;
  feedback: string | null; next_steps: string | null;
  /** Missing on servers older than the Interviews screen. */
  question_log?: AskedQuestion[]; interviewer_name?: string | null; interviewer_role?: string | null;
  interviewer_linkedin?: string | null; interviewer_notes?: string | null;
};
export type QuestionResult = "solved" | "partial" | "missed";
export type AskedQuestion = { question: string; topic: string | null; result: QuestionResult | null; notes: string | null };

export type Portal = {
  id: string; name: string; url: string | null; category: string; last_visited: string | null; visits: number;
  jobs_discovered: number; is_favorite: boolean; applications: number; callbacks: number; interviews: number;
  offers: number; login_email: string | null; login_username: string | null; sign_in_method: string | null;
};

// ---- Phase 3
export type NotificationItem = {
  key: string;
  kind: "follow_up" | "interview" | "assessment" | "no_response" | "daily_goal" | "contact" | "referral";
  title: string; body: string; dueAt: string | null;
  group: "overdue" | "today" | "upcoming";
  applicationId: string | null; read: boolean;
};
export type Notifications = { unread: number; items: NotificationItem[] };

/** A person in the job search (referrer, recruiter, ...). Dates are YYYY-MM-DD. */
export type Contact = {
  id: string; name: string; company: string | null; role: string | null;
  relation: "referrer" | "recruiter" | "hiring_manager" | "peer" | "other";
  email: string | null; phone: string | null; linkedinUrl: string | null;
  referralStatus: "none" | "to_ask" | "asked" | "referred" | "declined";
  askedOn: string | null; lastContacted: string | null; nextFollowUp: string | null;
  applicationId: string | null; applicationCompany: string | null; applicationTitle: string | null;
  notes: string | null; updatedAt: string;
};

export type CalendarEvent = {
  id: string; kind: "interview" | "assessment" | "follow_up" | "applied";
  date: string; at: string | null; title: string; subtitle: string | null;
  applicationId: string | null; status: string | null;
};

export type ReminderSettings = {
  followUps: boolean; interviews: boolean; assessments: boolean; noResponse: boolean; noResponseDays: number;
  dailyGoal: boolean; dailyGoalCount: number; dailyReminderTime: string; defaultFollowUpDays: number;
};

/** GET /achievements (the web app's src/lib/achievements.ts). Locked (free plan): no values, every badge unearned. */
export type AchievementBadge = {
  id: string; threshold: number; tier: "bronze" | "silver" | "gold" | "platinum" | "diamond";
  title: string; label: string; earned: boolean; earnedAt: string | null;
};
export type AchievementSeries = {
  key: string; group: string; name: string; description: string; icon: string; shape: "hex" | "shield" | "round";
  value: number | null; display: string | null; percentHint?: boolean; badges: AchievementBadge[];
  next: { threshold: number; title: string; progress: number; remaining: number } | null;
};
/** A badge for several goals together. */
export type AchievementCombo = {
  key: string; name: string; description: string; tier: AchievementBadge["tier"]; earned: boolean; earnedAt: string | null;
  parts: { label: string; status: string; goal: string; done: boolean; progress: number }[];
};
export type Achievements = {
  locked: boolean;
  series: AchievementSeries[];
  /** Missing on a server from before the combinations. */
  combos?: AchievementCombo[];
  summary: {
    earned: number; total: number; byTier: Record<AchievementBadge["tier"], number>;
    latest: (AchievementBadge & { series: string; icon: string; shape: AchievementSeries["shape"] })[];
  };
  access: { premium: boolean; plan: "free" | "premium"; requested: boolean };
};
export type ProfileAnswer = { key?: string; q: string; a: string };
export type SearchStatus = "active" | "open" | "not_looking";
export type CandidateProfile = {
  headline: string | null; currentTitle: string | null; currentCompany: string | null;
  experienceYears: number | null; currentCtcLpa: number | null; expectedCtcLpa: number | null; noticeDays: number | null;
  location: string | null; preferredLocations: string[]; workModes: string[]; searchStatus: SearchStatus;
  skills: string[]; about: string | null; linkedinUrl: string | null; githubUrl: string | null;
  portfolioUrl: string | null; resumeUrl: string | null; answers: ProfileAnswer[];
};
export type ProfileOverview = {
  user: { name: string; email: string; avatarUrl: string | null; track: string; timezone: string; memberSince: string };
  profile: CandidateProfile;
  updatedAt: string | null;
  stats: {
    applications: number; companies: number; responded: number; responseRate: number; interviews: number; offers: number;
    firstApplied: string | null; currentStreak: number; longestStreak: number; activeDays: number;
  };
  platforms: { name: string; n: number }[];
};
