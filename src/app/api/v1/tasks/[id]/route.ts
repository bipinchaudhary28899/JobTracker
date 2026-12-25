import { authed, fromAction, readJson } from "@/lib/api";
import { archiveTaskAction, moveTaskAction, saveTaskAction } from "@/lib/daily-tasks-actions";

type Ctx = { params: Promise<{ id: string }> };

/** Changes a task (only the fields sent), or moves it one place in the list with `{ move: "up" | "down" }`. */
export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  return authed(req, async () => {
    const { move, ...values } = await readJson(req);
    return fromAction(move === undefined ? await saveTaskAction(id, values) : await moveTaskAction(id, move as "up" | "down"));
  });
}

/** Takes a task off the list. Its history is kept. */
export async function DELETE(req: Request, { params }: Ctx) {
  const { id } = await params;
  return authed(req, async () => fromAction(await archiveTaskAction(id)));
}
