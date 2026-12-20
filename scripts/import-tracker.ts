// Imports the "Job Applications Tracker" (Numbers export) into one student's account.
//
//   npm run import:tracker -- --email you@example.com --dir "/path/to/csv export folder" [--target local|live] [--dry-run]
//
// The folder is what Numbers writes for File > Export To > CSV: one CSV per table
// ("Applications-Applications.csv", "Logins-Logins.csv"). The student must already
// have an account. Re-running is safe: applications already imported are skipped.
// Passwords from the Logins sheet are encrypted with the target's vault key and never printed.
// CSV parsing and the status / platform mapping live in src/lib (shared with the web import).
//
// Targets:
//   local  DATABASE_URL + CREDENTIALS_KEY from .env.local (the default)
//   live   LIVE_DATABASE_URL + LIVE_CREDENTIALS_KEY from ~/.jobtracker/live.env (private, never in the repo)
//
// --dry-run does everything in one transaction, reports, then rolls it back.
//
// Both connect as the restricted app role, so row-level security limits every statement
// to this student's rows: no admin login is needed. Writes are batched, because the
// live database is a long way off and row-by-row round trips are slow.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { decryptWith, encryptWith } from "../src/lib/crypto-core";
import { parseCsv } from "../src/lib/csv";
import {
  applicationPortalName, locationWithoutMode, loginPortalName, mapStatus, matchPortal, range, roleCategory, urlHost, workModeFrom,
} from "../src/lib/import-map";
import { arg, openForStudent } from "./targets";

type Row = unknown[];

// One INSERT / UPDATE ... FROM (VALUES ...) per chunk, instead of a round trip per row.
async function batch(c: Awaited<ReturnType<typeof openForStudent>>["c"], rows: Row[], sql: (values: string) => string, casts: string[]) {
  const per = casts.length;
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    const values = chunk
      .map((_, r) => `(${casts.map((cast, k) => `$${r * per + k + 1}${cast}`).join(", ")})`)
      .join(", ");
    await c.query(sql(values), chunk.flat());
  }
}

async function main() {
  const email = arg("email")?.toLowerCase();
  const dir = arg("dir");
  const where = arg("target") ?? "local";
  if (!email || !dir) throw new Error("Usage: --email you@example.com --dir <csv export folder> [--target local|live]");
  const appsFile = join(dir, "Applications-Applications.csv");
  const loginsFile = join(dir, "Logins-Logins.csv");
  if (!existsSync(appsFile)) throw new Error(`Not found: ${appsFile}`);

  // Row-level security reads app.user_id: every statement below sees only this student's rows.
  const { c, uid, key } = await openForStudent(where, email);
  try {
    const tz = (await c.query<{ timezone: string }>("select timezone from users where id = $1", [uid])).rows[0].timezone;

    // Existing portals are matched loosely ("Atlassian (iCIMS)" and "Atlassian Careers" are the
    // watchlist's "Atlassian"), so the sheet never creates a second portal for the same company.
    const portals = (await c.query<{ id: string; name: string; ats: string | null }>("select id, name, ats from portals")).rows;
    const portalId = async (name: string, url: string | null) => {
      const known = matchPortal(portals, name);
      if (known) return known.id;
      const ins = await c.query<{ id: string }>(
        "insert into portals (user_id, name, url, category) values ($1, $2, $3, 'Company Careers') returning id",
        [uid, name, url],
      );
      portals.push({ id: ins.rows[0].id, name, ats: null });
      return ins.rows[0].id;
    };

    // Everything already imported, keyed the way a sheet row identifies an application.
    const keyOf = (company: string, title: string, date: string | null, link: string | null) =>
      JSON.stringify([company, title, date, link]);
    const existing = new Map<string, { id: string; status: string; changed: string | null }>();
    // The same job link is the same application even when the sheet words the title differently
    // (e.g. one logged by the agent first and added to the sheet afterwards).
    const linkKey = (u: string) => u.trim().replace(/[?#].*$/, "").replace(/\/+$/, "").toLowerCase();
    const byLink = new Map<string, { id: string; status: string; changed: string | null }>();
    for (const a of (await c.query<{ id: string; company: string; title: string; date: string | null; job_url: string | null; status: string; changed: string | null }>(
      `select id, company, title, to_char(date_applied, 'YYYY-MM-DD') as date, job_url, status,
              to_char((status_updated_at at time zone $1)::date, 'YYYY-MM-DD') as changed
         from applications`,
      [tz],
    )).rows) {
      existing.set(keyOf(a.company, a.title, a.date, a.job_url), a);
      if (a.job_url) byLink.set(linkKey(a.job_url), a);
    }

    const newApps: Row[] = [];
    const events: Row[] = []; // application_id, from, to, date, time of day
    const acts: Row[] = [];
    const statusChanges: Row[] = []; // id, status, date
    let skipped = 0;

    for (const r of parseCsv(readFileSync(appsFile, "utf8"))) {
      const company = r["Company"];
      const title = r["Job Title"];
      if (!company || !title) continue;
      const link = r["Job Link"] || null;
      const date = r["Applied Date"] || null;
      const k = keyOf(company, title, date, link);
      const row = existing.get(k) ?? (link ? byLink.get(linkKey(link)) : undefined);
      if (row) {
        // Already imported: carry over a newer status from the sheet (e.g. Viewed → Shortlisted),
        // unless the status was changed in JobTracker more recently than the sheet's Status Date.
        const sheetStatus = mapStatus(r["Status"]);
        const sheetDate = r["Status Date"] || date;
        if (sheetStatus && sheetStatus !== row.status && (!row.changed || !sheetDate || sheetDate >= row.changed)) {
          statusChanges.push([row.id, sheetStatus, sheetDate]);
          events.push([row.id, row.status, sheetStatus, sheetDate, "18:00"]);
          row.status = sheetStatus;
        } else skipped++;
        continue;
      }

      const portalName = applicationPortalName(r["Platform"], company, link);
      const pid = await portalId(portalName, link ? urlHost(link) : null);
      const status = mapStatus(r["Status"]) ?? "applied";
      const [smin, smax] = range(r["CTC Range"], /lpa/i);
      const maxCol = Number(r["Max CTC (LPA)"]) || null;
      const [emin, emax] = range(r["Experience"], /yrs?|years?/i);
      const ctcNote = smin === null && r["CTC Range"] ? `CTC: ${r["CTC Range"]}` : null;
      const notes = [r["Notes"], ctcNote, r["Applied By"] ? `Applied by: ${r["Applied By"]}` : null].filter(Boolean).join("\n") || null;
      const statusAt = r["Status Date"] || date;
      const id = randomUUID();

      newApps.push([id, uid, pid, company, title, roleCategory(title), link, locationWithoutMode(r["Location"]) || null,
        workModeFrom(r["Location"]), emin, emax, smin, smax ?? maxCol, date, status, statusAt, notes]);
      events.push([id, null, "applied", date, "12:00"]);
      if (status !== "applied") events.push([id, "applied", status, statusAt, "18:00"]);
      acts.push([id, `Applied to ${company} — ${title}`, date, pid]);
      existing.set(k, { id, status, changed: statusAt });
    }

    // Real dates, in the student's time zone (today when the sheet has no date).
    const zone = tz.replace(/'/g, "''");
    const at = (day: string, time: string) => `((coalesce(${day}, current_date) + ${time}) at time zone '${zone}')`;

    await batch(c, newApps, (values) =>
      `insert into applications (id, user_id, portal_id, company, title, role_category, job_url, location, work_mode,
         employment_type, experience_min, experience_max, salary_min_lpa, salary_max_lpa, date_applied, status,
         status_updated_at, notes, created_at)
       select v.id, v.uid, v.pid, v.company, v.title, v.cat, v.url, v.loc, v.mode, 'Full-time', v.emin, v.emax,
              v.smin, v.smax, v.d, v.status, ${at("v.s", "time '18:00'")}, v.notes, ${at("v.d", "time '12:00'")}
         from (values ${values}) v(id, uid, pid, company, title, cat, url, loc, mode, emin, emax, smin, smax, d, status, s, notes)`,
      ["::uuid", "::uuid", "::uuid", "", "", "", "", "", "", "::numeric", "::numeric", "::numeric", "::numeric", "::date", "", "::date", ""]);

    // The status itself changes here; the time it changed is set below, because the
    // update trigger stamps status_updated_at with now() whenever the status moves.
    await batch(c, statusChanges, (values) =>
      `update applications a set status = v.status from (values ${values}) v(id, status, d) where a.id = v.id`,
      ["::uuid", "", "::date"]);
    await batch(c, statusChanges, (values) =>
      `update applications a set status_updated_at = ${at("v.d", "time '18:00'")} from (values ${values}) v(id, status, d) where a.id = v.id`,
      ["::uuid", "", "::date"]);

    // The status-log trigger stamped every insert and status change above with now();
    // swap those for the history on its real dates.
    await c.query("delete from status_events where changed_at = now()");
    await batch(c, events, (values) =>
      `insert into status_events (user_id, application_id, from_status, to_status, changed_at)
       select app_user_id(), v.id, v.f, v.t, ${at("v.d", "v.tm")}
         from (values ${values}) v(id, f, t, d, tm)`,
      ["::uuid", "", "", "::date", "::time"]);

    await batch(c, acts, (values) =>
      `insert into activities (user_id, type, title, quantity, occurred_at, application_id, portal_id, is_auto)
       select app_user_id(), 'applied', v.title, 1, ${at("v.d", "time '12:00'")}, v.id, v.pid, true
         from (values ${values}) v(id, title, d, pid)`,
      ["::uuid", "", "::date", "::uuid"]);

    // Portal visits from what was applied.
    await c.query(
      `update portals p set first_explored = least(coalesce(p.first_explored, s.first), s.first),
              last_visited = greatest(coalesce(p.last_visited, s.last), s.last)
       from (select portal_id, min(date_applied) first, max(date_applied) last from applications
             where portal_id is not null group by portal_id) s
       where p.id = s.portal_id`,
    );

    let logins = 0;
    if (existsSync(loginsFile)) {
      const saved = new Map(
        (await c.query<{ id: string; login_email: string | null; sign_in_method: string | null; password_ciphertext: string | null; notes: string | null }>(
          "select id, login_email, sign_in_method, password_ciphertext, notes from portals",
        )).rows.map((p) => [p.id, p]),
      );
      for (const r of parseCsv(readFileSync(loginsFile, "utf8"))) {
        const label = r["Portal"];
        if (!label) continue;
        const loginUrl = r["Login URL"] || null;
        const pid = await portalId(loginPortalName(label), loginUrl ? urlHost(loginUrl) : null);
        const pw = r["Password (you fill in)"];
        const hasPw = pw && !/^(n\/?a|-)$/i.test(pw);
        const loginEmail = r["Login email / username"] ?? "";
        const method = r["Sign-in method"] ?? "";
        const note = [r["Notes"], loginUrl ? `Login: ${loginUrl}` : null].filter(Boolean).join(" · ");

        // Leave a login alone when nothing in the sheet differs from what is saved.
        const before = saved.get(pid);
        const savedPw = (ct: string | null | undefined) => {
          if (!ct) return null;
          try { return decryptWith(key, ct, `${uid}:${pid}`); } catch { return null; }
        };
        const samePw = !hasPw || savedPw(before?.password_ciphertext) === pw;
        if (before && samePw && (!loginEmail || loginEmail === before.login_email) && (!method || method === before.sign_in_method)
          && (!note || (before.notes ?? "").includes(note))) continue;

        const ciphertext = hasPw && !samePw ? encryptWith(key, pw, `${uid}:${pid}`) : null;
        await c.query(
          `update portals set login_email = coalesce(nullif($2, ''), login_email),
              sign_in_method = coalesce(nullif($3, ''), sign_in_method),
              password_ciphertext = coalesce($4, password_ciphertext),
              credentials_updated_at = now(),
              notes = case when $5 = '' or position($5 in coalesce(notes, '')) > 0 then notes else trim(both E'\n' from coalesce(notes, '') || E'\n' || $5) end
           where id = $1`,
          [pid, loginEmail, method, ciphertext, note],
        );
        logins++;
      }
    }

    const total = (await c.query<{ n: number }>("select count(*)::int as n from applications")).rows[0].n;
    const dry = process.argv.includes("--dry-run");
    await c.query(dry ? "rollback" : "commit");
    console.log(`[${where}]${dry ? " Dry run, nothing saved:" : ""} Imported ${newApps.length} applications, updated ${statusChanges.length} statuses ` +
      `(${skipped} unchanged) and ${logins} portal logins for ${email}. ${total} applications in total.`);
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    await c.end();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
