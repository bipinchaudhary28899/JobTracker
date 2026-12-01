import { authed, fromAction, json, readJson, toFormData } from "@/lib/api";
import { logActivity } from "@/lib/actions";
import { listActivities } from "@/lib/data";

export async function GET(req: Request) {
  return authed(req, async (userId) => json(await listActivities(userId, 200)));
}

export async function POST(req: Request) {
  return authed(req, async () => fromAction(await logActivity(toFormData(await readJson(req)))));
}
