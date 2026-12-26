// What went wrong when a page shows the error screen (error-view.tsx).

const text = (err: unknown) => (err instanceof Error ? err.message : String(err ?? ""));
const digestOf = (err: unknown) => (err instanceof Error && "digest" in err && typeof err.digest === "string" ? err.digest : null);

/**
 * The page's data stopped arriving part way: a dropped connection, or a server that went away.
 * React calls this "Connection closed" (#412 in production). Loading it again usually works.
 */
export function isCutOff(err: unknown) {
  return !digestOf(err) && /Connection closed|React error #412\b|network error|Failed to fetch|Load failed/i.test(text(err));
}

/** What to quote when reporting it: the server's log reference, or React's error number. */
export function errorReference(err: unknown) {
  const react = text(err).match(/React error #(\d+)/)?.[1];
  return digestOf(err) ?? (react ? `web-${react}` : null);
}

/** Reloading by itself stops after this many tries in a minute; then the student sees the error. */
const TRIES = 2, WINDOW_MS = 60_000;
let tries: number[] = [];

/** Only looks, so it's safe while rendering, which React may do twice. */
export const mayRetry = (now = Date.now()) => tries.filter((t) => now - t < WINDOW_MS).length < TRIES;

/** Counts a try; call it as the page is loaded again. */
export function countRetry(now = Date.now()) {
  tries = [...tries.filter((t) => now - t < WINDOW_MS), now];
}
