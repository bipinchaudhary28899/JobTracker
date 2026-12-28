import "server-only";
import { randomUUID } from "node:crypto";
import { eq, sql, type SQL } from "drizzle-orm";
import type { z } from "zod";
import { withUser, type Tx } from "@/db";
import { candidateProfiles, users } from "@/db/schema";
import { BACKUP_VERSION, isFrom, LINKS, ROWS, sameRows, type Backup, type MissingPdf, type PdfPart, type Section } from "@/lib/backup-schema";
import { readJob } from "@/lib/job-match";
import { profileFromRow, syncReferPageLinks } from "@/lib/profile";
import { reminderColumns, reminderSettingsOf } from "@/lib/reminder-settings";
import { isPdf, MAX_PDF_BYTES } from "@/lib/resumes";
import { readSalaryBackup, restoreSalary } from "@/lib/salary-server";

// Full-account backup and restore. A backup holds the columns listed in ROWS (backup-schema.ts), so
// portal passwords and their ciphertext are never exported.

const snake = (name: string) => name.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

// ---------------------------------------------------------------- backup

const file = (what: string) => `(select ${what} from resume_files f where f.resume_version_id = resume_versions.id)`;
/** Fields that aren't a column of their own table. */
const WORKED_OUT: Partial<Record<Section, Record<string, string>>> = {
  resumeVersions: { text: file("md5(f.tex_source)"), pdf: file("encode(sha256(f.pdf), 'hex')"), pdfRevision: file("f.pdf_revision") },
  resumeRevisions: { text: "text_hash" },
};

/** A table's rows as a file has them. As JSON, so that times keep their microseconds. */
async function read<S extends Section>(tx: Tx, section: S, order: string, fields = Object.keys(ROWS[section].shape)) {
  const cols = fields.map((k) => `${WORKED_OUT[section]?.[k] ?? snake(k)} as "${k}"`);
  const r = await tx.execute<{ rows: z.input<(typeof ROWS)[S]>[] }>(sql.raw(`
    select coalesce(json_agg(x), '[]') as rows from (select ${cols.join(", ")} from ${snake(section)} order by ${order}) x`));
  return r.rows[0].rows;
}

/** Everything but the PDFs, which backupText adds. */
export async function buildBackup(userId: string) {
  return withUser(userId, async (tx) => {
    const [u] = await tx.select().from(users).where(eq(users.id, userId));
    if (!u) throw new Error("User not found");
    const [profile] = await tx.select().from(candidateProfiles);
    const experiments = (await tx.execute<{ rows: Backup["experiments"] }>(sql`
      select coalesce(json_agg(x), '[]') as rows from (
        select name, target, status, started_on as "startedOn", ended_on as "endedOn", conclusion, created_at as "createdAt",
               (select json_agg(json_build_object('label', g.label, 'details', g.details, 'applicationIds',
                         coalesce((select json_agg(a.application_id) from experiment_applications a where a.arm_id = g.id), '[]'::json)) order by g.position)
                from experiment_arms g where g.experiment_id = e.id) as groups
        from experiments e order by created_at) x`)).rows[0].rows;
    const texts = (await tx.execute<{ texts: Record<string, string> }>(sql`
      select coalesce(json_object_agg(hash, tex), '{}') as texts from (
        select md5(tex_source) as hash, min(tex_source) as tex from resume_files where tex_source is not null group by 1
        union select text_hash, min(tex_source) from resume_revisions group by 1) t`)).rows[0].texts;
    const rows = <S extends Section>(section: S, order: string) => read(tx, section, order);
    return {
      app: "jobtracker",
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      account: { email: u.email, name: u.name },
      settings: {
        timezone: u.timezone,
        track: u.track,
        weeklyActivityGoal: u.weeklyActivityGoal,
        monthlyActivityGoal: u.monthlyActivityGoal,
        weeklyApplicationGoal: u.weeklyApplicationGoal,
        weeklyPortalGoal: u.weeklyPortalGoal,
        weeklyRecruiterGoal: u.weeklyRecruiterGoal,
        weeklyAssessmentGoal: u.weeklyAssessmentGoal,
        weeklyPrepGoal: u.weeklyPrepGoal,
        countedActivityTypes: u.countedActivityTypes,
        reminders: reminderSettingsOf(u),
        referralIntro: u.referralIntro,
        referralPitch: u.referralPitch,
      },
      portals: await rows("portals", "created_at, id"),
      applications: await rows("applications", "created_at, id"),
      interviewRounds: await rows("interviewRounds", "created_at, id"),
      statusEvents: await rows("statusEvents", "changed_at, id"),
      activities: await rows("activities", "occurred_at, id"),
      notificationStates: await rows("notificationStates", "key"),
      candidateProfile: profile ? profileFromRow(profile) : null,
      ...(await readSalaryBackup(tx)),
      experiments,
      visibilityCounts: await rows("visibilityCounts", "day, metric"),
      contacts: await rows("contacts", "created_at, id"),
      referrals: await rows("referrals", "created_at, id"),
      openings: await rows("openings", "first_seen_at, id"),
      dailyTasks: await rows("dailyTasks", "position, created_at"),
      dailyTaskLogs: await rows("dailyTaskLogs", "day, task_id"),
      resumeVersions: await rows("resumeVersions", "created_at, id"),
      resumeRevisions: await rows("resumeRevisions", "created_at, id"),
      resumeSuggestions: await rows("resumeSuggestions", "created_at, id"),
      linkedinPosts: await rows("linkedinPosts", "posted_at, id"),
      linkedinDrafts: await rows("linkedinDrafts", "created_at, id"),
      linkedinReports: await rows("linkedinReports", "read_on"),
      resumeTexts: texts,
    };
    // One snapshot for all of it: a row added halfway through could point at one the file doesn't have.
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

/** The whole file, in pieces. The PDFs come last and are read a few at a time, since together they can be far bigger than the rest. */
export async function* backupText(userId: string, backup: Awaited<ReturnType<typeof buildBackup>>) {
  yield `${JSON.stringify(backup, null, 2).slice(0, -2)},\n  "resumePdfs": {`;
  // Resumes often share a PDF: each different one is stored once, from whichever of them still has it.
  const owners = new Map<string, string[]>();
  for (const r of backup.resumeVersions) if (r.pdf) owners.set(r.pdf, [...(owners.get(r.pdf) ?? []), r.id]);
  const pdfs = [...owners];
  let comma = "";
  for (let i = 0; i < pdfs.length; i += 10) {
    const part = pdfs.slice(i, i + 10);
    // Named by what's in it now, so no name in the file ever stands for another PDF.
    const { rows } = await withUser(userId, (tx) => tx.execute<{ hash: string; pdf: Buffer }>(sql`
      select distinct on (hash) hash, pdf from (
        select encode(sha256(pdf), 'hex') as hash, pdf from resume_files
        where resume_version_id = any(${sql.param(part.flatMap(([, ids]) => ids))}::uuid[]) and pdf is not null) f
      where hash = any(${sql.param(part.map(([hash]) => hash))}::text[]) order by hash`));
    for (const { hash, pdf } of rows) {
      yield `${comma}\n    "${hash}": "${pdf.toString("base64")}"`;
      comma = ",";
    }
  }
  yield "\n  }\n}\n";
}

// ---------------------------------------------------------------- restore

type Row = Record<string, unknown>;
type Known = Row & { id: string };
const time = (at: unknown) => (at ? Date.parse(at as string) : null);
const said = (words: unknown) => (words as string).trim().toLowerCase();
const without = (row: Row, ...fields: string[]): Row => Object.fromEntries(Object.entries(row).filter(([k]) => !fields.includes(k)));
const MINE = sql`user_id = app_user_id()`;
const list = (cols: string[], of = sql``) => sql.join(cols.map((c) => sql`${of}${sql.identifier(c)}`), sql`, `);
const uuids = (rows: Row[]) => sql`${sql.param(rows.map((r) => r.id))}::uuid[]`;

/** Adds rows. A field that some row lacks (older files) is left out, so the database's default applies. */
async function add(tx: Tx, table: string, rows: Row[], clash: (cols: string[]) => SQL = () => sql``) {
  if (!rows.length) return;
  const keys = Object.keys(rows[0]).filter((k) => rows.every((r) => r[k] !== undefined));
  const cols = keys.map(snake), name = sql.identifier(table);
  for (let i = 0; i < rows.length; i += 500) {
    const part = rows.slice(i, i + 500).map((r) => Object.fromEntries(keys.map((k, n) => [cols[n], r[k]])));
    await tx.execute(sql`
      insert into ${name} as t (${list(cols)})
      select ${list(cols)} from jsonb_populate_recordset(null::${name}, ${JSON.stringify(part)}::jsonb) ${clash(cols)}`);
  }
}

/** What a column gets from the file. Older files have times to the millisecond: one that's the same but for that stays. */
const next = (col: string) => {
  const now = sql`t.${sql.identifier(col)}`, then = sql`excluded.${sql.identifier(col)}`;
  return col.endsWith("_at") ? sql`case when date_trunc('milliseconds', ${now}) = date_trunc('milliseconds', ${then}) then ${now} else ${then} end` : then;
};

/**
 * Makes a table hold the file's rows and no others. Rows that are already there are changed where they are, and only if
 * they differ. So everything the file doesn't have stays with them: the PDFs when an older file has none, saved
 * passwords, links from other tables.
 */
async function put(tx: Tx, table: string, rows: Row[], untouched: string[] = []) {
  await tx.execute(sql`delete from ${sql.identifier(table)} where ${MINE} and id <> all(${uuids(rows)})`);
  await add(tx, table, rows, (cols) => {
    const set = cols.filter((c) => c !== "id" && !untouched.includes(c));
    const now = list(set, sql`t.`), values = sql.join(set.map(next), sql`, `);
    return sql`on conflict (id) do update set (${list(set)}) = row(${values}) where row(${now}) is distinct from row(${values})`;
  });
}

/** Points a link column at another row, where it doesn't already. */
const point = (tx: Tx, table: string, column: string, links: { id: unknown; to: unknown }[]) => tx.execute(sql`
  update ${sql.identifier(table)} t set ${sql.identifier(column)} = v."to"
  from jsonb_to_recordset(${JSON.stringify(links)}::jsonb) v(id uuid, "to" uuid)
  where t.id = v.id and t.${sql.identifier(column)} is distinct from v."to"`);

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/**
 * Makes the account match the backup, in one transaction. What was added since is deleted; whatever the file doesn't
 * have (see backupSummary's `kept`) stays as it is. Settings come back too, not the name or email.
 *
 * Returns the resumes that don't have the backup's PDF yet: a file can hold more than one request can carry (addBackupPdfs).
 */
export async function restoreBackup(userId: string, b: Backup) {
  return withUser(userId, async (tx) => {
    // Locked, so that a second restore (a phone that lost the connection and tries again) waits for the first.
    const [me] = await tx.select({ email: users.email }).from(users).where(eq(users.id, userId)).for("no key update");
    const mine = isFrom(b, me.email);
    const ids = new Map<string, string>();
    const own = new Set<string>();
    for (const section of Object.keys(ROWS) as Section[]) {
      if (!("id" in ROWS[section].shape)) continue;
      for (const r of (await tx.execute<{ id: string }>(sql`select id from ${sql.identifier(snake(section))}`)).rows) own.add(r.id);
    }
    /** The id a row of the file has in this account. A new one if the file is another account's, where the old one may be in use. */
    const id = (old: string) => {
      if (!ids.has(old)) ids.set(old, mine || own.has(old) ? old : randomUUID());
      return ids.get(old)!;
    };
    const rowsOf = (section: Section): Row[] => ((b[section] ?? []) as Row[]).map((r) => {
      const row = { ...r };
      if (row.id) row.id = id(row.id as string);
      for (const key of Object.keys(LINKS[section] ?? {})) if (row[key]) row[key] = id(row[key] as string);
      return row;
    });
    // A row can be here under another id: an earlier JobTracker gave everything new ids when it restored a file. It's still
    // the same one, so what the file doesn't have stays with it: a saved password, resume files, salary notes, the link from
    // a contact. It kept the time it was created at, which rows that were imported together share.
    const recognise = async (section: Section, fields: string[], ...keys: ((r: Known) => unknown)[]) => {
      const file = (b[section] as Known[]).map((r) => (section === "interviewRounds" ? { ...r, applicationId: id(r.applicationId as string) } : r));
      const here = (await read(tx, section, "created_at, id", ["id", "createdAt", ...fields])) as Known[];
      for (const [from, to] of sameRows(file, here, keys)) ids.set(from, to);
    };
    await recognise("portals", ["name", "url"], (p) => p.name, (p) => p.url && [time(p.createdAt), p.url]);
    await recognise("resumeVersions", ["name"], (r) => r.name, (r) => time(r.createdAt));
    await recognise("applications", ["company", "title", "jobUrl"],
      (a) => [time(a.createdAt), said(a.company), said(a.title), a.jobUrl], (a) => [time(a.createdAt), said(a.company), said(a.title)]);
    await recognise("interviewRounds", ["applicationId", "roundType", "scheduledAt"],
      (r) => [r.applicationId, time(r.createdAt), r.roundType, time(r.scheduledAt)], (r) => [r.applicationId, time(r.createdAt)]);

    // A saved password stays with its portal. That portal keeps its address and login as well, so that no file can make the extension fill the password in somewhere else.
    const logins = new Map((await tx.execute<Known>(sql`
      select id, url, login_email as "loginEmail", login_username as "loginUsername", sign_in_method as "signInMethod"
      from portals where password_ciphertext is not null`)).rows.map((r) => [r.id, r]));
    const portals = rowsOf("portals").map((p) => ({ ...p, ...logins.get(p.id as string) }));
    // Openings go when their portal does. An older file doesn't have them, so they stay.
    if (!b.openings) await tx.execute(sql`update openings set portal_id = null where ${MINE} and portal_id <> all(${uuids(portals)})`);
    await replaceNamed(tx, "portals", portals);

    const resumes = rowsOf("resumeVersions");
    const revisions = rowsOf("resumeRevisions");
    const full = !!b.resumeRevisions;
    let missingPdfs: MissingPdf[] = [];
    if (full) {
      await replaceNamed(tx, "resume_versions", resumes.map((r) => ({ ...without(r, "text", "pdf", "pdfRevision"), hasTex: !!r.text })));
      // A PDF that's the backup's already stays. So does one that nothing will replace, when the file lacks the backup's or it's
      // too big for the app to send. Except with another account's file: that resume is somebody else's.
      const here = new Map((await tx.execute<{ id: string; pdf: string }>(sql`
        select resume_version_id as id, encode(sha256(pdf), 'hex') as pdf from resume_files where pdf is not null`)).rows.map((r) => [r.id, r.pdf]));
      const coming = new Set(b.pdfNames ?? Object.keys(b.resumePdfs ?? {}));
      const files = resumes.filter((r) => r.text || r.pdf).map((r) => {
        const pdf = r.pdf as string | null, same = !!pdf && here.get(r.id as string) === pdf, arrives = !!pdf && coming.has(pdf);
        if (pdf && !same) missingPdfs.push({ id: r.id as string, pdf });
        return { id: r.id, tex: b.resumeTexts?.[r.text as string], revision: same || arrives ? r.pdfRevision : null, at: r.updatedAt, stays: same || (mine && !!pdf && !arrives) };
      });
      await tx.execute(sql`delete from resume_files where ${MINE} and resume_version_id <> all(${uuids(files.filter((f) => f.stays))})`);
      await tx.execute(sql`
        insert into resume_files (resume_version_id, tex_source, pdf_revision, updated_at)
        select id, tex, revision, coalesce(at, now()) from jsonb_to_recordset(${JSON.stringify(files)}::jsonb) f(id uuid, tex text, revision int, at timestamptz)
        on conflict (resume_version_id) do update set tex_source = excluded.tex_source, pdf_revision = excluded.pdf_revision, updated_at = excluded.updated_at`);
      // Before the applications, which look up the version they were sent with as they're saved.
      await put(tx, "resume_revisions", revisions.map((r) => ({ ...without(r, "text", "applicationId"), texSource: b.resumeTexts?.[r.text as string] })));
    } else {
      // Only names: add the ones that are missing. Deleting the others would delete files this backup can't bring back.
      await add(tx, "resume_versions", resumes.filter((r) => !own.has(r.id as string)));
    }

    const applications = rowsOf("applications");
    const resumeOf = new Map(applications.map((a) => [a.id, a.resumeVersionId]));
    const sentWith = full
      ? applications.map((a) => ({ id: a.id, to: a.resumeRevisionId ?? null }))
      : (await tx.execute<{ id: string; to: string; resume: string }>(sql`
          select id, resume_revision_id as "to", resume_version_id as resume from applications where resume_revision_id is not null`)).rows
        .filter((x) => resumeOf.get(x.id) === x.resume);
    await put(tx, "applications", applications.map((a) => without(a, "resumeRevisionId")), ["updated_at", "status_updated_at"]);
    // Saving stamps a changed status with today, and works out the resume version again: both go back to what's on record.
    await tx.execute(sql`
      update applications t set status_updated_at = v.at
      from jsonb_to_recordset(${JSON.stringify(applications.map((a) => ({ id: a.id, at: a.statusUpdatedAt })))}::jsonb) v(id uuid, at timestamptz)
      where t.id = v.id and date_trunc('milliseconds', t.status_updated_at) <> date_trunc('milliseconds', v.at)`);
    await point(tx, "applications", "resume_revision_id", sentWith);
    if (full) await point(tx, "resume_revisions", "application_id", revisions.map((r) => ({ id: r.id, to: r.applicationId })));

    // Saving the applications logged status changes "now": the backup's history replaces them.
    await tx.execute(sql`delete from status_events where ${MINE}`);
    const withHistory = new Set(b.statusEvents.map((e) => e.applicationId));
    const events = [
      ...rowsOf("statusEvents"),
      ...b.applications.filter((a) => !withHistory.has(a.id))
        .map((a) => ({ applicationId: id(a.id), fromStatus: null, toStatus: a.status, changedAt: a.statusUpdatedAt })),
    ];
    await add(tx, "status_events", events);

    await put(tx, "interview_rounds", rowsOf("interviewRounds"));
    await tx.execute(sql`delete from activities where ${MINE}`);
    await add(tx, "activities", rowsOf("activities"));
    if (b.contacts) await put(tx, "contacts", rowsOf("contacts"));
    if (b.referrals) await put(tx, "referrals", rowsOf("referrals"));
    if (b.openings) await put(tx, "openings", rowsOf("openings").map((o) => ({ ...o, facts: o.description ? readJob(o.title as string, o.description as string) : null })));
    if (b.dailyTasks) await put(tx, "daily_tasks", rowsOf("dailyTasks"));
    if (b.dailyTaskLogs) {
      await tx.execute(sql`delete from daily_task_logs where ${MINE}`);
      await add(tx, "daily_task_logs", rowsOf("dailyTaskLogs"));
    }
    if (b.resumeSuggestions) await put(tx, "resume_suggestions", rowsOf("resumeSuggestions"));

    // Reminder keys have ids in them.
    const states = new Map(b.notificationStates.map((s) => [s.key.replace(UUID_RE, (m) => ids.get(m.toLowerCase()) ?? m), s]));
    await tx.execute(sql`delete from notification_states where ${MINE}`);
    await add(tx, "notification_states", [...states].map(([key, s]) => ({ ...s, key })));

    if (b.experiments) {
      await tx.execute(sql`delete from experiments where ${MINE}`);
      for (const e of b.experiments) {
        const made = await tx.execute<{ id: string }>(sql`
          insert into experiments (name, target, status, started_on, ended_on, conclusion, created_at)
          values (${e.name}, ${e.target}, ${e.status}, ${e.startedOn}, ${e.endedOn}, ${e.conclusion}, ${e.createdAt}) returning id`);
        for (const [i, g] of e.groups.entries()) {
          const arm = await tx.execute<{ id: string }>(sql`
            insert into experiment_arms (experiment_id, label, details, position) values (${made.rows[0].id}, ${g.label}, ${g.details}, ${i}) returning id`);
          await add(tx, "experiment_applications", g.applicationIds.map((a) => ({ applicationId: id(a), armId: arm.rows[0].id })));
        }
      }
    }

    // A backup taken before the profile was filled in (null) clears it, like every other table.
    if (b.candidateProfile) {
      const cp = b.candidateProfile;
      await tx.insert(candidateProfiles).values({ userId, ...cp, updatedAt: new Date() })
        .onConflictDoUpdate({ target: candidateProfiles.userId, set: { ...cp, updatedAt: new Date() } });
    } else if (b.candidateProfile === null) {
      await tx.execute(sql`delete from candidate_profiles where ${MINE}`);
    }
    await syncReferPageLinks(tx);

    await restoreSalary(tx, b, id);
    if (b.visibilityCounts) {
      await tx.execute(sql`delete from visibility_counts where ${MINE}`);
      await add(tx, "visibility_counts", rowsOf("visibilityCounts"), () => sql`on conflict do nothing`);
    }
    if (b.linkedinPosts) {
      await tx.execute(sql`delete from linkedin_posts where ${MINE}`);
      await add(tx, "linkedin_posts", rowsOf("linkedinPosts"), () => sql`on conflict do nothing`);
    }
    // Changed where they are, so that a draft keeps its picture.
    if (b.linkedinDrafts) await put(tx, "linkedin_drafts", rowsOf("linkedinDrafts"));
    if (b.linkedinReports) {
      await tx.execute(sql`delete from linkedin_reports where ${MINE}`);
      await add(tx, "linkedin_reports", rowsOf("linkedinReports"), () => sql`on conflict do nothing`);
    }

    const st = b.settings;
    await tx.update(users).set({
      timezone: st.timezone, track: st.track, weeklyActivityGoal: st.weeklyActivityGoal,
      monthlyActivityGoal: st.monthlyActivityGoal, weeklyApplicationGoal: st.weeklyApplicationGoal,
      weeklyPortalGoal: st.weeklyPortalGoal, weeklyRecruiterGoal: st.weeklyRecruiterGoal,
      weeklyAssessmentGoal: st.weeklyAssessmentGoal, weeklyPrepGoal: st.weeklyPrepGoal,
      countedActivityTypes: st.countedActivityTypes, ...(st.reminders ? reminderColumns(st.reminders) : {}),
      referralIntro: st.referralIntro, referralPitch: st.referralPitch,
    }).where(eq(users.id, userId));

    // A small file comes in one piece, PDFs included.
    if (b.resumePdfs) {
      const pdfs = b.resumePdfs, inFile = missingPdfs.filter((m) => Object.hasOwn(pdfs, m.pdf));
      await savePdfs(tx, inFile.map((m) => ({ ids: [m.id], data: pdfs[m.pdf] })));
      const empty = new Set(await withoutPdf(tx, inFile.map((m) => m.id)));
      missingPdfs = missingPdfs.filter((m) => empty.has(m.id) || !inFile.includes(m));
    }
    if (full) await syncPdfSizes(tx);

    return {
      restored: {
        applications: b.applications.length, interviewRounds: b.interviewRounds.length, activities: b.activities.length,
        portals: b.portals.length, resumeVersions: b.resumeVersions.length, statusEvents: events.length, notificationStates: states.size,
      },
      missingPdfs,
    };
  });
}

/** `put` for tables whose names are unique: two rows may have swapped names since, so the names are cleared first. */
async function replaceNamed(tx: Tx, table: "portals" | "resume_versions", rows: Row[]) {
  await tx.execute(sql`delete from ${sql.identifier(table)} where ${MINE} and id <> all(${uuids(rows)})`);
  await tx.execute(sql`update ${sql.identifier(table)} set name = id::text where ${MINE}`);
  await put(tx, table, rows);
}

// ---------------------------------------------------------------- resume PDFs

/** Which of these resumes have a file without a PDF. */
const withoutPdf = async (tx: Tx, ids: string[]) => (await tx.execute<{ id: string }>(sql`
  select resume_version_id as id from resume_files where resume_version_id = any(${sql.param(ids)}::uuid[]) and pdf is null`)).rows.map((r) => r.id);

/** Fills in PDFs for resumes that are waiting for one; anything that isn't a PDF is passed over. */
async function savePdfs(tx: Tx, parts: PdfPart[]) {
  for (const { ids, data } of parts) {
    const pdf = Buffer.from(data, "base64");
    if (!isPdf(pdf) || pdf.length > MAX_PDF_BYTES) continue;
    await tx.execute(sql`update resume_files set pdf = ${pdf} where resume_version_id = any(${sql.param(ids)}::uuid[]) and pdf is null`);
  }
}

const syncPdfSizes = (tx: Tx) => tx.execute(sql`
  update resume_versions v set pdf_size = s.size
  from (select x.id, octet_length(f.pdf) as size from resume_versions x left join resume_files f on f.resume_version_id = x.id) s
  where s.id = v.id and v.pdf_size is distinct from s.size`);

/** The rest of a restore: PDFs for the resumes that restoreBackup reported. Returns the ones still without theirs. */
export async function addBackupPdfs(userId: string, parts: PdfPart[]) {
  return withUser(userId, async (tx) => {
    await savePdfs(tx, parts);
    await syncPdfSizes(tx);
    return withoutPdf(tx, parts.flatMap((p) => p.ids));
  });
}
