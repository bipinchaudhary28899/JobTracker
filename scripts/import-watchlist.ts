// Loads the product-company watchlist (~/jobs/product_companies.json, built by
// ~/jobs/product_companies_seed.py) into a student's career portals: careers page, job-board
// feed, product flag, group and priority. Re-running updates them; visits and logins are kept.
//
//   npm run import:watchlist -- you@example.com [--target live] [--file path.json]
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { arg, openForStudent } from "./targets";
import { findSamePortal } from "../src/lib/import-map";

type Company = { name: string; group: number; priority: number; careers_url: string; ats: string | null; ats_slug: string | null };
const GROUPS: Record<number, string> = {
  1: "Global tech", 2: "SaaS & enterprise", 3: "Dev tools & cloud", 4: "AI & modern SaaS", 5: "Indian product", 6: "Extended watchlist",
};

async function main() {
  const email = process.argv.slice(2).find((a) => a.includes("@"));
  if (!email) throw new Error("Usage: npm run import:watchlist -- you@example.com [--target live]");
  const where = arg("target") ?? "local";
  const list = JSON.parse(readFileSync(arg("file") ?? join(homedir(), "jobs", "product_companies.json"), "utf8")) as Company[];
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
