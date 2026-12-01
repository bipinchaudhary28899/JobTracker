import { authed, fromAction, json, readJson, toFormData } from "@/lib/api";
import { saveApplication } from "@/lib/actions";
import { listApplications } from "@/lib/data";

export async function GET(req: Request) {
  return authed(req, async (userId) => json({ applications: await listApplications(userId) }));
}

export async function POST(req: Request) {
  return authed(req, async () => {
    const body = await readJson(req);
    return fromAction(await saveApplication(null, toFormData({ status: "applied", ...body })));
  });
}
