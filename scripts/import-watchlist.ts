// Watches every company in src/lib/watch-companies.ts for one student: careers page, how its site
// is read, product flag, group and priority. Re-running updates them; visits and logins are kept.
// The Job Finder page does the same for chosen companies; this is for the whole list at once, or for
// a private list in a file.
//
//   npm run import:watchlist -- you@example.com [--target live] [--file path.json]
import { readFileSync } from "node:fs";
import { arg, openForStudent } from "./targets";
import { findSamePortal } from "../src/lib/import-map";
import { WATCH_COMPANIES, WATCH_GROUPS } from "../src/lib/watch-companies";

type Company = { name: string; group: number; priority: number; careers_url: string; ats: string | null; ats_slug: string | null };
const GROUPS: Record<number, string> = Object.fromEntries(WATCH_GROUPS.map((g, i) => [i + 1, g]));
const BUILT_IN: Company[] = WATCH_COMPANIES.map((c) => ({ name: c.name, group: WATCH_GROUPS.indexOf(c.group) + 1, priority: c.priority, careers_url: c.url, ats: c.ats ?? null, ats_slug: c.slug ?? null }));

async function main() {
  const email = process.argv.slice(2).find((a) => a.includes("@"));
  if (!email) throw new Error("Usage: npm run import:watchlist -- you@example.com [--target live]");
  const where = arg("target") ?? "local";
  const file = arg("file");
  const list = file ? (JSON.parse(readFileSync(file, "utf8")) as Company[]) : BUILT_IN;
  const { c } = await openForStudent(where, email);
  try {
    // A company already tracked under another name or with the same job board link is updated in
    // place (so "Netflix Jobs" from the track suggestions and the watchlist's "Netflix" stay one portal).
    const existing = (await c.query<{ id: string; name: string; url: string | null; ats: string | null }>("select id, name, url, ats from portals")).rows;
    let merged = 0;
    for (const co of list) {
      const hit = findSamePortal(existing, co.name, co.careers_url);
      if (!hit || hit.name === co.name) continue;
      const group = GROUPS[co.group] ?? null;
      await c.query(
        `update portals set url = coalesce(url, $2), ats = $3, ats_slug = $4, is_product = true, priority = $5::smallint, company_group = $6,
           category = 'Company Careers', notes = coalesce(notes, $7) where id = $1`,
        [hit.id, co.careers_url, co.ats, co.ats_slug, co.priority, group,
         `Product company · ${group ?? ""} · priority ${co.priority}${co.ats ? ` · watched via ${co.ats}` : " · no job feed, check the careers page"}`],
      );
      merged++;
    }
    const pending = list.filter((co) => { const hit = findSamePortal(existing, co.name, co.careers_url); return !hit || hit.name === co.name; });
    if (merged) console.log(`  ${merged} companies matched an existing portal under another name and were updated in place.`);
    const values: unknown[] = [];
    const rows = pending.map((co, i) => {
      const b = i * 7;
      const group = GROUPS[co.group] ?? null;
      values.push(
        co.name, co.careers_url, co.ats, co.ats_slug, co.priority, group,
        `Product company · ${group ?? ""} · priority ${co.priority}${co.ats ? ` · watched via ${co.ats}` : " · no job feed, check the careers page"}`,
      );
      const p = (n: number) => "$" + String(b + n);
      return `(${p(1)}, ${p(2)}, 'Company Careers', ${p(3)}, ${p(4)}, true, ${p(5)}::smallint, ${p(6)}, ${p(7)})`;
    });
    const r = !rows.length ? { rows: [] as { inserted: boolean }[], rowCount: 0 } : await c.query(
      `insert into portals (name, url, category, ats, ats_slug, is_product, priority, company_group, notes)
       values ${rows.join(", ")}
       on conflict (user_id, name) do update set
         url = coalesce(portals.url, excluded.url), ats = excluded.ats, ats_slug = excluded.ats_slug,
         is_product = true, priority = excluded.priority, company_group = excluded.company_group,
         notes = coalesce(portals.notes, excluded.notes)
       returning (xmax = 0) as inserted`,
      values,
    );
    await c.query("commit");
    const added = r.rows.filter((x) => x.inserted).length;
    console.log(`${where}: ${list.length} companies (${added} new portals, ${merged} merged into existing, ${(r.rowCount ?? 0) - added} updated); ${list.filter((x) => x.ats).length} with a job feed.`);
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    await c.end();
  }
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
