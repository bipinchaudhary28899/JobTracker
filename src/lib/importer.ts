import "server-only";
import { sql } from "drizzle-orm";
import { withUser } from "@/db";
import { applications, portals, resumeVersions } from "@/db/schema";
import { SUBMITTED } from "@/lib/constants";
import { parseCsv } from "@/lib/csv";
import {
  dedupeKey, findSamePortal, MAX_IMPORT_ROWS, normalizeRow, urlHost, type ColumnMapping, type ImportRow, type RowResult,
} from "@/lib/import-map";

export type ImportResult =
  | { ok: true; imported: number; duplicates: number; failed: { line: number; errors: string[] }[]; portalsCreated: number }
  | { ok: false; error: string };

/**
 * Imports applications from CSV text for one student, in one transaction.
 * Same rules as scripts/import-tracker.ts: duplicates (company + title + date applied
 * + job URL) are skipped, status history and the "applied" activity use the real dates.
 */
export async function importApplications(userId: string, csvText: string, mapping: ColumnMapping): Promise<ImportResult> {
  const raw = parseCsv(csvText);
  if (!raw.length) return { ok: false, error: "The file has no rows under the header." };
  if (raw.length > MAX_IMPORT_ROWS) return { ok: false, error: `That's ${raw.length} rows. Import at most ${MAX_IMPORT_ROWS} at a time.` };
  if (!mapping.company || !mapping.title) return { ok: false, error: "Map the Company and Job title columns first." };

  return withUser(userId, async (tx) => {
    const [u] = (await tx.execute<{ tz: string; track: string }>(sql`select timezone as tz, track from users where id = app_user_id()`)).rows;
    const results: RowResult[] = raw.map((r, i) => normalizeRow(r, mapping, i + 2, { track: u.track }));
    const failed = results.filter((r) => !r.row).map((r) => ({ line: r.line, errors: r.errors }));

    // Existing rows for duplicate detection (row-level security scopes this to the student).
    const existing = (
      await tx.execute<{ company: string; title: string; d: string | null; job_url: string | null }>(sql`
        select company, title, to_char(date_applied, 'YYYY-MM-DD') as d, job_url from applications`)
    ).rows;
    const seen = new Set(existing.map((e) => dedupeKey({ company: e.company, title: e.title, dateApplied: e.d, jobUrl: e.job_url })));

    const portalList = await tx.select({ id: portals.id, name: portals.name, url: portals.url, ats: portals.ats }).from(portals);
    const resumeIds = new Map(
      (await tx.select({ id: resumeVersions.id, name: resumeVersions.name }).from(resumeVersions)).map((r) => [r.name.toLowerCase(), r.id]),
    );
    let portalsCreated = 0;
    const portalFor = async (name: string, url: string | null) => {
      const hit = findSamePortal(portalList, name, url);
      if (hit) return hit.id;
      const [p] = await tx.insert(portals).values({ name, url, category: "Other" }).returning({ id: portals.id });
      portalList.push({ id: p.id, name, url, ats: null });
      portalsCreated++;
      return p.id;
    };
    const resumeFor = async (name: string) => {
      const hit = resumeIds.get(name.toLowerCase());
      if (hit) return hit;
      const [r] = await tx.insert(resumeVersions).values({ name }).returning({ id: resumeVersions.id });
      resumeIds.set(name.toLowerCase(), r.id);
      return r.id;
    };

    // A calendar day at a local time of day, as a timestamptz expression.
    const at = (day: string | null, time: string) => (day ? sql`((${day}::date + ${time}::time) at time zone ${u.tz})` : sql`now()`);

    let imported = 0;
    let duplicates = 0;
    for (const res of results) {
      const r = res.row as ImportRow | null;
      if (!r) continue;
      const key = dedupeKey(r);
      if (seen.has(key)) { duplicates++; continue; }
      seen.add(key);

      const submitted = SUBMITTED.includes(r.status);
      const portalId = r.platform ? await portalFor(r.platform, r.jobUrl ? urlHost(r.jobUrl) : null) : null;
      const resumeVersionId = r.resume ? await resumeFor(r.resume) : null;
      const statusDay = r.statusDate ?? r.dateApplied;

      const [app] = await tx.insert(applications).values({
        portalId,
        resumeVersionId,
        company: r.company,
        title: r.title,
        roleCategory: r.roleCategory,
        jobLevel: r.jobLevel,
        description: r.description,
        jobUrl: r.jobUrl,
        companyWebsite: r.companyWebsite,
        location: r.location,
        workMode: r.workMode,
        employmentType: r.employmentType,
        experienceMin: r.experienceMin,
        experienceMax: r.experienceMax,
        salaryMinLpa: r.salaryMin,
        salaryMaxLpa: r.salaryMax,
        techStack: r.skills,
        dateApplied: submitted ? r.dateApplied : null,
        status: r.status,
        statusUpdatedAt: sql`${at(statusDay, statusDay === r.dateApplied && r.status === "applied" ? "12:00" : "18:00")}`,
        recruiterName: r.recruiterName,
        recruiterEmail: r.recruiterEmail,
        recruiterLinkedin: r.recruiterLinkedin,
        notes: r.notes,
        nextFollowUp: r.nextFollowUp,
        createdAt: sql`${at(r.dateApplied, "12:00")}`,
      }).returning({ id: applications.id });

      // The status trigger stamps now(); replace it with history on the real dates.
      await tx.execute(sql`delete from status_events where application_id = ${app.id}`);
      if (submitted) {
        await tx.execute(sql`
          insert into status_events (application_id, from_status, to_status, changed_at)
          values (${app.id}, null, 'applied', ${at(r.dateApplied, "12:00")})`);
        if (r.status !== "applied")
          await tx.execute(sql`
            insert into status_events (application_id, from_status, to_status, changed_at)
            values (${app.id}, 'applied', ${r.status}, ${at(statusDay, "18:00")})`);
        if (r.dateApplied)
          await tx.execute(sql`
            insert into activities (type, title, quantity, occurred_at, application_id, portal_id, is_auto)
            values ('applied', ${`Applied to ${r.company} — ${r.title}`}, 1, ${at(r.dateApplied, "12:00")}, ${app.id}, ${portalId}, true)`);
      } else {
        await tx.execute(sql`
          insert into status_events (application_id, from_status, to_status, changed_at)
          values (${app.id}, null, ${r.status}, now())`);
      }
      imported++;
    }

    // Portal visit dates from what was applied, like the CLI.
    if (imported)
      await tx.execute(sql`
        update portals p set first_explored = least(coalesce(p.first_explored, s.first), s.first),
               last_visited = greatest(coalesce(p.last_visited, s.last), s.last)
        from (select portal_id, min(date_applied) first, max(date_applied) last from applications
              where portal_id is not null and date_applied is not null group by portal_id) s
        where p.id = s.portal_id`);

    return { ok: true as const, imported, duplicates, failed, portalsCreated };
  });
}
