// Merges duplicate career portals into one per company and re-files careers-site applications.
//
//   npm run merge:portals -- you@example.com [--target live] [--apply]
//
// Without --apply it only prints the plan (dry run). Two kinds of clean-up:
//  1. Generic "company site" portals ("Company careers site (Atlassian iCIMS)", "Company Site"):
//     each application moves to its company's portal (created if missing), then the generic
//     portal is deleted.
//  2. One company under several names ("Atlassian", "Atlassian Careers", "Atlassian (iCIMS)"):
//     applications, activities and openings move to one portal (the watchlist one with a job
//     feed, else the one with a saved password, else the busiest, else the oldest), saved logins
//     and visit counts are carried over where the kept portal has none, and the others go.
import { applicationPortalName, isCompanySite, matchPortal, portalKey, portalUrlKey, urlHost } from "../src/lib/import-map";
import { arg, openForStudent } from "./targets";

type Portal = {
  id: string; name: string; url: string | null; category: string; ats: string | null; is_product: boolean; has_pw: boolean; apps: number; created_at: Date;
};

async function main() {
  const email = process.argv.slice(2).find((a) => a.includes("@"));
  if (!email) throw new Error("Usage: npm run merge:portals -- you@example.com [--target live] [--apply]");
  const where = arg("target") ?? "local";
  const apply = process.argv.includes("--apply");
  const { c, uid } = await openForStudent(where, email);
  try {
    const load = async () => (await c.query<Portal>(
      `select p.id, p.name, p.url, p.category, p.ats, p.is_product, p.password_ciphertext is not null as has_pw, p.created_at,
              (select count(*)::int from applications a where a.portal_id = p.id) as apps
         from portals p order by p.created_at`,
    )).rows;
    let portals = await load();
    const plan: string[] = [];

    // 1. Generic company-site portals → each application's company portal.
    for (const g of portals.filter((p) => !p.ats && isCompanySite(p.name))) {
      const apps = (await c.query<{ id: string; company: string; job_url: string | null }>(
        "select id, company, job_url from applications where portal_id = $1", [g.id],
      )).rows;
      for (const a of apps) {
        const name = applicationPortalName("company site", a.company, a.job_url).slice(0, 120);
        let target = matchPortal(portals.filter((p) => p.id !== g.id), name);
        if (!target) {
          const ins = await c.query<{ id: string }>(
            "insert into portals (user_id, name, url, category) values ($1, $2, $3, 'Company Careers') returning id",
            [uid, name, a.job_url ? urlHost(a.job_url) : null],
          );
          target = { id: ins.rows[0].id, name, url: a.job_url ? urlHost(a.job_url) : null, category: "Company Careers", ats: null, is_product: false, has_pw: false, apps: 0, created_at: new Date() };
          portals.push(target);
          plan.push(`  new portal "${name}"`);
        }
        await c.query("update applications set portal_id = $2 where id = $1", [a.id, target.id]);
        await c.query("update activities set portal_id = $2 where application_id = $1", [a.id, target.id]);
        plan.push(`  ${a.company}: "${g.name}" → "${target.name}"`);
      }
      await c.query("delete from portals where id = $1", [g.id]);
      plan.push(`  removed generic portal "${g.name}"`);
    }

    // 2. Same company under several names → one portal.
    portals = await load();
    // Same company = same loose name, or the same company job board link (HPE / Hewlett Packard
    // Enterprise on hpe.wd5.myworkdayjobs.com). Union-find so both rules join one group.
    const parent = new Map(portals.map((p) => [p.id, p.id]));
    const root = (id: string): string => (parent.get(id) === id ? id : root(parent.get(id)!));
    const join = (a: string, b: string) => parent.set(root(a), root(b));
    const firstBy = new Map<string, string>();
    for (const p of portals) {
      for (const k of [`n:${portalKey(p.name)}`, portalUrlKey(p.url) ? `u:${portalUrlKey(p.url)}` : null]) {
        if (!k) continue;
        if (firstBy.has(k)) join(p.id, firstBy.get(k)!); else firstBy.set(k, p.id);
      }
    }
    const groups = new Map<string, Portal[]>();
    for (const p of portals) groups.set(root(p.id), [...(groups.get(root(p.id)) ?? []), p]);
    for (const group of groups.values()) {
      if (group.length < 2) continue;
      // A job board group ("LinkedIn" + "LinkedIn Jobs") keeps the board itself and its settings.
      const board = group.some((p) => portalKey(p.name).startsWith("board:"));
      const keep = [...group].sort((a, b) =>
        (board ? Number(b.category === "Job Board") - Number(a.category === "Job Board") : 0) ||
        Number(!!b.ats) - Number(!!a.ats) || Number(b.is_product) - Number(a.is_product) || Number(b.has_pw) - Number(a.has_pw) || b.apps - a.apps
        || a.created_at.getTime() - b.created_at.getTime())[0];
      for (const p of group.filter((x) => x.id !== keep.id)) {
        for (const t of ["applications", "activities", "openings"]) {
          await c.query(`update ${t} set portal_id = $2 where portal_id = $1`, [p.id, keep.id]);
        }
        await c.query(
          `update portals k set
             url = coalesce(k.url, d.url),
             login_email = coalesce(k.login_email, d.login_email),
             login_username = coalesce(k.login_username, d.login_username),
             sign_in_method = coalesce(k.sign_in_method, d.sign_in_method),
             password_ciphertext = coalesce(k.password_ciphertext, d.password_ciphertext),
             credentials_updated_at = case when k.password_ciphertext is null then d.credentials_updated_at else k.credentials_updated_at end,
             notes = case when d.notes is null or k.notes like '%' || d.notes || '%' then k.notes
                          else concat_ws(' · ', k.notes, d.notes) end,
             first_explored = least(k.first_explored, d.first_explored),
             last_visited = greatest(k.last_visited, d.last_visited),
             visits = k.visits + d.visits,
             jobs_discovered = k.jobs_discovered + d.jobs_discovered,
             is_favorite = k.is_favorite or d.is_favorite,
             ats = coalesce(k.ats, d.ats),
             ats_slug = coalesce(k.ats_slug, d.ats_slug),
             is_product = case when $3 then k.is_product else k.is_product or d.is_product end,
             priority = coalesce(k.priority, d.priority),
             company_group = coalesce(k.company_group, d.company_group),
             category = case when $3 then k.category when d.is_product and not k.is_product then d.category else k.category end
           from portals d where k.id = $1 and d.id = $2`,
          [keep.id, p.id, board],
        );
        await c.query("delete from portals where id = $1", [p.id]);
        plan.push(`  merged "${p.name}" (${p.apps} apps) into "${keep.name}"`);
      }
    }

    console.log(plan.length ? plan.join("\n") : "  nothing to merge");
    if (apply) {
      await c.query("commit");
      console.log(`${where}: applied.`);
    } else {
      await c.query("rollback");
      console.log(`${where}: dry run, nothing changed. Re-run with --apply.`);
    }
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    await c.end();
  }
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
