import { authed, fromAction, readJson } from "@/lib/api";
import { logTaskAction } from "@/lib/daily-tasks-actions";

/** Sets how many were done on a day: `{ day, count, note? }`. Leaving the note out keeps the one saved. */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return authed(req, async () => {
    const { day, count, note } = await readJson(req);
    return fromAction(await logTaskAction(id, String(day ?? ""), Number(count), note === undefined ? undefined : note === null ? null : String(note)));
  });
}
