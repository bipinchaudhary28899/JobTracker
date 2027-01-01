// What counts toward a badge: the checks that keep repeats and token entries out. Pure, so they can be tested.
import { companyKey } from "@/lib/job-match";

const plain = (s: string | null | undefined) => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");

export type SentApplication = { company: string; title: string; location: string | null; url: string | null; applied: string };

/** Applying to the same job again after this many days is a new application, not the first one logged twice. */
const REPEAT_DAYS = 30;
const daysApart = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;

/**
 * One date per application that went out. One is a repeat when its company, title, place and link are the
 * same as another's from the 30 days before, or, when either has no link, the rest is the same on the same
 * day. Two openings with the same title and different links are two jobs.
 */
export function distinctApplications(apps: SentApplication[]): string[] {
  const kept = new Map<string, { link: string; applied: string }[]>();
  // Those with a link first, so an entry without one is measured against them.
  for (const a of [...apps].sort((x, y) => Number(!x.url) - Number(!y.url) || x.applied.localeCompare(y.applied))) {
    const job = [companyKey(a.company), plain(a.title), plain(a.location)].join("|");
    const link = plain(a.url);
    const others = kept.get(job) ?? [];
    const repeat = others.some((o) => (link && o.link ? link === o.link && daysApart(a.applied, o.applied) <= REPEAT_DAYS : a.applied === o.applied));
    if (!repeat) kept.set(job, [...others, { link, applied: a.applied }]);
  }
  return [...kept.values()].flat().map((a) => a.applied);
}

/** One date per company, the first application to it. "Acme Pvt Ltd" and "Acme India" are one company. */
export function distinctCompanies(apps: Pick<SentApplication, "company" | "applied">[]): string[] {
  const first = new Map<string, string>();
  for (const a of apps) {
    const key = companyKey(a.company);
    if (!key) continue;
    const seen = first.get(key);
    if (!seen || a.applied < seen) first.set(key, a.applied);
  }
  return [...first.values()];
}

/** The shortest prep session that counts. */
export const PREP_MINUTES = 15;

/** Sessions long enough to count. The minutes are optional when logging, so without them one a day counts. */
export function prepSessions(logged: { day: string; minutes: number | null }[]): string[] {
  const timed = logged.filter((p) => p.minutes !== null && p.minutes >= PREP_MINUTES).map((p) => p.day);
  const untimed = new Set(logged.filter((p) => p.minutes === null).map((p) => p.day));
  return [...timed, ...untimed];
}

/** Outreach without the same entry logged again on the same day. */
export function distinctOutreach(logged: { day: string; type: string; title: string; applicationId: string | null }[]): string[] {
  const once = new Map(logged.map((o) => [[o.day, o.type, plain(o.title), o.applicationId ?? ""].join("|"), o.day]));
  return [...once.values()];
}
