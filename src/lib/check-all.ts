// One press of "Check for new openings" can take several calls to the server (see refreshOpenings):
// this keeps calling until every site has been read. The app's copy in mobile/src is the same file.

export type CheckResult = {
  boards?: number; found?: number; failed?: { company: string; url: string | null; retry?: boolean; why?: string }[];
  startedAt?: string; left?: number; sitesLeft?: number; rest?: boolean;
};
export type Progress = { sites: number; done: number; found: number };

/** What the server says while it reads, as it happens. Asked for with `Accept: application/x-ndjson`: one line of JSON each. */
export type Step =
  /** Every watched company, and the ids of those this call reads (the others were read by an earlier call). */
  | { step: "start"; sites: { id: string; company: string }[]; left: string[] }
  | { step: "reading"; id: string }
  | { step: "read"; id: string; found: number }
  /** `retry`: it was busy or slow, so it's asked again later in this check. */
  | { step: "missed"; id: string; found: number; retry: boolean; why: string }
  /** The job descriptions, read after the sites. */
  | { step: "jobs"; done: number; total: number };
export const LIVE = "application/x-ndjson";

export type SiteState = { id: string; company: string; state: "waiting" | "reading" | "read" | "later" | "missed"; found: number; why?: string; /** The order they answered in. */ nth: number; /** Has its answer for this check, even while it's asked once more. */ settled?: boolean };
export type Live = { sites: SiteState[]; jobs: { done: number; total: number } | null };

/** The checklist on screen after one more step. */
export function applyStep(live: Live | null, s: Step): Live {
  if (s.step === "start") {
    const left = new Set(s.left), before = new Map((live?.sites ?? []).map((x) => [x.id, x]));
    return {
      jobs: null,
      sites: s.sites.map(({ id, company }) => {
        const was = before.get(id);
        if (!left.has(id)) return was?.state === "read" ? was : { id, company, state: "read", found: was?.found ?? 0, nth: was?.nth ?? 0, settled: true };
        // One that was being read when the connection dropped starts over.
        return was && was.state !== "reading" ? was : { id, company, state: "waiting", found: was?.found ?? 0, nth: 0 };
      }),
    };
  }
  if (!live) return { sites: [], jobs: null };
  if (s.step === "jobs") return { ...live, jobs: { done: s.done, total: s.total } };
  const nth = 1 + Math.max(0, ...live.sites.map((x) => x.nth));
  return {
    ...live,
    sites: live.sites.map((x) => x.id !== s.id ? x
      : s.step === "reading" ? { ...x, state: "reading" }
      : s.step === "read" ? { ...x, state: "read", found: x.found + s.found, why: undefined, nth, settled: true }
      : { ...x, state: s.retry ? "later" : "missed", found: x.found + s.found, why: s.why, nth, settled: !s.retry }),
  };
}

/** What the checklist shows: the sites being read, those that answered (latest first), and how many are still to come. */
export function summary({ sites, jobs }: Live) {
  const reading = sites.filter((x) => x.state === "reading");
  const finished = sites.filter((x) => x.nth > 0 && x.state !== "reading" && x.state !== "waiting").sort((a, b) => b.nth - a.nth);
  const done = sites.filter((x) => x.settled).length;
  return { reading, finished, done, total: sites.length, found: sites.reduce((n, x) => n + x.found, 0), later: sites.filter((x) => x.state === "later").length, jobs };
}

/** What's going on while no site is being read. `jobs` is cleared when a call ends (see the callers), so it means they're being read now. */
export function meanwhile({ sites, jobs }: Live) {
  if (jobs) return `Reading the job descriptions found so far: ${jobs.done} of ${jobs.total}.`;
  if (sites.some((x) => x.state === "later")) return "Some sites asked us to slow down. Trying them again in under a minute.";
  return "Getting the next companies ready…";
}

/** Once every site is read, only descriptions are left; between calls the sites that asked for a break get one. */
export const describing = (jobs: Live["jobs"]) =>
  `${jobs ? `${jobs.done} of ${jobs.total} descriptions read` : "Some sites asked us to slow down, so the rest follow in under a minute"}. You can use the openings below already.`;

/** One line of the server's answer. Only ASCII, so a line cut anywhere still reads right. */
export const toLine = (v: unknown) => `${JSON.stringify(v).replace(/[\u0080-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`)}\n`;

/** The server gave up on the check and said why, as opposed to a lost connection. */
export class CheckError extends Error {}

type Reader = { read(): Promise<{ done: boolean; value?: Uint8Array }>; cancel(): Promise<unknown> };
/** The server sends an empty line every few seconds, so a long silence means the connection is gone. */
const SILENT_MS = 60_000;

/** Reads the server's answer line by line. Returns the result that ends it; throws a TypeError if the connection ends first. */
export async function readSteps(reader: Reader, onStep: (s: Step) => void, silentMs = SILENT_MS): Promise<CheckResult> {
  const decoder = new TextDecoder();
  let rest = "";
  for (;;) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const silent = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new TypeError("The connection went quiet.")), silentMs); });
    const { done, value } = await Promise.race([reader.read(), silent])
      .catch((err) => { reader.cancel().catch(() => {}); throw err; })
      .finally(() => clearTimeout(timer));
    if (value) rest += decoder.decode(value);
    const lines = rest.split("\n");
    rest = lines.pop() ?? "";
    for (const line of lines) {
      if (!line) continue;
      const v = JSON.parse(line) as Step | { result: CheckResult } | { error: string };
      if ("result" in v) return v.result;
      if ("error" in v) throw new CheckError(v.error);
      onStep(v);
    }
    if (done) throw new TypeError("The connection ended early.");
  }
}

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
