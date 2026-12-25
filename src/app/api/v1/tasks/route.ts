import { authed, fromAction, json, readJson } from "@/lib/api";
import { tasksFor } from "@/lib/daily-tasks";
import { saveTaskAction } from "@/lib/daily-tasks-actions";

/** The Daily Tasks page's data: each task with its progress on `?day=YYYY-MM-DD` (default, and at most, today). */
export async function GET(req: Request) {
  return authed(req, async (userId) => json(await tasksFor(userId, new URL(req.url).searchParams.get("day"))));
}

/** Adds a task: `{ title, details?, target?, unit?, cadence? }`. */
export async function POST(req: Request) {
  return authed(req, async () => fromAction(await saveTaskAction(null, await readJson(req))));
}
