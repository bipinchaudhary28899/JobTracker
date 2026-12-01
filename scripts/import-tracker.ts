// Imports the "Job Applications Tracker" (Numbers export) into one student's account.
//
//   npm run import:tracker -- --email you@example.com --dir "/path/to/csv export folder"
//
// The folder is what Numbers writes for File > Export To > CSV: one CSV per table
// ("Applications-Applications.csv", "Logins-Logins.csv"). The student must already
// have an account. Re-running is safe: applications already imported are skipped.
// Passwords from the Logins sheet are encrypted with CREDENTIALS_KEY and never printed.
// CSV parsing and the status / platform mapping live in src/lib (shared with the web import).
import { config } from "dotenv";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";
import { encryptWith } from "../src/lib/crypto-core";
import { parseCsv } from "../src/lib/csv";
import {
  locationWithoutMode, loginPortalName, mapStatus, portalNameFor, range, roleCategory, urlHost, workModeFrom,
} from "../src/lib/import-map";

config({ path: ".env.local" });

function arg(name: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

async function main() {
  const email = arg("email")?.toLowerCase();
  const dir = arg("dir");
  if (!email || !dir) throw new Error("Usage: --email you@example.com --dir <csv export folder>");
  const appsFile = join(dir, "Applications-Applications.csv");
  const loginsFile = join(dir, "Logins-Logins.csv");
  if (!existsSync(appsFile)) throw new Error(`Not found: ${appsFile}`);

  const c = new Client({ connectionString: process.env.DATABASE_ADMIN_URL });
  await c.connect();
  const user = (await c.query<{ id: string; timezone: string }>("select id, timezone from users where email = $1", [email])).rows[0];
  if (!user) throw new Error(`No CareerQuest account for ${email}. Sign up first, then re-run.`);
  const uid = user.id;

  await c.query("begin");
  // Write history with the real dates: skip the status-log trigger (it stamps now()).
  await c.query("set local session_replication_role = replica");

  const portalId = async (name: string, url: string | null) => {
    const found = await c.query<{ id: string }>("select id from portals where user_id = $1 and name = $2", [uid, name]);
    if (found.rows[0]) return found.rows[0].id;
    const ins = await c.query<{ id: string }>(
      "insert into portals (user_id, name, url, category) values ($1, $2, $3, 'Company Careers') returning id",
      [uid, name, url],
    );
    return ins.rows[0].id;
  };

  const apps = parseCsv(readFileSync(appsFile, "utf8"));
  let imported = 0;
  let skipped = 0;
  let updated = 0;
  for (const r of apps) {
    const company = r["Company"];
    const title = r["Job Title"];
    if (!company || !title) continue;
    const link = r["Job Link"] || null;
    const date = r["Applied Date"] || null;
    const dup = await c.query<{ id: string; status: string; changed: string }>(
      `select id, status, to_char((status_updated_at at time zone $6)::date, 'YYYY-MM-DD') as changed
         from applications where user_id = $1 and company = $3 and title = $4
         and date_applied is not distinct from $5::date and job_url is not distinct from $2::text`,
      [uid, link, company, title, date, user.timezone],
    );
    if (dup.rows.length) {
      // Already imported: carry over a newer status from the sheet (e.g. Viewed → Shortlisted),
      // unless the status was changed in JobTracker more recently than the sheet's Status Date.
      const row = dup.rows[0];
      const sheetStatus = mapStatus(r["Status"]);
      const sheetDate = r["Status Date"] || date;
      if (sheetStatus && sheetStatus !== row.status && (!row.changed || !sheetDate || sheetDate >= row.changed)) {
        await c.query(
          `update applications set status = $2, status_updated_at = (($3::date + time '18:00') at time zone $4) where id = $1`,
          [row.id, sheetStatus, sheetDate, user.timezone],
        );
        await c.query(
          `insert into status_events (user_id, application_id, from_status, to_status, changed_at)
           values ($1, $2, $3, $4, (($5::date + time '18:00') at time zone $6))`,
          [uid, row.id, row.status, sheetStatus, sheetDate, user.timezone],
        );
        updated++;
      } else skipped++;
      continue;
    }

    const platform = r["Platform"];
    const portalName = portalNameFor(platform);
    const pid = await portalId(portalName, link ? urlHost(link) : null);
    const status = mapStatus(r["Status"]) ?? "applied";
    const [smin, smax] = range(r["CTC Range"], /lpa/i);
    const maxCol = Number(r["Max CTC (LPA)"]) || null;
    const [emin, emax] = range(r["Experience"], /yrs?|years?/i);
    const mode = workModeFrom(r["Location"]);
    const location = locationWithoutMode(r["Location"]) || null;
    const ctcNote = smin === null && r["CTC Range"] ? `CTC: ${r["CTC Range"]}` : null;
    const notes = [r["Notes"], ctcNote, r["Applied By"] ? `Applied by: ${r["Applied By"]}` : null].filter(Boolean).join("\n") || null;
    const statusAt = r["Status Date"] || date;

    const ins = await c.query<{ id: string }>(
      `insert into applications (user_id, portal_id, company, title, role_category, job_url, location, work_mode,
         employment_type, experience_min, experience_max, salary_min_lpa, salary_max_lpa, date_applied, status,
         status_updated_at, notes, created_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,'Full-time',$9,$10,$11,$12,$13,$14,
               (($15::date + time '18:00') at time zone $16), $17, (($13::date + time '12:00') at time zone $16))
       returning id`,
      [uid, pid, company, title, roleCategory(title), link, location, mode, emin, emax, smin,
        smax ?? maxCol, date, status, statusAt, user.timezone, notes],
    );
    const id = ins.rows[0].id;
    await c.query(
      `insert into status_events (user_id, application_id, from_status, to_status, changed_at)
       values ($1, $2, null, 'applied', (($3::date + time '12:00') at time zone $4))`,
      [uid, id, date, user.timezone],
    );
    if (status !== "applied")
      await c.query(
        `insert into status_events (user_id, application_id, from_status, to_status, changed_at)
         values ($1, $2, 'applied', $3, (($4::date + time '18:00') at time zone $5))`,
        [uid, id, status, statusAt, user.timezone],
      );
    await c.query(
      `insert into activities (user_id, type, title, quantity, occurred_at, application_id, portal_id, is_auto)
       values ($1, 'applied', $2, 1, (($3::date + time '12:00') at time zone $4), $5, $6, true)`,
      [uid, `Applied to ${company} — ${title}`, date, user.timezone, id, pid],
    );
    imported++;
  }

  // Portal visits from what was applied.
  await c.query(
    `update portals p set first_explored = least(coalesce(p.first_explored, s.first), s.first),
            last_visited = greatest(coalesce(p.last_visited, s.last), s.last)
     from (select portal_id, min(date_applied) first, max(date_applied) last from applications
           where user_id = $1 and portal_id is not null group by portal_id) s
     where p.id = s.portal_id`,
    [uid],
  );

  let logins = 0;
  if (existsSync(loginsFile)) {
    for (const r of parseCsv(readFileSync(loginsFile, "utf8"))) {
      const label = r["Portal"];
      if (!label) continue;
      const loginUrl = r["Login URL"] || null;
      const pid = await portalId(loginPortalName(label), loginUrl ? urlHost(loginUrl) : null);
      const pw = r["Password (you fill in)"];
      const hasPw = pw && !/^(n\/?a|-)$/i.test(pw);
      const ciphertext = hasPw ? encryptWith(process.env.CREDENTIALS_KEY, pw, `${uid}:${pid}`) : null;
      await c.query(
        `update portals set login_email = coalesce(nullif($2, ''), login_email),
            sign_in_method = coalesce(nullif($3, ''), sign_in_method),
            password_ciphertext = coalesce($4, password_ciphertext),
            credentials_updated_at = now(),
            notes = case when $5 = '' or position($5 in coalesce(notes, '')) > 0 then notes else trim(both E'\n' from coalesce(notes, '') || E'\n' || $5) end
         where id = $1 and user_id = $6`,
        [pid, r["Login email / username"] ?? "", r["Sign-in method"] ?? "", ciphertext,
          [r["Notes"], loginUrl ? `Login: ${loginUrl}` : null].filter(Boolean).join(" · "), uid],
      );
      logins++;
    }
  }

  await c.query("commit");
  await c.end();
  console.log(`Imported ${imported} applications, updated ${updated} statuses (${skipped} unchanged) and ${logins} portal logins for ${email}.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
