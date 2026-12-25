// Reading job pages one at a time from sites that share a rate limit (Workday's). The hard part is
// telling "this job is gone" from "slow down": a job that is gone must not stop the ones behind it.

/** read: got it. gone: the site won't show this job, so ask again tomorrow. failed: try it next time. */
export type Answer = "read" | "gone" | "failed";

/**
 * What an error from getJson() says about the job. Workday answers 403, not 404, for a job that has
 * been taken down. 408 and 429 are about us, and 5xx and time-outs about the site.
 */
export const answerFor = (err: unknown): Answer => (err instanceof Error && /^4(?!08|29)\d\d$/.test(err.message) ? "gone" : "failed");

/**
 * Asks for each job in turn. A site that fails is left out of the rest of this check; two sites
 * failing in a row means the shared limit is reached, so it stops. Also stops after `maxMs`.
 */
export async function readInTurn<T>(jobs: T[], site: (job: T) => string, read: (job: T) => Promise<Answer>, opts: { pauseMs: number; maxMs: number }) {
  const until = Date.now() + opts.maxMs;
  const skip = new Set<string>();
  let failed = 0;
  for (const job of jobs) {
    if (skip.has(site(job))) continue;
    if (Date.now() >= until) return;
    const answer = await read(job);
    if (answer === "read") failed = 0;
    if (answer === "failed") {
      skip.add(site(job));
      if (++failed >= 2) return;
    }
    await new Promise((r) => setTimeout(r, opts.pauseMs));
  }
}
