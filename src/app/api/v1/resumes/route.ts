import { authed, json } from "@/lib/api";
import { listResumes } from "@/lib/resumes";

/**
 * Company resumes, newest first. Upload with a multipart POST to /api/resumes and fetch a PDF from
 * /api/resumes/{id}/pdf (both accept the same Bearer token).
 */
export async function GET(req: Request) {
  return authed(req, async (userId) => {
    const rows = await listResumes(userId);
    return json({
      resumes: rows.map((r) => ({
        id: r.id, name: r.name, company: r.company, role: r.role, overleafUrl: r.overleafUrl, hasPdf: !!r.pdfSize,
        hasTex: r.hasTex, applications: r.applications, updatedAt: r.updatedAt, sizeKb: r.pdfSize ? Math.round(r.pdfSize / 1024) : null,
      })),
    });
  });
}
