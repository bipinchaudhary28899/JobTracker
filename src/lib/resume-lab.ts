import "server-only";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { withUser, type Tx } from "@/db";
import { applications, candidateProfiles, resumeRevisions, resumeSuggestions, resumeVersions } from "@/db/schema";
import { SUBMITTED } from "@/lib/constants";
import { diffResumes, type ChangeNote, type ResumeDiff } from "@/lib/resume-diff";
import { checkEdit, factsFrom, unsupported, type Fact } from "@/lib/resume-grounding";
import { compareWithJob, readJob, type Comparison } from "@/lib/resume-match";
import { applyEdit, parseResume, sameText, withoutBold } from "@/lib/resume-text";
import { addRevision } from "@/lib/resumes";
import { STAGE_EVENTS } from "@/lib/stage-events";

// The Resumes page: match a resume to a job, keep every version, and see which one got callbacks.
// Every query runs inside withUser(), so row-level security keeps each student to their own rows.

const CALLBACK = ["recruiter_contacted", "online_assessment", "interview_scheduled", "interview_completed", "offer"];
const inList = (keys: readonly string[]) => sql.join(keys.map((k) => sql`${k}`), sql`, `);
export const MAX_JOB_TEXT = 20000;

type Latest = { id: string; name: string; company: string | null; number: number; revisionId: string; hash: string; tex: string };

/** The newest text of every resume that has one. */
async function latestTexts(tx: Tx): Promise<Latest[]> {
  return (await tx.execute<Latest>(sql`
    select distinct on (r.resume_version_id) v.id, v.name, v.company, r.number, r.id as "revisionId", r.text_hash as hash, r.tex_source as tex
    from resume_revisions r join resume_versions v on v.id = r.resume_version_id
    order by r.resume_version_id, r.number desc`)).rows;
}

const isBase = (name: string) => /(^|[\s_.-])(base|master)$/i.test(name);

/**
 * What may be said about the student: their profile and their base resume. Without a resume called
 * "base", the first version of each resume counts, so a later edit can never become its own proof.
 */
async function loadFacts(tx: Tx): Promise<{ facts: Fact[]; years: number | null; base: string | null }> {
  const [p] = await tx.select().from(candidateProfiles);
  const rows = (await tx.execute<{ name: string; tex: string }>(sql`
    select v.name, r.tex_source as tex from resume_revisions r join resume_versions v on v.id = r.resume_version_id
    where v.name ~* '(^|[ _.-])(base|master)$'
      and r.number = (select max(number) from resume_revisions x where x.resume_version_id = v.id)`)).rows;
  const trusted = rows.length ? rows : (await tx.execute<{ name: string; tex: string }>(sql`
    select distinct on (r.text_hash) v.name, r.tex_source as tex from resume_revisions r join resume_versions v on v.id = r.resume_version_id
    where r.number = 1 order by r.text_hash, r.created_at limit 20`)).rows;
  const years = p?.experienceYears ?? null;
  return {
    facts: factsFrom({ skills: p?.skills ?? [], headline: p?.headline ?? null, about: p?.about ?? null, currentTitle: p?.currentTitle, experienceYears: years }, trusted.map((r) => ({ name: r.name, parsed: parseResume(r.tex) }))),
    years, base: rows[0]?.name ?? null,
  };
}
const factText = (facts: Fact[]) => facts.map((f) => f.text).join("\n");

/** Numbers, skills, names and claims in a resume that the profile and base resume don't contain. */
export async function unbackedClaims(userId: string, tex: string) {
  const { facts } = await withUser(userId, loadFacts);
  const known = factText(facts);
  return parseResume(tex).lines.map((l) => ({ line: l.text, notFound: unsupported(l.text, known) })).filter((x) => x.notFound.length);
}

export async function getResumeLab(userId: string) {
  return withUser(userId, async (tx) => {
    const resumes = (await tx.execute<{
      id: string; name: string; company: string | null; role: string | null; overleafUrl: string | null; hash: string; number: number;
      hasPdf: boolean; pdfRevision: number | null; pending: number; updated: string;
    }>(sql`
      select v.id, v.name, v.company, v.role, v.overleaf_url as "overleafUrl", r.text_hash as hash, r.number,
             coalesce(v.pdf_size, 0) > 0 as "hasPdf", f.pdf_revision as "pdfRevision",
             (select count(*)::int from resume_suggestions s where s.resume_version_id = v.id and s.status = 'pending') as pending,
             to_char(r.created_at at time zone (select timezone from users where id = ${userId}), 'YYYY-MM-DD') as updated
      from resume_versions v
      join lateral (select * from resume_revisions x where x.resume_version_id = v.id order by x.number desc limit 1) r on true
      left join resume_files f on f.resume_version_id = v.id
      order by v.name`)).rows;
    const withoutText = (await tx.execute<{ n: number }>(sql`
      select count(*)::int as n from resume_versions v where not exists (select 1 from resume_revisions r where r.resume_version_id = v.id)`)).rows[0].n;
    const allResumes = await tx.select({ id: resumeVersions.id, name: resumeVersions.name }).from(resumeVersions).orderBy(asc(resumeVersions.name));
    const jobs = (await tx.execute<{ id: string; company: string; title: string }>(sql`
      select id, company, title from applications where length(coalesce(description, '')) >= 200 order by coalesce(date_applied, created_at::date) desc limit 200`)).rows;
    const sent = (await tx.execute<SentRow>(sql`
      with ever as (
        select application_id, bool_or(to_status in (${inList(CALLBACK)})) as callback,
               min(changed_at) filter (where to_status in (${inList(CALLBACK)})) as called_at,
               bool_or(to_status in ('interview_scheduled', 'interview_completed', 'offer')) as interview,
               bool_or(to_status = 'offer') as offer
        from ${STAGE_EVENTS} group by application_id
      )
      select a.id, a.company, a.title, to_char(a.date_applied, 'YYYY-MM-DD') as applied, a.resume_version_id as "resumeId", v.name as resume,
             r.id as "revisionId", r.number, r.text_hash as hash, coalesce(e.callback, false) as callback,
             to_char(e.called_at at time zone (select timezone from users where id = ${userId}), 'YYYY-MM-DD') as "calledOn",
             case when e.offer then 'Offer' when e.interview then 'Interview' when e.callback then 'Recruiter reply or test' end as reached
      from applications a
      left join ever e on e.application_id = a.id
      left join resume_versions v on v.id = a.resume_version_id
      left join resume_revisions r on r.id = a.resume_revision_id
      where a.status in (${inList(SUBMITTED)}) and (a.status <> 'withdrawn' or coalesce(e.callback, false))
      order by e.called_at desc nulls last, a.date_applied desc nulls last`)).rows;

    // Resumes under different names often hold the same text; they are one resume for every purpose here.
    const byText = new Map<string, { hash: string; resumes: string[]; sent: number; callbacks: number; interviews: number }>();
    const text = (hash: string) => byText.get(hash) ?? byText.set(hash, { hash, resumes: [], sent: 0, callbacks: 0, interviews: 0 }).get(hash)!;
    for (const r of resumes) text(r.hash).resumes.push(r.name);
    let unknown = 0, unknownVersion = 0;
    for (const s of sent) {
      if (!s.hash) { if (s.resumeId) unknownVersion++; else unknown++; continue; }
      const t = text(s.hash);
      if (!t.resumes.length && s.resume) t.resumes.push(`${s.resume}, version ${s.number}`);
      t.sent++;
      if (s.callback) t.callbacks++;
      if (s.reached === "Interview" || s.reached === "Offer") t.interviews++;
    }
    const texts = [...byText.values()].sort((a, b) => b.sent - a.sent || b.resumes.length - a.resumes.length);
    return { resumes, withoutText, allResumes, jobs, texts, callbacks: sent.filter((s) => s.callback), totals: { sent: sent.length, unknown, unknownVersion } };
  });
}
type SentRow = {
  id: string; company: string; title: string; applied: string | null; resumeId: string | null; resume: string | null; revisionId: string | null;
  number: number | null; hash: string | null; callback: boolean; calledOn: string | null; reached: string | null;
};
export type ResumeLab = Awaited<ReturnType<typeof getResumeLab>>;

export type JobInput = { resumeId: string | null; jobText?: string; applicationId?: string | null };
export type PendingSuggestion = { id: string; where: string; before: string; after: string; reason: string; evidence: { source: string; quote: string }[]; by: string | null; newWords: string[]; stale: boolean };
export type JobCheck = Comparison & {
  resume: { id: string; name: string; number: number; sameText: number };
  /** Other texts, when the best one was picked. */
  tried: { name: string; met: number; total: number }[];
  pending: PendingSuggestion[];
  baseName: string | null;
};

async function jobOf(tx: Tx, input: JobInput) {
  const [app] = input.applicationId
    ? await tx.select({ id: applications.id, company: applications.company, title: applications.title, description: applications.description }).from(applications).where(eq(applications.id, input.applicationId))
    : [];
  if (input.applicationId && !app) throw new Error("That application wasn't found.");
  const text = (input.jobText?.trim() || app?.description || "").slice(0, MAX_JOB_TEXT);
  if (text.length < 80) throw new Error("Paste the whole job description, at least a few lines.");
  return { app: app ?? null, text, madeFor: app ? `${app.title} at ${app.company}` : null };
}

async function pendingFor(tx: Tx, resumeId: string, tex: string, facts: Fact[]): Promise<PendingSuggestion[]> {
  const rows = await tx.select().from(resumeSuggestions).where(and(eq(resumeSuggestions.resumeVersionId, resumeId), eq(resumeSuggestions.status, "pending"))).orderBy(asc(resumeSuggestions.createdAt)).limit(50);
  const { lines } = parseResume(tex);
  return rows.map((s) => {
    const line = lines.find((l) => sameText(l.text, s.beforeText));
    return {
      id: s.id, where: line ? line.entry ?? line.label ?? line.section : "", before: s.beforeText, after: s.afterText, reason: s.reason, evidence: s.evidence, by: s.proposedBy,
      stale: !line, newWords: line ? checkEdit(line, s.afterText, s.evidence.map((e) => e.quote), facts).newWords : [],
    };
  });
}

async function check(tx: Tx, input: JobInput) {
  const job = await jobOf(tx, input);
  const texts = await latestTexts(tx);
  if (!texts.length) throw new Error("No resume with LaTeX source yet. Add one in Profile, Resumes.");
  const { facts, years, base } = await loadFacts(tx);
  const read = readJob(job.text);
  if (!read.requirements.length) throw new Error("No skills were recognised in that text. Paste the full job description, with its requirements.");

  const compare = (t: Latest) => ({ t, c: compareWithJob(read, parseResume(t.tex), facts, years) });
  let picked: ReturnType<typeof compare>;
  let tried: JobCheck["tried"] = [];
  if (input.resumeId) {
    const t = texts.find((x) => x.id === input.resumeId);
    if (!t) throw new Error("That resume has no LaTeX source to compare.");
    picked = compare(t);
  } else {
    const one = new Map<string, Latest>();
    for (const t of [...texts].sort((a, b) => Number(isBase(b.name)) - Number(isBase(a.name)) || a.name.localeCompare(b.name))) if (!one.has(t.hash)) one.set(t.hash, t);
    // Named in a job line beats named in a list, once the must-haves are level.
    const proven = (c: Comparison) => c.matches.filter((m) => m.state === "shown").length;
    const ranked = [...one.values()].map(compare).sort((a, b) => b.c.must.met - a.c.must.met || b.c.nice.met - a.c.nice.met || proven(b.c) - proven(a.c) || a.c.suggestions.length - b.c.suggestions.length);
    picked = ranked[0];
    tried = ranked.slice(0, 6).map((r) => ({ name: r.t.name, met: r.c.must.met, total: r.c.must.total }));
  }
  return { job, texts, facts, base, tried, ...picked };
}

export async function checkResumeAgainstJob(userId: string, input: JobInput & { keepDescription?: boolean }): Promise<JobCheck> {
  return withUser(userId, async (tx) => {
    const r = await check(tx, input);
    if (input.keepDescription && r.job.app && !r.job.app.description) await tx.update(applications).set({ description: r.job.text }).where(eq(applications.id, r.job.app.id));
    return {
      ...r.c, tried: r.tried, baseName: r.base,
      resume: { id: r.t.id, name: r.t.name, number: r.t.number, sameText: r.texts.filter((x) => x.hash === r.t.hash).length },
      pending: await pendingFor(tx, r.t.id, r.t.tex, r.facts),
    };
  });
}

export type PlanInput = JobInput & {
  resumeId: string;
  /** Ids of the built-in suggestions, and of a connected AI's suggestions. */
  picks: string[];
  pendingIds: string[];
  /** The version the student was looking at. */
  number: number;
};

/**
 * Works out the edited text. Only ids come from the browser: the built-in suggestions are worked out
 * again here and the AI's are read from the database and checked once more.
 */
async function plan(tx: Tx, input: PlanInput) {
  const needsJob = input.picks.length > 0;
  const r = needsJob ? await check(tx, input) : null;
  const t = r?.t ?? (await latestTexts(tx)).find((x) => x.id === input.resumeId);
  if (!t) throw new Error("That resume wasn't found.");
  if (t.number !== input.number) throw new Error("This resume has a newer version now. Check the job again.");
  const facts = r?.facts ?? (await loadFacts(tx)).facts;
  const notes: ChangeNote[] = [];
  let tex = t.tex;

  const rows = input.pendingIds.length
    ? await tx.select().from(resumeSuggestions).where(and(eq(resumeSuggestions.resumeVersionId, t.id), eq(resumeSuggestions.status, "pending"), inArray(resumeSuggestions.id, input.pendingIds)))
    : [];
  if (rows.length !== new Set(input.pendingIds).size) throw new Error("One of those suggestions isn't waiting any more. Reload the page.");
  const chosen = r ? r.c.suggestions.filter((s) => input.picks.includes(s.id)) : [];
  if (chosen.length !== new Set(input.picks).size) throw new Error("One of those suggestions doesn't apply any more. Check the job again.");
  if (!rows.length && !chosen.length) throw new Error("Pick at least one suggestion.");

  // Moves first: they find lines by their old words, which rewording changes.
  const edits = [
    ...chosen.map((s) => ({ edit: s.edit, note: { before: s.before, after: s.after, reason: s.reason, evidence: s.evidence, by: "JobTracker" } })),
    ...rows.map((s) => ({ edit: { type: "replace" as const, before: s.beforeText, after: s.afterText }, note: { before: s.beforeText, after: withoutBold(s.afterText), reason: s.reason, evidence: s.evidence, by: s.proposedBy } })),
  ].sort((a, b) => Number(a.edit.type === "replace") - Number(b.edit.type === "replace"));
  const replaced = edits.filter((e) => e.edit.type === "replace").map((e) => e.note.before);
  if (replaced.some((b, i) => replaced.findIndex((x) => sameText(x, b)) !== i)) throw new Error("Two of those suggestions change the same line. Pick one of them.");
  for (const s of rows) {
    const line = parseResume(t.tex).lines.find((l) => sameText(l.text, s.beforeText));
    if (!line) throw new Error("The resume has changed since that suggestion was made. Dismiss it and ask for a new one.");
    const ok = checkEdit(line, s.afterText, s.evidence.map((e) => e.quote), facts);
    if (!ok.ok) throw new Error(`That suggestion no longer matches your profile. ${ok.problems[0]}`.slice(0, 280));
  }
  for (const e of edits) { tex = applyEdit(tex, e.edit); notes.push(e.note); }
  const madeFor = r?.job.madeFor ?? (input.applicationId ? (await tx.select({ t: applications.title, c: applications.company }).from(applications).where(eq(applications.id, input.applicationId))).map((a) => `${a.t} at ${a.c}`)[0] : null) ?? rows.find((s) => s.madeFor)?.madeFor ?? null;
  return { t, tex, notes, facts, rows, madeFor, applicationId: input.applicationId ?? rows.find((s) => s.applicationId)?.applicationId ?? null };
}

export async function previewEdits(userId: string, input: PlanInput): Promise<ResumeDiff> {
  return withUser(userId, async (tx) => {
    const p = await plan(tx, input);
    return diffResumes(p.t.tex, p.tex, p.notes, factText(p.facts));
  });
}

const slug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

/** Saves the chosen edits as the resume's next version, or as a new resume for `company`. */
export async function saveEdits(userId: string, input: PlanInput & { company?: string | null }) {
  return withUser(userId, async (tx) => {
    const p = await plan(tx, input);
    const company = input.company?.trim().slice(0, 200);
    let id = p.t.id, name = p.t.name;
    const reason = `${p.notes.length} ${p.notes.length === 1 ? "edit" : "edits"}${p.madeFor ? ` for ${p.madeFor}` : " for a job description"}`;
    if (company) {
      if (!slug(company)) throw new Error("Use a company name with letters or numbers.");
      const own = p.t.company ? `_${slug(p.t.company)}` : "";
      const stem = own && p.t.name.endsWith(own) ? p.t.name.slice(0, -own.length) : p.t.name.replace(/[\s_.-](base|master)$/i, "");
      name = `${stem}_${slug(company)}`.slice(0, 120);
      const [row] = await tx.insert(resumeVersions).values({ name, company, hasTex: true }).onConflictDoNothing().returning({ id: resumeVersions.id });
      if (!row) throw new Error(`You already have ${name}. Pick it from the list and edit that one.`);
      id = row.id;
      await addRevision(tx, id, { texSource: p.t.tex, source: "optimizer", reason: `Copied from ${p.t.name}, version ${p.t.number}` });
    }
    const { number } = await addRevision(tx, id, { texSource: p.tex, source: "optimizer", reason, madeFor: p.madeFor, applicationId: p.applicationId, changes: p.notes });
    await storeText(tx, id, p.tex);
    if (p.rows.length) await tx.update(resumeSuggestions).set({ status: "accepted", decidedAt: new Date() }).where(inArray(resumeSuggestions.id, p.rows.map((r) => r.id)));
    return { id, name, number };
  });
}

async function storeText(tx: Tx, id: string, tex: string) {
  await tx.execute(sql`
    insert into resume_files (resume_version_id, user_id, tex_source, updated_at) values (${id}, app_user_id(), ${tex}, now())
    on conflict (resume_version_id) do update set tex_source = excluded.tex_source, updated_at = now()`);
  await tx.update(resumeVersions).set({ hasTex: true, updatedAt: new Date() }).where(eq(resumeVersions.id, id));
}

export async function dismissSuggestion(userId: string, id: string) {
  await withUser(userId, (tx) => tx.update(resumeSuggestions).set({ status: "dismissed", decidedAt: new Date() }).where(and(eq(resumeSuggestions.id, id), eq(resumeSuggestions.status, "pending"))));
}

export async function resumeHistory(userId: string, resumeId: string) {
  return withUser(userId, async (tx) => {
    const [resume] = await tx.select({ id: resumeVersions.id, name: resumeVersions.name, overleafUrl: resumeVersions.overleafUrl }).from(resumeVersions).where(eq(resumeVersions.id, resumeId));
    if (!resume) return null;
    const versions = (await tx.execute<{ id: string; number: number; source: string; reason: string | null; madeFor: string | null; edits: number; on: string; sent: number; callbacks: number }>(sql`
      select r.id, r.number, r.source, r.reason, r.made_for as "madeFor", jsonb_array_length(r.changes) as edits,
             to_char(r.created_at at time zone (select timezone from users where id = ${userId}), 'YYYY-MM-DD') as "on",
             count(a.id) filter (where a.status in (${inList(SUBMITTED)}))::int as sent,
             count(a.id) filter (where exists (select 1 from ${STAGE_EVENTS} where stage_events.application_id = a.id and stage_events.to_status in (${inList(CALLBACK)})))::int as callbacks
      from resume_revisions r left join applications a on a.resume_revision_id = r.id
      where r.resume_version_id = ${resumeId} group by r.id order by r.number desc`)).rows;
    const { facts } = await loadFacts(tx);
    const [latest] = await tx.select({ tex: resumeRevisions.texSource }).from(resumeRevisions).where(eq(resumeRevisions.resumeVersionId, resumeId)).orderBy(desc(resumeRevisions.number)).limit(1);
    return { resume, versions, pending: latest ? await pendingFor(tx, resumeId, latest.tex, facts) : [] };
  });
}
export type ResumeHistory = NonNullable<Awaited<ReturnType<typeof resumeHistory>>>;

/** The page's data. Without a resume asked for: one with suggestions waiting, else one with several versions, else the first. */
export async function resumesPage(userId: string, opts: { resume?: string | null; versions?: boolean }) {
  const lab = await getResumeLab(userId);
  const id = lab.resumes.find((r) => r.id === opts.resume)?.id
    ?? lab.resumes.find((r) => r.pending)?.id ?? lab.resumes.find((r) => r.number > 1)?.id ?? lab.resumes[0]?.id;
  return { lab, history: opts.versions && id ? await resumeHistory(userId, id) : null };
}

/** One version of a resume: by its number, or the newest. */
export type VersionRef = { resumeId: string; number?: number };
async function revisionOf(tx: Tx, ref: VersionRef) {
  const [r] = await tx.select({ id: resumeRevisions.id, resumeId: resumeRevisions.resumeVersionId, number: resumeRevisions.number, tex: resumeRevisions.texSource, name: resumeVersions.name })
    .from(resumeRevisions).innerJoin(resumeVersions, eq(resumeVersions.id, resumeRevisions.resumeVersionId))
    .where(and(eq(resumeRevisions.resumeVersionId, ref.resumeId), ref.number ? eq(resumeRevisions.number, ref.number) : undefined)).orderBy(desc(resumeRevisions.number)).limit(1);
  if (!r) throw new Error("That version wasn't found.");
  return r;
}

export type VersionDiff = ResumeDiff & { from: { name: string; number: number }; to: { name: string; number: number }; reasons: { number: number; reason: string }[] };

export async function compareVersions(userId: string, from: VersionRef, to: VersionRef): Promise<VersionDiff> {
  return withUser(userId, async (tx) => {
    const [a, b] = [await revisionOf(tx, from), await revisionOf(tx, to)];
    const { facts } = await loadFacts(tx);
    // Between two versions of one resume, every step in between can explain a line.
    const between = a.resumeId === b.resumeId && b.number > a.number
      ? await tx.select().from(resumeRevisions).where(and(eq(resumeRevisions.resumeVersionId, b.resumeId), sql`number > ${a.number} and number <= ${b.number}`)).orderBy(asc(resumeRevisions.number))
      : a.resumeId === b.resumeId ? [] : await tx.select().from(resumeRevisions).where(eq(resumeRevisions.id, b.id));
    return {
      ...diffResumes(a.tex, b.tex, between.flatMap((r) => r.changes), factText(facts)),
      from: { name: a.name, number: a.number }, to: { name: b.name, number: b.number },
      reasons: between.filter((r) => r.reason).map((r) => ({ number: r.number, reason: r.reason! })),
    };
  });
}

export async function versionSource(userId: string, ref: VersionRef) {
  return withUser(userId, async (tx) => (await revisionOf(tx, ref)).tex);
}

/** Brings an old text back as a new version, so nothing in the history is lost. */
export async function restoreVersion(userId: string, ref: Required<VersionRef>) {
  return withUser(userId, async (tx) => {
    const r = await revisionOf(tx, ref);
    const { number, added } = await addRevision(tx, r.resumeId, { texSource: r.tex, source: "restore", reason: `Restored version ${r.number}` });
    if (added) await storeText(tx, r.resumeId, r.tex);
    return { number, added };
  });
}

/** Records which resume an application was sent with; a trigger picks the version of that day. */
export async function recordResumeSent(userId: string, applicationId: string, resumeId: string | null) {
  await withUser(userId, async (tx) => {
    const r = await tx.update(applications).set({ resumeVersionId: resumeId }).where(eq(applications.id, applicationId)).returning({ id: applications.id });
    if (!r.length) throw new Error("That application wasn't found.");
  });
}

export type ProposedEdit = { before: string; after: string; reason: string; evidence: string[] };

/** Checks an AI's edits against the profile and base resume; only those that pass are kept for the student. */
export async function proposeEdits(userId: string, resumeId: string, edits: ProposedEdit[], by: string, applicationId?: string | null) {
  return withUser(userId, async (tx) => {
    const t = await revisionOf(tx, { resumeId });
    const { facts } = await loadFacts(tx);
    const { lines } = parseResume(t.tex);
    const [app] = applicationId ? await tx.select({ t: applications.title, c: applications.company }).from(applications).where(eq(applications.id, applicationId)) : [];
    if (applicationId && !app) throw new Error("No application with that id.");
    const results: { before: string; saved: boolean; problems?: string[]; newWords?: string[] }[] = [];
    for (const e of edits) {
      const line = lines.find((l) => sameText(l.text, e.before));
      const after = e.after.trim();
      const fail = (...problems: string[]) => results.push({ before: e.before.slice(0, 160), saved: false, problems });
      if (!line) { fail("No line of the resume has exactly this text. Copy it from the lines in match_resume_to_job."); continue; }
      if (sameText(line.text, after)) { fail("This doesn't change the line."); continue; }
      const c = checkEdit(line, after, e.evidence, facts);
      if (!c.ok) { fail(...c.problems); continue; }
      // A newer proposal for the same line replaces the one still waiting.
      const waiting = await tx.select({ id: resumeSuggestions.id, before: resumeSuggestions.beforeText }).from(resumeSuggestions).where(and(eq(resumeSuggestions.resumeVersionId, resumeId), eq(resumeSuggestions.status, "pending")));
      const old = waiting.filter((w) => sameText(w.before, line.text)).map((w) => w.id);
      if (old.length) await tx.delete(resumeSuggestions).where(inArray(resumeSuggestions.id, old));
      await tx.insert(resumeSuggestions).values({
        resumeVersionId: resumeId, applicationId: applicationId ?? null, madeFor: app ? `${app.t} at ${app.c}`.slice(0, 400) : null,
        beforeText: line.text, afterText: after, reason: e.reason, evidence: c.evidence, proposedBy: by.slice(0, 100),
      });
      results.push({ before: line.text.slice(0, 160), saved: true, ...(c.newWords.length ? { newWords: c.newWords } : {}) });
    }
    return { resume: t.name, results };
  });
}

/** The lines and facts an AI needs to write edits that pass the checks. */
export async function materialFor(userId: string, resumeId: string) {
  return withUser(userId, async (tx) => {
    const t = await revisionOf(tx, { resumeId });
    const { facts } = await loadFacts(tx);
    return {
      lines: parseResume(t.tex).lines.map((l) => ({ kind: l.kind, about: l.entry ?? l.label ?? l.section, text: l.text })),
      facts: facts.map((f) => ({ source: f.source, text: f.text })),
    };
  });
}
