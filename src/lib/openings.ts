import "server-only";
import { and, desc, eq, getTableColumns, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { withUser, type Tx } from "@/db";
import { applications, openings, portals } from "@/db/schema";
import type { Step } from "@/lib/check-all";
import type { DismissReason } from "@/lib/job-advice";
import { DETAILS, failureReason, FETCHERS, matchesSearch, PartlyRead, type Ats, type Detail, type Posting } from "@/lib/job-boards";
import { htmlToText, isCopy, readJob, type Listing } from "@/lib/job-match";
import { saveApplicationFor } from "@/lib/mutations";
import { answerFor, readInTurn, type Answer } from "@/lib/read-in-turn";
import { addNewReaders, companyNameOf } from "@/lib/watchlist";

// Checks the student's watched companies' own job boards (portals with an `ats` feed) for new
// roles in India that match their search, and keeps them in `openings` (migration 014).
// The sites are read by job-boards.ts.

export const OPENING_STATUSES = ["new", "saved", "applied", "dismissed"] as const;

const DETAILS_PER_CHECK = 60;
/** One call stops well before the server's 5 minutes, so the page can show how far it is: sites get the first part, descriptions what's left. */
const SITES_MS = 80_000, CHECK_MS = 160_000;
/** Sites that share a rate limit, so their job pages are asked for one at a time. */
const IN_TURN = ["workday", "pcsx"];
/** New jobs that were taken down, or whose company the student stopped watching, stay stored but aren't shown. */
const SHOWN = sql`(${openings.status} <> 'new' or (${openings.closedAt} is null and (${openings.portalId} is null
  or exists (select 1 from portals w where w.id = ${openings.portalId} and w.ats is not null))))`;
/** Said of sites the check ran out of time for, or that wait behind a busy one they share a limit with. */
const NOT_REACHED = "The check ended before its turn came.";
/** A check left unfinished can be carried on for this long. */
const CARRY_ON_MS = 60 * 60_000;

/** Runs `fn` over `items` with at most `n` in flight. */
async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) {
      const k = i++;
      out[k] = await fn(items[k]);
    }
  }));
  return out;
}

/**
 * Reads every watched company's site and stores roles not seen before. Only roles posted in the last
 * `days` days are kept (sites without a date count as new the first time they're seen).
 *
 * One call can't outlast the server's 5 minutes, and some sites ask us to slow down, so a check can
 * take several calls: while `left` isn't zero, call again with `since` set to the `startedAt` of
 * the first. Sites already read since then aren't read again. `onStep` hears about each site as it's read.
 */
export async function refreshOpenings(userId: string, opts: { days?: number; since?: Date; onStep?: (s: Step) => void } = {}) {
  const tell = opts.onStep ?? (() => {});
  const days = opts.days ?? 14;
  const started = Date.now();
  const since = opts.since && opts.since.getTime() <= started && opts.since.getTime() > started - CARRY_ON_MS ? opts.since : null;
  const cutoff = started - days * 86400_000;
  const watched = (await withUser(userId, async (tx) => {
    if (!since) await addNewReaders(tx);
    return tx.select({ id: portals.id, name: portals.name, url: portals.url, ats: portals.ats, slug: portals.atsSlug, lastCheckedAt: portals.lastCheckedAt })
      .from(portals).where(and(isNotNull(portals.ats), isNotNull(portals.atsSlug)))
      // Longest ago first, so sites that weren't reached last time come first now.
      // Carrying on a check, sites that refused go last, so they don't hold up the ones behind them.
      .orderBy(...(since ? [sql`(${portals.checkError} is not null and ${portals.checkError} <> ${NOT_REACHED})`] : []), sql`${portals.lastCheckedAt} asc nulls first`, portals.priority);
  })).map((b) => ({ ...b, name: companyNameOf(b).slice(0, 200) }));
  const boards = since ? watched.filter((b) => !b.lastCheckedAt || b.lastCheckedAt < since) : watched;
  tell({ step: "start", sites: watched.map((b) => ({ id: b.id, company: b.name })), left: boards.map((b) => b.id) });
  const errors: string[] = [];
  /** `retry`: the site was busy or slow, or wasn't reached, so asking again may work. */
  const failed: { company: string; url: string | null; retry: boolean; why: string }[] = [];
  const described = new Map<string, { title: string; html: string }>();
  const waiting = new Set(boards);
  let matching = 0, inserted = 0;
  /** Reads one site and saves its jobs right away, so a check that's cut short keeps what it found. */
  const check = async (b: (typeof boards)[number]): Promise<Answer> => {
    if (Date.now() - started > SITES_MS) return "failed";
    waiting.delete(b);
    tell({ step: "reading", id: b.id });
    let posts: Posting[], refused: unknown = null, added = 0;
    try {
      try {
        posts = await FETCHERS[b.ats as Ats](b.slug!);
      } catch (err) {
        if (!(err instanceof PartlyRead)) throw err;
        posts = err.posts;
        refused = err;
      }
      const fit = posts.filter((p) => p.url && matchesSearch(p));
      for (const p of fit) if (p.description) described.set(p.url.slice(0, 2000), { title: p.title, html: p.description });
      const rows = fit.filter((p) => !p.posted || p.posted.getTime() >= cutoff);
      matching += rows.length;
      // Added once it's known: `inserted += await …` loses what other sites added meanwhile.
      added = await withUser(userId, async (tx) => {
        let n = 0;
        for (let i = 0; i < rows.length; i += 200) {
          const r = await tx.insert(openings).values(rows.slice(i, i + 200).map((p) => ({
            userId, portalId: b.id, company: b.name, title: p.title.slice(0, 300),
            location: p.location?.slice(0, 300) || null, url: p.url.slice(0, 2000), postedAt: p.posted,
          }))).onConflictDoNothing().returning({ id: openings.id });
          n += r.length;
        }
        // Jobs found while the portal went by another name ("Google Careers").
        await tx.update(openings).set({ company: b.name }).where(and(eq(openings.portalId, b.id), ne(openings.company, b.name)));
        if (refused) return n;
        if (posts.length) await markClosed(tx, b.id, posts.map((p) => p.url.slice(0, 2000)));
        await tx.update(portals).set({ lastCheckedAt: new Date(), checkError: null }).where(eq(portals.id, b.id));
        return n;
      });
      inserted += added;
      if (refused) throw refused;
      tell({ step: "read", id: b.id, found: added });
      return "read";
    } catch (err) {
      const answer = answerFor(err);
      errors.push(`${b.name}: ${err instanceof Error ? err.message : "failed"}`);
      // A site that changed its format won't change back in a minute.
      const why = failureReason(err);
      await withUser(userId, (tx) => tx.update(portals).set({ checkError: why }).where(eq(portals.id, b.id))).catch(() => {});
      const retry = answer === "failed" && !/changed its format/.test(String(err));
      failed.push({ company: b.name, url: b.url, why, retry });
      tell({ step: "missed", id: b.id, found: added, retry, why });
      return answer;
    }
  };
  const isWorkday = (b: { ats: string | null }) => b.ats === "workday";
  await Promise.all([
    pool(boards.filter((b) => !isWorkday(b)), 8, check),
    // Workday's sites share a rate limit: one at a time, and stop once it's reached.
    readInTurn(boards.filter(isWorkday), (b) => b.id, check, { pauseMs: 300, maxMs: SITES_MS }),
  ]);
  const notReached = new Set([...waiting].map((b) => b.name));
  for (const b of waiting) {
    errors.push(`${b.name}: not reached`);
    failed.push({ company: b.name, url: b.url, retry: true, why: NOT_REACHED });
  }
  if (waiting.size) await withUser(userId, (tx) => tx.update(portals).set({ checkError: NOT_REACHED }).where(inArray(portals.id, [...waiting].map((b) => b.id))));
  // The jobs are saved by now, so trouble reading descriptions never loses them.
  const details = await readDetails(userId, described, started + CHECK_MS, (done, total) => tell({ step: "jobs", done, total })).catch((err) => {
    console.error("reading job descriptions failed", err);
    return { read: 0, waiting: 0 };
  });
  const startedAt = since ?? new Date(started);
  const [{ found }] = await withUser(userId, (tx) =>
    tx.select({ found: sql<number>`count(*)::int` }).from(openings).where(sql`${openings.firstSeenAt} >= ${startedAt.toISOString()}::timestamptz`));
  const unread = failed.filter((f) => f.retry).length;
  const refused = failed.some((f) => f.retry && !notReached.has(f.company));
  return {
    boards: watched.length, matching, new: inserted, read: details.read, errors, failed,
    startedAt: startedAt.toISOString(),
    /** New openings since the check started, over all its calls. */
    found,
    /** Sites and job descriptions still to read. Zero: the check is complete. */
    left: unread + details.waiting, sitesLeft: unread,
    /** Some sites were busy: give them a minute before calling again. */
    rest: refused,
  };
}

/**
 * Marks jobs their site no longer lists, and unmarks ones that are back. Long lists are only read
 * about two weeks back, so an older job missing from one proves nothing.
 */
async function markClosed(tx: Tx, portalId: string, listed: string[]) {
  const urls = sql`(select jsonb_array_elements_text(${JSON.stringify(listed)}::jsonb))`;
  await tx.execute(sql`update openings set closed_at = now() where portal_id = ${portalId} and closed_at is null
    and coalesce(posted_at, now()) > now() - interval '14 days' and url not in ${urls}`);
  await tx.execute(sql`update openings set closed_at = null where portal_id = ${portalId} and closed_at is not null and url in ${urls}`);
}

/**
 * Saves the description, and what it asks for, on openings that don't have one yet: from the boards'
 * lists where they include it, else one request per job, newest first. Returns how many were read and how many are still waiting.
 */
async function readDetails(userId: string, described: Map<string, { title: string; html: string }>, until: number, onRead: (done: number, total: number) => void) {
  const waiting = await withUser(userId, (tx) =>
    tx.select({ id: openings.id, title: openings.title, url: openings.url, ats: portals.ats, slug: portals.atsSlug })
      .from(openings).leftJoin(portals, eq(portals.id, openings.portalId))
      .where(and(
        inArray(openings.status, ["new", "saved"]), SHOWN, sql`${openings.description} is null`,
        sql`(${openings.detailsCheckedAt} is null or ${openings.detailsCheckedAt} < now() - interval '1 day')`,
      )).orderBy(desc(sql`coalesce(${openings.postedAt}, ${openings.firstSeenAt})`)),
  );
  const found: { id: string; title: string; text: string | null; posted: Date | null }[] = [];
  const keep = (w: (typeof waiting)[number], d: string | Detail) => {
    const { html, title, posted } = typeof d === "string" ? { html: d } as Detail : d;
    found.push({ id: w.id, title: title?.trim().slice(0, 300) || w.title, text: htmlToText(html) || null, posted: posted ?? null });
  };
  const ask: typeof waiting = [];
  for (const w of waiting) {
    const d = described.get(w.url);
    if (d) keep(w, d.html);
    else if (w.slug && DETAILS[w.ats as Ats] && ask.length < DETAILS_PER_CHECK) ask.push(w);
  }
  let asked = 0;
  if (ask.length) onRead(0, ask.length);
  const one = async (w: (typeof waiting)[number]): Promise<Answer> => {
    if (Date.now() > until) return "failed";
    try {
      keep(w, await DETAILS[w.ats as Ats]!(w.slug!, w.url));
      return "read";
    } catch (err) {
      const answer = answerFor(err);
      if (answer === "gone") found.push({ id: w.id, title: w.title, text: null, posted: null });
      return answer;
    } finally {
      onRead(++asked, ask.length);
    }
  };
  await Promise.all([
    pool(ask.filter((w) => !IN_TURN.includes(w.ats!)), 4, one),
    ...IN_TURN.map((kind) => readInTurn(ask.filter((w) => w.ats === kind), (w) => w.slug!, one, { pauseMs: 700, maxMs: Math.min(120_000, until - Date.now()) })),
  ]);
  // Those we would have asked for, less the ones that answered.
  const left = waiting.filter((w) => described.has(w.url) || (w.slug && DETAILS[w.ats as Ats])).length - found.length;
  if (!found.length) return { read: 0, waiting: left };
  await withUser(userId, async (tx) => {
    for (let i = 0; i < found.length; i += 50) {
      const values = found.slice(i, i + 50).map((f) => sql`(${f.id}::uuid, ${f.text}::text, ${f.text ? JSON.stringify(readJob(f.title, f.text)) : null}::jsonb, ${f.title}::text, ${f.posted}::timestamptz)`);
      await tx.execute(sql`update openings o set description = v.d, facts = v.f, title = v.t, posted_at = coalesce(o.posted_at, v.p), details_checked_at = now()
        from (values ${sql.join(values, sql`, `)}) v(id, d, f, t, p) where o.id = v.id`);
    }
  });
  return { read: found.filter((f) => f.text).length, waiting: left };
}

const { description, ...LISTED } = getTableColumns(openings);
void description;

export async function listOpenings(userId: string, opts: { status?: string; company?: string; limit?: number } = {}) {
  return withUser(userId, (tx) => {
    const where = [
      SHOWN,
      opts.status && opts.status !== "all" ? eq(openings.status, opts.status) : undefined,
      opts.company ? sql`lower(${openings.company}) = lower(${opts.company})` : undefined,
    ].filter(Boolean);
    // The descriptions stay behind: a page of them is over a megabyte.
    return tx.select(LISTED).from(openings).where(and(...where))
      .orderBy(desc(sql`coalesce(${openings.postedAt}, ${openings.firstSeenAt})`)).limit(Math.min(opts.limit ?? 200, 500));
  });
}

export async function openingCounts(userId: string) {
  const r = await withUser(userId, (tx) =>
    tx.execute<{ status: string; n: number }>(sql`select status, count(*)::int as n from openings where ${SHOWN} group by status`),
  );
  return Object.fromEntries(r.rows.map((x) => [x.status, x.n])) as Record<string, number>;
}

/** Marks an opening dismissed (with the reason, if one was given) / new, or saves it (or records it as applied) as an application. */
export async function setOpeningStatus(userId: string, id: string, status: (typeof OPENING_STATUSES)[number], { via, reason }: { via?: string; reason?: DismissReason | null } = {}) {
  const [o] = await withUser(userId, (tx) => tx.select().from(openings).where(eq(openings.id, id)));
  if (!o) throw new Error("No opening with that id.");
  let applicationId = o.applicationId;
  if ((status === "saved" || status === "applied") && !applicationId) {
    // Already tracked (logged by hand or by the agent)? Link that application instead of adding a second one.
    applicationId = await withUser(userId, async (tx) => {
      const [hit] = await tx.select({ id: applications.id }).from(applications).where(
        sql`${applications.jobUrl} = ${o.url} or (lower(${applications.company}) = lower(${o.company}) and lower(${applications.title}) = lower(${o.title}))`,
      ).limit(1);
      return hit?.id ?? null;
    });
  }
  if ((status === "saved" || status === "applied") && !applicationId) {
    applicationId = await saveApplicationFor(userId, null, {
      company: o.company, title: o.title, jobUrl: o.url, location: o.location ?? undefined,
      status: status === "applied" ? "applied" : "saved", portalId: o.portalId ?? undefined,
      notes: `Found on ${o.company}'s careers board${o.postedAt ? ` (posted ${o.postedAt.toISOString().slice(0, 10)})` : ""}.`,
    }, { via });
  }
  const dismissReason = status === "dismissed" ? (reason ?? null) : null;
  await withUser(userId, async (tx) => {
    await tx.update(openings).set({ status, applicationId, dismissReason }).where(eq(openings.id, id));
    // The list shows one entry for a job listed more than once, so dismissing it dismisses every copy.
    if (status === "dismissed") {
      const others = await tx.select({ id: openings.id, company: openings.company, title: openings.title, location: openings.location, url: openings.url, facts: openings.facts })
        .from(openings).where(and(eq(openings.company, o.company), eq(openings.status, "new")));
      const found: Listing[] = [{ ...o, print: o.facts?.print }];
      const copies: string[] = [];
      // Read ones first, as in the list: an unread copy may match one of those and not `o` itself.
      for (const c of others.sort((a, b) => Number(!a.facts) - Number(!b.facts))) {
        const listing = { ...c, print: c.facts?.print };
        if (!isCopy(found, listing)) continue;
        found.push(listing);
        copies.push(c.id);
      }
      if (copies.length) await tx.update(openings).set({ status, dismissReason }).where(inArray(openings.id, copies));
    }
  });
  return { id, status, applicationId };
}

/** Marks the watchlist opening for a job as applied (or saved) once an application for it is logged. */
export async function linkOpeningToApplication(userId: string, jobUrl: string | undefined, applicationId: string, status: "saved" | "applied") {
  if (!jobUrl) return;
  await withUser(userId, (tx) => tx.update(openings).set({ status, applicationId, dismissReason: null })
    .where(and(eq(openings.url, jobUrl), sql`${openings.applicationId} is null`)));
}
