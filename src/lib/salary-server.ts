import "server-only";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { withUser, type Tx } from "@/db";
import type { Backup } from "@/lib/backup-schema";
import { setApplicationStatusFor } from "@/lib/mutations";
import { TALK_KEYS, type Benchmark, type SalaryApp, type SalaryData, type Talk } from "@/lib/salary";

// Reads and writes for the Salary page and the MCP tools. withUser() + row-level security keep each
// student to their own rows; the database also refuses another student's application.

const blank = (v: unknown) => (v === "" || v === undefined ? null : v);
const money = (what: string) => z.preprocess(blank, z.coerce.number(`${what} must be a number.`).positive(`${what} must be more than 0.`).max(1000, `${what} is in lakhs a year (LPA).`).nullable());
const text = (max: number) => z.preprocess(blank, z.string().trim().max(max).nullable()).transform((v) => v || null);
const day = z.iso.date("Pick a date.");

export const TalkSchema = z.object({
  kind: z.enum(TALK_KEYS),
  day,
  ctc: money("Total CTC"),
  fixed: money("Fixed pay"),
  joining: z.preprocess(blank, z.coerce.number("Joining bonus must be a number.").min(0).max(1000, "Joining bonus is in lakhs.").nullable()),
  note: text(2000),
}).superRefine((v, ctx) => {
  const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
  if ((v.kind === "asked" || v.kind === "offered") && v.ctc === null) issue("ctc", "Enter the total CTC.");
  if (v.fixed !== null && v.ctc === null) issue("ctc", "Enter the total CTC too.");
  if (v.fixed !== null && v.ctc !== null && v.fixed > v.ctc) issue("fixed", "Fixed pay can't be more than the total CTC.");
  if (v.kind === "note" && !v.note) issue("note", "Write the note.");
});

export const BenchmarkSchema = z.object({
  role: z.string().trim().min(1, "Enter the role.").max(120),
  company: text(120),
  location: text(120),
  experience: text(40),
  low: money("Low"),
  typical: money("Typical"),
  high: money("High"),
  source: z.string().trim().min(1, "Say where the figure comes from.").max(120),
  sourceUrl: z.preprocess(blank, z.url({ protocol: /^https?$/, error: "Enter a full link, starting with https://" }).max(2000).nullable()),
  checkedOn: day,
}).superRefine((v, ctx) => {
  const known = [v.low, v.typical, v.high].filter((x) => x !== null);
  if (!known.length) ctx.addIssue({ code: "custom", path: ["typical"], message: "Enter at least one amount." });
  if (known.some((x, i) => i > 0 && x < known[i - 1])) ctx.addIssue({ code: "custom", path: ["low"], message: "Amounts must go from low to high." });
});

/** What to tell the student when a save fails. Null for anything unexpected: database errors carry the query, so they never leave the server. */
export function salaryProblem(err: unknown): { error: string; fieldErrors?: Record<string, string[]> } | null {
  if (err instanceof z.ZodError) return { error: err.issues[0].message, fieldErrors: z.flattenError(err).fieldErrors as Record<string, string[]> };
  return err instanceof Error && err.constructor === Error ? { error: err.message } : null;
}

async function todayOf(tx: Tx) {
  const r = await tx.execute<{ today: string }>(sql`
    select to_char((now() at time zone timezone)::date, 'YYYY-MM-DD') as today from users where id = app_user_id()`);
  return r.rows[0].today;
}
async function notInFuture(tx: Tx, d: string) {
  if (d > (await todayOf(tx))) throw new Error("That day hasn't happened yet.");
}

export async function getSalary(userId: string): Promise<SalaryData> {
  return withUser(userId, async (tx) => {
    const today = await todayOf(tx);
    const [me] = (await tx.execute<{ current: number | null; expected: number | null }>(sql`
      select current_ctc_lpa::float8 as current, expected_ctc_lpa::float8 as expected from candidate_profiles`)).rows;
    const talks = (await tx.execute<Talk>(sql`
      select id, application_id as "applicationId", kind, to_char(day, 'YYYY-MM-DD') as day, ctc_lpa::float8 as ctc,
             fixed_lpa::float8 as fixed, joining_lpa::float8 as joining, note
      from salary_talks t order by t.day, t.created_at, t.id`)).rows;
    const apps = (await tx.execute<SalaryApp>(sql`
      select id, company, title, status, salary_min_lpa::float8 as "postedMin", salary_max_lpa::float8 as "postedMax"
      from applications order by date_applied desc nulls last, created_at desc`)).rows;
    const benchmarks = (await tx.execute<Benchmark>(sql`
      select id, role, company, location, experience, low_lpa::float8 as low, typical_lpa::float8 as typical, high_lpa::float8 as high,
             source, source_url as "sourceUrl", to_char(checked_on, 'YYYY-MM-DD') as "checkedOn"
      from salary_benchmarks b order by b.checked_on desc, b.created_at desc`)).rows;
    return { today, current: me?.current ?? null, expected: me?.expected ?? null, talks, apps, benchmarks };
  });
}

/** Adds (id null) or replaces a step. `markOffer` also moves the application to Offer Received. */
export async function saveTalk(userId: string, id: string | null, applicationId: string, values: Record<string, unknown>, markOffer = false) {
  const v = TalkSchema.parse(values);
  const saved = await withUser(userId, async (tx) => {
    await notInFuture(tx, v.day);
    if (id) {
      const r = await tx.execute<{ id: string }>(sql`
        update salary_talks set kind = ${v.kind}, day = ${v.day}::date, ctc_lpa = ${v.ctc}, fixed_lpa = ${v.fixed}, joining_lpa = ${v.joining}, note = ${v.note}
        where id = ${id} and application_id = ${applicationId} returning id`);
      if (!r.rows.length) throw new Error("That entry no longer exists.");
      return id;
    }
    const known = await tx.execute(sql`select 1 from applications where id = ${applicationId}`);
    if (!known.rows.length) throw new Error("No application with that id.");
    const r = await tx.execute<{ id: string }>(sql`
      insert into salary_talks (application_id, kind, day, ctc_lpa, fixed_lpa, joining_lpa, note)
      values (${applicationId}, ${v.kind}, ${v.day}::date, ${v.ctc}, ${v.fixed}, ${v.joining}, ${v.note}) returning id`);
    return r.rows[0].id;
  });
  if (markOffer) await setApplicationStatusFor(userId, applicationId, "offer");
  return saved;
}

export async function deleteTalk(userId: string, id: string) {
  await withUser(userId, (tx) => tx.execute(sql`delete from salary_talks where id = ${id}`));
}

export async function saveBenchmark(userId: string, id: string | null, values: Record<string, unknown>) {
  const v = BenchmarkSchema.parse(values);
  return withUser(userId, async (tx) => {
    await notInFuture(tx, v.checkedOn);
    const r = id
      ? await tx.execute<{ id: string }>(sql`
          update salary_benchmarks set role = ${v.role}, company = ${v.company}, location = ${v.location}, experience = ${v.experience},
            low_lpa = ${v.low}, typical_lpa = ${v.typical}, high_lpa = ${v.high}, source = ${v.source}, source_url = ${v.sourceUrl}, checked_on = ${v.checkedOn}::date
          where id = ${id} returning id`)
      : await tx.execute<{ id: string }>(sql`
          insert into salary_benchmarks (role, company, location, experience, low_lpa, typical_lpa, high_lpa, source, source_url, checked_on)
          values (${v.role}, ${v.company}, ${v.location}, ${v.experience}, ${v.low}, ${v.typical}, ${v.high}, ${v.source}, ${v.sourceUrl}, ${v.checkedOn}::date)
          returning id`);
    if (!r.rows.length) throw new Error("That benchmark no longer exists.");
    return r.rows[0].id;
  });
}

export async function deleteBenchmark(userId: string, id: string) {
  await withUser(userId, (tx) => tx.execute(sql`delete from salary_benchmarks where id = ${id}`));
}

// ---------------------------------------------------------------- backup

type TalkBackup = NonNullable<Backup["salaryTalks"]>[number];
type BenchmarkBackup = NonNullable<Backup["salaryBenchmarks"]>[number];
const isoUtc = (column: string) => sql.raw(`to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`);

/** What a backup file keeps of the Salary page. */
export async function readSalaryBackup(tx: Tx) {
  const talks = await tx.execute<TalkBackup>(sql`
    select application_id as "applicationId", kind, to_char(day, 'YYYY-MM-DD') as day, ctc_lpa::float8 as ctc, fixed_lpa::float8 as fixed,
           joining_lpa::float8 as joining, note, ${isoUtc("created_at")} as "createdAt"
    from salary_talks t order by t.day, t.created_at, t.id`);
  const benchmarks = await tx.execute<BenchmarkBackup>(sql`
    select role, company, location, experience, low_lpa::float8 as low, typical_lpa::float8 as typical, high_lpa::float8 as high,
           source, source_url as "sourceUrl", to_char(checked_on, 'YYYY-MM-DD') as "checkedOn", ${isoUtc("created_at")} as "createdAt"
    from salary_benchmarks b order by b.created_at`);
  return { salaryTalks: talks.rows, salaryBenchmarks: benchmarks.rows };
}

/**
 * Puts a backup's salary records back. `appId` gives a backup's application its id in this account. An older
 * backup has none of them: what's there stays.
 */
export async function restoreSalary(tx: Tx, b: Backup, appId: (id: string) => string) {
  if (b.salaryTalks) {
    await tx.execute(sql`delete from salary_talks where user_id = app_user_id()`);
    const rows = b.salaryTalks.map((t) => ({ ...t, applicationId: appId(t.applicationId) }));
    await tx.execute(sql`
      insert into salary_talks (application_id, kind, day, ctc_lpa, fixed_lpa, joining_lpa, note, created_at)
      select "applicationId", kind, day, ctc, fixed, joining, note, "createdAt" from jsonb_to_recordset(${JSON.stringify(rows)}::jsonb)
        as t("applicationId" uuid, kind text, day date, ctc numeric, fixed numeric, joining numeric, note text, "createdAt" timestamptz)`);
  }
  if (b.salaryBenchmarks) {
    await tx.execute(sql`delete from salary_benchmarks where user_id = app_user_id()`);
    await tx.execute(sql`
      insert into salary_benchmarks (role, company, location, experience, low_lpa, typical_lpa, high_lpa, source, source_url, checked_on, created_at)
      select role, company, location, experience, low, typical, high, source, "sourceUrl", "checkedOn", "createdAt"
      from jsonb_to_recordset(${JSON.stringify(b.salaryBenchmarks)}::jsonb)
        as t(role text, company text, location text, experience text, low numeric, typical numeric, high numeric, source text,
             "sourceUrl" text, "checkedOn" date, "createdAt" timestamptz)`);
  }
}
