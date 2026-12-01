import "server-only";
import { sql } from "drizzle-orm";
import { withUser } from "@/db";
import { filterApps, type AppFilters } from "@/lib/app-filters";
import { activityMeta, statusMeta } from "@/lib/constants";
import { toCsv, type CsvValue } from "@/lib/csv";
import { listApplications, listPortals } from "@/lib/data";
import { EXPORT_HEADERS } from "@/lib/import-map";

// CSV exports. Portal passwords and their ciphertext are never selected here.

type AppRow = Awaited<ReturnType<typeof listApplications>>[number];

function applicationCells(a: AppRow): CsvValue[] {
  return [
    a.company, a.title, statusMeta(a.status).label, a.dateApplied, a.portalName, a.jobUrl, a.location, a.workMode,
    a.employmentType, a.jobLevel, a.roleCategory, a.experienceMin, a.experienceMax, a.salaryMinLpa, a.salaryMaxLpa,
    a.techStack.join(", "), a.resumeName, a.recruiterName, a.recruiterEmail, a.recruiterLinkedin, a.nextFollowUp,
    a.statusUpdatedAt, a.companyWebsite, a.notes, a.description, a.createdAt,
  ];
}

/** Applications as CSV, optionally narrowed by the applications page filters. */
export async function applicationsCsv(userId: string, filters: AppFilters | null) {
  const apps = await listApplications(userId);
  const rows = filters ? filterApps(apps, filters) : apps;
  return { csv: toCsv([[...EXPORT_HEADERS], ...rows.map(applicationCells)]), count: rows.length };
}

export function templateCsv() {
  const example = (o: Partial<Record<(typeof EXPORT_HEADERS)[number], string>>) => EXPORT_HEADERS.map((h) => o[h] ?? "");
  return toCsv([
    [...EXPORT_HEADERS],
    example({
      Company: "Acme Corp", "Job Title": "Product Analyst", Status: "Applied", "Date Applied": "2026-11-02",
      Platform: "LinkedIn Jobs", "Job URL": "https://example.com/jobs/123", Location: "Bengaluru", "Work Mode": "Hybrid",
      "Employment Type": "Full-time", "Job Level": "Junior", "Salary Min (LPA)": "8", "Salary Max (LPA)": "12",
      Skills: "SQL, Excel", "Next Follow-up": "2026-11-09", Notes: "Referred by a friend",
    }),
    example({
      Company: "Globex", "Job Title": "Marketing Executive", Status: "Interview Scheduled", "Date Applied": "2026-10-20",
      Platform: "Naukri", Location: "Pune", "Work Mode": "On-site", "Status Updated": "2026-10-28",
    }),
  ]);
}

export async function activitiesCsv(userId: string) {
  const rows = await withUser(userId, async (tx) => {
    const [u] = (await tx.execute<{ tz: string }>(sql`select timezone as tz from users where id = app_user_id()`)).rows;
    return (
      await tx.execute<{
        d: string; t: string; type: string; title: string; quantity: number; duration_minutes: number | null;
        portal: string | null; company: string | null; job_title: string | null; is_auto: boolean;
      }>(sql`
        select to_char(a.occurred_at at time zone ${u.tz}, 'YYYY-MM-DD') as d,
               to_char(a.occurred_at at time zone ${u.tz}, 'HH24:MI') as t,
               a.type, a.title, a.quantity, a.duration_minutes, p.name as portal, ap.company, ap.title as job_title, a.is_auto
        from activities a
        left join portals p on p.id = a.portal_id
        left join applications ap on ap.id = a.application_id
        order by a.occurred_at desc`)
    ).rows;
  });
  return {
    csv: toCsv([
      ["Date", "Time", "Type", "Title", "Quantity", "Duration (min)", "Portal", "Company", "Job Title", "Logged automatically"],
      ...rows.map((r) => [r.d, r.t, activityMeta(r.type).label, r.title, r.quantity, r.duration_minutes, r.portal, r.company, r.job_title, r.is_auto]),
    ]),
    count: rows.length,
  };
}

export async function portalsCsv(userId: string) {
  const rows = await listPortals(userId);
  return {
    csv: toCsv([
      ["Name", "URL", "Category", "Favorite", "Preset", "Visits", "Jobs Found", "First Explored", "Last Visited",
        "Applications", "Callbacks", "Interviews", "Offers", "Login Email", "Login Username", "Sign-in Method", "Notes"],
      ...rows.map((p) => [
        p.name, p.url, p.category, p.is_favorite, p.is_preset, p.visits, p.jobs_discovered, p.first_explored, p.last_visited,
        p.applications, p.callbacks, p.interviews, p.offers, p.login_email, p.login_username, p.sign_in_method, p.notes,
      ]),
    ]),
    count: rows.length,
  };
}

/** A text/csv download response. */
export function csvResponse(csv: string, filename: string) {
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
