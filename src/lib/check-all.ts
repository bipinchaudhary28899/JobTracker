// One press of "Check for new openings" can take several calls to the server (see refreshOpenings):
// this keeps calling until every site has been read. The app's copy in mobile/src is the same file.

export type CheckResult = {
  boards?: number; found?: number; failed?: { company: string; url: string | null; retry?: boolean; why?: string }[];
  startedAt?: string; left?: number; sitesLeft?: number; rest?: boolean;
};
export type Progress = { sites: number; done: number; found: number };

/** Give up on sites that still refuse after this many calls in a row without any progress. */
const STUCK = 4;
/** Sites that said "slow down" get a rest first. */
const REST_MS = 45_000;
/** A call that ran this long before failing had reached the server, so the check can be carried on. */
const UNDER_WAY_MS = 8_000;

export async function checkAll(
  call: (since?: string) => Promise<CheckResult>,
  onProgress: (p: Progress) => void = () => {},
  /** Whether an error means the connection was lost, not that the server said no. */
  lost: (err: unknown) => boolean = () => false,
  sleep: (ms: number) => Promise<unknown> = (ms) => new Promise((r) => setTimeout(r, ms)),
) {
  const began = Date.now();
  let r: CheckResult | undefined;
  for (let tries = 0; !r; tries++) {
    try {
      r = await call(tries ? new Date(began).toISOString() : undefined);
    } catch (err) {
      // A phone that moves from Wi-Fi to mobile data drops the call; what was read by then is saved.
      if (!lost(err) || tries >= STUCK || (!tries && Date.now() - began < UNDER_WAY_MS)) throw err;
      await sleep(REST_MS);
    }
  }
  const since = r.startedAt;
  let best = r.left ?? 0, stuck = 0;
  const failed = new Map((r.failed ?? []).filter((f) => f.retry === false).map((f) => [f.company, f]));
  const report = (r: CheckResult) => onProgress({ sites: r.boards ?? 0, done: (r.boards ?? 0) - (r.sitesLeft ?? 0), found: r.found ?? 0 });
  report(r);
  while (since && (r.left ?? 0) > 0 && stuck < STUCK) {
    if (r.rest || stuck) await sleep(REST_MS);
    try {
      r = await call(since);
    } catch (err) {
      // What's been found is saved. One lost connection shouldn't end a long check.
      if (++stuck >= STUCK) throw err;
      continue;
    }
    for (const f of r.failed ?? []) if (f.retry === false) failed.set(f.company, f);
    const left = r.left ?? 0;
    if (left < best) { best = left; stuck = 0; } else stuck++;
    report(r);
  }
  // Sites that never answered, whether they were refused for good or ran out of tries.
  for (const f of r.failed ?? []) failed.set(f.company, f);
  return { sites: r.boards ?? 0, found: r.found ?? 0, failed: [...failed.values()] };
}
