// What to do about an opening, best first. Apart from job-match.ts so pages don't ship its rules.
export const ADVICE = {
  now: { label: "Apply immediately", rank: 0 },
  apply: { label: "Apply", rank: 1 },
  read: { label: "Read it first", rank: 2 },
  low: { label: "Low priority", rank: 3 },
  skip: { label: "Skip", rank: 4 },
  done: { label: "Already applied", rank: 5 },
} as const;
export type Advice = keyof typeof ADVICE;

/** Older postings are Low priority: most people who apply have done so by then. */
export const MAX_AGE_DAYS = 7;

/** Whether a job counts as new: posted in the last few days or, where the site gives no date, first seen then. */
export const isRecentJob = (postedAt: Date | null, firstSeenAt: Date, now = Date.now()) =>
  now - (postedAt ?? firstSeenAt).getTime() < (MAX_AGE_DAYS + 1) * 86400_000;

/** Why a job was dismissed. Optional; kept to see what the list gets wrong, never used to change a score. */
export const DISMISS_REASONS = {
  too_senior: "Too senior", too_junior: "Too junior", wrong_stack: "Wrong tech stack", low_pay: "Low pay",
  location: "Location", company: "Company", not_a_match: "Not a real match", other: "Other",
} as const;
export type DismissReason = keyof typeof DISMISS_REASONS;
export const isDismissReason = (v: unknown): v is DismissReason => typeof v === "string" && Object.hasOwn(DISMISS_REASONS, v);
