import { eq } from "drizzle-orm";
import { withUser } from "@/db";
import { applications } from "@/db/schema";
import { authed, fromAction, json, readJson, toFormData } from "@/lib/api";
import { deleteApplication, saveApplication, updateApplicationStatus } from "@/lib/actions";
import { getApplicationDetail, listApplications } from "@/lib/data";

type Ctx = { params: Promise<{ id: string }> };

const EDITABLE = [
  "company", "title", "roleCategory", "jobLevel", "status", "dateApplied", "portalId", "resumeVersionId", "location",
  "workMode", "employmentType", "jobUrl", "companyWebsite", "salaryMinLpa", "salaryMaxLpa", "experienceMin",
  "experienceMax", "techStack", "recruiterName", "recruiterEmail", "recruiterLinkedin", "nextFollowUp", "notes",
  "description",
] as const;

export async function GET(req: Request, { params }: Ctx) {
  const { id } = await params;
  return authed(req, async (userId) => {
    const app = (await listApplications(userId)).find((a) => a.id === id);
    if (!app) return json({ error: "Not found" }, 404);
    return json({ application: app, ...(await getApplicationDetail(userId, id)) });
  });
}

/**
 * Partial update: send only the fields to change; `null` clears a field
 * (e.g. `{ nextFollowUp: "2026-12-05" }` or `{ nextFollowUp: null }`).
 * `{ status }` alone runs the quick status change (same side effects as the web board).
 */
export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  return authed(req, async (userId) => {
    const body = await readJson(req);
    if (Object.keys(body).length === 1 && typeof body.status === "string")
      return fromAction(await updateApplicationStatus(id, body.status));
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Not found" }, 404);
    const [current] = await withUser(userId, (tx) => tx.select().from(applications).where(eq(applications.id, id)));
    if (!current) return json({ error: "Not found" }, 404);
    const merged: Record<string, unknown> = {};
    for (const k of EDITABLE) {
      const v = k in body ? body[k] : current[k];
      merged[k] = v === null ? "" : v;
    }
    if ("experimentGroupId" in body) merged.experimentGroupId = body.experimentGroupId ?? "";
    return fromAction(await saveApplication(id, toFormData(merged)));
  });
}

export async function DELETE(req: Request, { params }: Ctx) {
  const { id } = await params;
  return authed(req, async () => fromAction(await deleteApplication(id)));
}
