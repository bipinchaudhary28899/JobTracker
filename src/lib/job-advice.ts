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
export const MAX_AGE_DAYS = 3;

/** Whether a job counts as new: posted in the last few days or, where the site gives no date, first seen then. */
export const isRecentJob = (postedAt: Date | null, firstSeenAt: Date, now = Date.now()) =>
  now - (postedAt ?? firstSeenAt).getTime() < (MAX_AGE_DAYS + 1) * 86400_000;
