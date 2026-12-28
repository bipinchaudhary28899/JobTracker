// Backup files: what's shown before a restore, and how the PDFs are sent. A copy of the same parts of
// src/lib/backup-schema.ts and src/lib/backup-client.ts in the web app (test/backup.test.ts checks they stay the same).

export type Pdfs = Record<string, string>;
/** A resume that doesn't have the backup's PDF yet, by the PDF's name in the file. */
export type MissingPdf = { id: string; pdf: string };
/** One PDF on its way to the server, for every resume that has it. */
export type PdfPart = { ids: string[]; data: string };
export type BackupSummary = { exportedAt: string; account: string | null; own: boolean; counts: { label: string; n: number }[]; kept: string[] };

const COUNTS = {
  applications: "Applications", interviewRounds: "Interview rounds", activities: "Activities", portals: "Portals", resumeVersions: "Resumes",
  contacts: "Contacts", referrals: "Referrals", openings: "Job openings", dailyTasks: "Daily tasks",
};
/** What older files don't have. A restore leaves these as they are. */
const LATER = {
  candidateProfile: "profile", salaryTalks: "salary notes", experiments: "experiments", visibilityCounts: "LinkedIn and Naukri numbers",
  resumeRevisions: "resume files", contacts: "contacts", referrals: "referrals", openings: "job openings", dailyTasks: "daily tasks",
  linkedinPosts: "LinkedIn posts",
};

/** These hang on the applications, and all of those are replaced by another account's file. */
const WITH_APPLICATIONS = ["salaryTalks", "experiments"];

/** What's shown before a restore into the account with this email, or null if it isn't a backup. The server checks the whole file. */
export function backupSummary(data: unknown, email: string): BackupSummary | null {
  const b = (data ?? {}) as Record<string, unknown>;
  if (b.app !== "jobtracker" || typeof b.exportedAt !== "string" || !Array.isArray(b.applications)) return null;
  const from = (b.account as { email?: unknown } | undefined)?.email;
  const account = typeof from === "string" ? from : null;
  const own = account?.toLowerCase() === email.toLowerCase();
  return {
    exportedAt: b.exportedAt,
    account,
    own,
    counts: Object.entries(COUNTS).flatMap(([section, label]) => {
      const rows = b[section];
      return Array.isArray(rows) ? [{ label, n: rows.length }] : [];
    }),
    kept: Object.entries(LATER).flatMap(([section, name]) => (b[section] === undefined && (own || !WITH_APPLICATIONS.includes(section)) ? [name] : [])),
  };
}

/** Splits the PDFs over requests of about 3 MB. Resumes with the same PDF share it. Ones the file doesn't have are left out. */
export function pdfParts(missing: MissingPdf[], pdfs: Pdfs, max = 3_000_000): PdfPart[][] {
  const ids = new Map<string, string[]>();
  for (const m of missing) if (Object.hasOwn(pdfs, m.pdf)) ids.set(m.pdf, [...(ids.get(m.pdf) ?? []), m.id]);
  const parts: PdfPart[][] = [];
  let size = Infinity;
  for (const [pdf, own] of ids) {
    const data = pdfs[pdf];
    if (size + data.length > max) { parts.push([]); size = 0; }
    parts[parts.length - 1].push({ ids: own, data });
    size += data.length;
  }
  return parts;
}

export type PutPdfs = (pdfs: PdfPart[]) => Promise<{ ok?: boolean; missing?: string[] }>;

/** Sends the PDFs, until one request can't reach the server. Returns the resumes that still don't have theirs, to try again. */
export async function sendPdfs(missing: MissingPdf[], pdfs: Pdfs, onProgress: (done: number) => void, put: PutPdfs) {
  const waiting = new Set(missing.map((m) => m.id));
  for (const part of pdfParts(missing, pdfs)) {
    const answer = await put(part).catch(() => null);
    if (!answer) break;
    if (!answer.ok) continue;
    for (const id of part.flatMap((p) => p.ids)) if (!answer.missing?.includes(id)) waiting.delete(id);
    onProgress(missing.length - waiting.size);
  }
  return missing.filter((m) => waiting.has(m.id));
}
