import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { withUser, type Tx } from "@/db";
import { applications, resumeFiles, resumeRevisions, resumeVersions } from "@/db/schema";
import type { ChangeNote } from "@/lib/resume-diff";

// Resumes, typically one per target company ("bipin_resume_4yrs_{company}"), each with its PDF
// and the LaTeX source it was built from (migration 014). A resume can be linked to the
// applications it was sent with (applications.resume_version_id).

export const MAX_PDF_BYTES = 5 * 1024 * 1024;

/** "bipin_resume_4yrs_{company}" with the company reduced to a safe file-name slug. */
export const resumeNameFor = (prefix: string, company: string) =>
  `${prefix}_${company.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")}`.slice(0, 120);

export const SaveResumeSchema = z.object({
  name: z.string().trim().min(1, "Give the resume a name.").max(120).regex(/^[\w.\- ]+$/, "Use letters, numbers, spaces, dots, dashes or underscores."),
  company: z.string().trim().max(200).optional(),
  role: z.string().trim().max(200).optional(),
  focus: z.string().trim().max(500).optional(),
  overleafUrl: z.url().max(500).refine((u) => /^https:\/\/(www\.)?overleaf\.com\//.test(u), "Use an overleaf.com link.").optional(),
  texSource: z.string().max(300000).optional(),
  applicationId: z.uuid().optional(),
  /** Why the text changed, kept with the new version. */
  reason: z.string().trim().max(1000).optional(),
});
export type SaveResumeInput = z.infer<typeof SaveResumeSchema>;

export type NewRevision = {
  texSource: string; source: "upload" | "agent" | "optimizer" | "restore"; reason?: string | null; madeFor?: string | null;
  applicationId?: string | null; changes?: ChangeNote[];
};

/** Keeps a text as the resume's next version. Nothing is added when it's the same as the newest one. */
export async function addRevision(tx: Tx, resumeId: string, r: NewRevision) {
  // One writer at a time per resume, so two saves can't take the same number.
  await tx.execute(sql`select id from resume_versions where id = ${resumeId} for update`);
  const [last] = await tx.select({ number: resumeRevisions.number, texSource: resumeRevisions.texSource }).from(resumeRevisions)
    .where(eq(resumeRevisions.resumeVersionId, resumeId)).orderBy(desc(resumeRevisions.number)).limit(1);
  if (last?.texSource === r.texSource) return { number: last.number, added: false };
  const number = (last?.number ?? 0) + 1;
  await tx.insert(resumeRevisions).values({
    resumeVersionId: resumeId, number, texSource: r.texSource, source: r.source, reason: r.reason || null,
    madeFor: r.madeFor?.slice(0, 400) || null, applicationId: r.applicationId ?? null, changes: r.changes ?? [],
  });
  return { number, added: true };
}

export const isPdf = (b: Buffer) => b.length > 4 && b.subarray(0, 5).toString("latin1") === "%PDF-";

/** Creates or updates a resume by name. `pdf` replaces the stored PDF when given. */
export async function saveResume(userId: string, input: SaveResumeInput, pdf?: Buffer | null, source: "upload" | "agent" = "upload") {
  const v = SaveResumeSchema.parse(input);
  if (pdf) {
    if (pdf.length > MAX_PDF_BYTES) throw new Error("The PDF is larger than 5 MB.");
    if (!isPdf(pdf)) throw new Error("That file isn't a PDF.");
  }
  return withUser(userId, async (tx) => {
    const meta = {
      company: v.company ?? null, role: v.role ?? null, focus: v.focus ?? null, overleafUrl: v.overleafUrl ?? null,
      updatedAt: new Date(),
      ...(pdf ? { pdfSize: pdf.length } : {}),
      ...(v.texSource !== undefined ? { hasTex: v.texSource.length > 0 } : {}),
    };
    const [row] = await tx.insert(resumeVersions).values({ userId, name: v.name, ...meta })
      .onConflictDoUpdate({ target: [resumeVersions.userId, resumeVersions.name], set: Object.fromEntries(Object.entries(meta).filter(([, x]) => x !== null)) })
      .returning({ id: resumeVersions.id });
    if (pdf || v.texSource !== undefined) {
      await tx.execute(sql`
        insert into resume_files (resume_version_id, user_id, pdf, tex_source, updated_at)
        values (${row.id}, app_user_id(), ${pdf ?? null}, ${v.texSource ?? null}, now())
        on conflict (resume_version_id) do update set
          pdf = coalesce(excluded.pdf, resume_files.pdf),
          tex_source = coalesce(excluded.tex_source, resume_files.tex_source),
          updated_at = now()`);
    }
    if (v.texSource) await addRevision(tx, row.id, { texSource: v.texSource, source, reason: v.reason, madeFor: [v.role, v.company].filter(Boolean).join(" at ") });
    // A new PDF was made from the newest text.
    if (pdf) await tx.execute(sql`
      update resume_files set pdf_revision = (select max(number) from resume_revisions where resume_version_id = ${row.id})
      where resume_version_id = ${row.id}`);
    if (v.applicationId) {
      const r = await tx.update(applications).set({ resumeVersionId: row.id }).where(eq(applications.id, v.applicationId)).returning({ id: applications.id });
      if (!r.length) throw new Error("No application with that id.");
    }
    return row.id;
  });
}

export async function listResumes(userId: string) {
  return withUser(userId, async (tx) => {
    const rows = await tx.select({
      id: resumeVersions.id, name: resumeVersions.name, company: resumeVersions.company, role: resumeVersions.role,
      focus: resumeVersions.focus, overleafUrl: resumeVersions.overleafUrl, pdfSize: resumeVersions.pdfSize,
      hasTex: resumeVersions.hasTex, updatedAt: resumeVersions.updatedAt, createdAt: resumeVersions.createdAt,
    }).from(resumeVersions).orderBy(desc(resumeVersions.updatedAt));
    const used = await tx.execute<{ id: string; n: number }>(sql`
      select resume_version_id as id, count(*)::int as n from applications where resume_version_id is not null group by 1`);
    const uses = Object.fromEntries(used.rows.map((u) => [u.id, u.n]));
    return rows.map((r) => ({ ...r, applications: uses[r.id] ?? 0 }));
  });
}

export async function getResumePdf(userId: string, id: string) {
  const r = await withUser(userId, (tx) =>
    tx.execute<{ name: string; pdf: Buffer | null }>(sql`
      select v.name, f.pdf from resume_versions v left join resume_files f on f.resume_version_id = v.id where v.id = ${id}`),
  );
  const row = r.rows[0];
  return row?.pdf ? { name: row.name, pdf: Buffer.from(row.pdf) } : null;
}

export async function getResumeSource(userId: string, id: string) {
  const [row] = await withUser(userId, (tx) =>
    tx.select({ name: resumeVersions.name, company: resumeVersions.company, role: resumeVersions.role, overleafUrl: resumeVersions.overleafUrl, texSource: resumeFiles.texSource })
      .from(resumeVersions).leftJoin(resumeFiles, eq(resumeFiles.resumeVersionId, resumeVersions.id)).where(eq(resumeVersions.id, id)),
  );
  return row ?? null;
}

export async function findResume(userId: string, by: { id?: string; name?: string }) {
  const [row] = await withUser(userId, (tx) =>
    tx.select({ id: resumeVersions.id }).from(resumeVersions)
      .where(by.id ? eq(resumeVersions.id, by.id) : and(eq(resumeVersions.name, by.name ?? ""))),
  );
  return row?.id ?? null;
}
