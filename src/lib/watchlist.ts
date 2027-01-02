import "server-only";
import { asc, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import { withUser, type Tx } from "@/db";
import { portals } from "@/db/schema";
import { findSamePortal } from "@/lib/import-map";
import { linkedinJobs, WATCH_COMPANIES, type WatchCompany } from "@/lib/watch-companies";

// Which companies a student watches. A watched company is one of their career portals with
// `is_product` set; `ats` and `ats_slug` say how its site is read, and are empty for a company
// whose site can't be (watch-companies.ts says why).

export type WatchItem = { name: string; group: string; url: string; watched: boolean; checked: boolean; note: string | null };
type Row = { id: string; name: string; url: string | null; ats: string | null; isProduct: boolean };

const rowsOf = (tx: Tx): Promise<Row[]> =>
  tx.select({ id: portals.id, name: portals.name, url: portals.url, ats: portals.ats, isProduct: portals.isProduct }).from(portals).orderBy(asc(portals.createdAt));
const isWatched = (p: Row | undefined) => !!p && (p.isProduct || !!p.ats);

/** The company's own name for a portal: "Google Careers" and "Amazon Jobs" are Google and Amazon. */
export const companyNameOf = (p: { name: string; url: string | null }) => findSamePortal(WATCH_COMPANIES, p.name, p.url)?.name ?? p.name;

/** Every company on offer, plus boards the student watches that aren't on the list. */
export async function getWatchlist(userId: string): Promise<WatchItem[]> {
  const mine = await withUser(userId, rowsOf);
  const used = new Set<string>();
  const listed = WATCH_COMPANIES.map((c) => {
    const p = findSamePortal(mine, c.name, c.url);
    if (p) used.add(p.id);
    const checked = !!(p?.ats || c.ats);
    return { name: c.name, group: c.group, url: !checked && c.linkedin ? linkedinJobs([c.linkedin]) : c.url, watched: isWatched(p), checked, note: p?.ats ? null : c.note ?? null };
  });
  const others = mine.filter((p) => p.ats && !used.has(p.id))
    .map((p) => ({ name: p.name, group: "Your own", url: p.url ?? "", watched: true, checked: true, note: null }));
  return [...listed, ...others];
}

/** Starts or stops watching companies by name. Portals, visits, logins and applications are kept either way. */
export async function changeWatchlist(userId: string, change: { add?: string[]; remove?: string[] }) {
  const wanted = (names: string[] = []) => {
    const keys = new Set(names.map((n) => n.trim().toLowerCase()));
    return WATCH_COMPANIES.filter((c) => keys.has(c.name.toLowerCase()));
  };
  const add = wanted(change.add);
  const known = new Set(WATCH_COMPANIES.map((c) => c.name.toLowerCase()));
  const unknown = (change.add ?? []).filter((n) => !known.has(n.trim().toLowerCase()));
  await withUser(userId, async (tx) => {
    const mine = await rowsOf(tx);
    const fresh: WatchCompany[] = [];
    for (const c of add) {
      const p = findSamePortal(mine, c.name, c.url);
      if (!p) fresh.push(c);
      // A feed the student already has stays: it may have been set by hand.
      else if (!isWatched(p) || (!p.ats && c.ats))
        await tx.update(portals).set({ isProduct: true, priority: c.priority, companyGroup: c.group, url: p.url ?? c.url, ...(p.ats ? {} : { ats: c.ats ?? null, atsSlug: c.slug ?? null }) }).where(eq(portals.id, p.id));
    }
    if (fresh.length)
      await tx.insert(portals).values(fresh.map((c) => ({
        name: c.name, url: c.url, category: "Company Careers", isProduct: true, priority: c.priority, companyGroup: c.group, ats: c.ats ?? null, atsSlug: c.slug ?? null,
      }))).onConflictDoNothing();
    // Removing also works for a board that isn't on the list, by its portal's name.
    const gone = (change.remove ?? []).flatMap((name) => {
      const c = wanted([name])[0];
      const p = findSamePortal(mine, c?.name ?? name, c?.url);
      return p && isWatched(p) ? [p.id] : [];
    });
    if (gone.length)
      await tx.update(portals).set({ isProduct: false, ats: null, atsSlug: null, priority: null, companyGroup: null }).where(inArray(portals.id, gone));
  });
  return { unknown };
}

/** Watched companies that had no reader when they were added and have one now start being checked. */
export async function addNewReaders(tx: Tx) {
  const mine = await rowsOf(tx);
  const waiting = mine.filter((p) => p.isProduct && !p.ats);
  if (!waiting.length) return;
  for (const c of WATCH_COMPANIES) {
    const p = c.ats && findSamePortal(mine, c.name, c.url);
    if (p && p.isProduct && !p.ats) await tx.update(portals).set({ ats: c.ats, atsSlug: c.slug }).where(eq(portals.id, p.id));
  }
}

/**
 * For the Job Finder page: what's watched, when it was last checked, the sites that weren't read in
 * the last check and why, and the ones that never can be.
 */
export async function watchSummary(userId: string) {
  const rows = await withUser(userId, (tx) =>
    tx.select({ name: portals.name, url: portals.url, ats: portals.ats, lastCheckedAt: portals.lastCheckedAt, checkError: portals.checkError }).from(portals)
      .where(or(isNotNull(portals.ats), eq(portals.isProduct, true))).orderBy(asc(sql`lower(${portals.name})`)));
  const checked = rows.filter((r) => r.ats);
  const onLinkedIn: number[] = [];
  const byHand = rows.filter((r) => !r.ats).flatMap((r) => {
    const c = findSamePortal(WATCH_COMPANIES, r.name, r.url);
    // One that got a reader since is picked up by the next check.
    if (c?.ats) return [];
    // Bought by a company that's watched too, so its jobs are read there.
    if (c?.via && checked.some((p) => companyNameOf(p) === c.via)) return [];
    if (c?.linkedin) {
      onLinkedIn.push(c.linkedin);
      return [{ name: c.name, url: linkedinJobs([c.linkedin]), note: `${c.note} The link shows its jobs from the last 7 days on LinkedIn.` }];
    }
    return [{ name: c?.name ?? r.name, url: c?.url ?? r.url ?? "", note: c?.note ?? "Its site has no job list that JobTracker can read yet." }];
  });
  return {
    companies: [...new Set(checked.map(companyNameOf))].sort((a, b) => a.localeCompare(b)),
    lastChecked: checked.reduce<Date | null>((m, r) => (r.lastCheckedAt && (!m || r.lastCheckedAt > m) ? r.lastCheckedAt : m), null),
    missed: checked.flatMap((r) => (r.checkError ? [{ name: companyNameOf(r), url: r.url ?? "", note: r.checkError, lastRead: r.lastCheckedAt }] : [])),
    byHand,
    /** One LinkedIn search for all of those at once. */
    onLinkedIn: onLinkedIn.length > 1 ? linkedinJobs(onLinkedIn) : null,
  };
}
