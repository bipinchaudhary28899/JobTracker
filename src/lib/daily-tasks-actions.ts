"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/lib/actions";
import { requireUser } from "@/lib/auth/session";
import { archiveTask, logTask, moveTask, saveTask } from "@/lib/daily-tasks";

const refresh = () => revalidatePath("/tasks");
const isId = (id: string) => z.uuid().safeParse(id).success;

function fail(err: unknown): ActionResult {
  if (err instanceof z.ZodError) return { ok: false, error: err.issues[0]?.message ?? "Check the fields." };
  console.error(err);
  return { ok: false, error: err instanceof Error && err.message.length < 200 ? err.message : "Something went wrong. Please try again." };
}

/** Adds (id null) or updates a task. */
export async function saveTaskAction(id: string | null, values: Record<string, unknown>): Promise<ActionResult> {
  const { userId } = await requireUser();
  if (id && !isId(id)) return { ok: false, error: "Invalid task." };
  try {
    const newId = await saveTask(userId, id, values);
    refresh();
    return { ok: true, id: newId };
  } catch (err) {
    return fail(err);
  }
}

export async function archiveTaskAction(id: string): Promise<ActionResult> {
  const { userId } = await requireUser();
  if (!isId(id)) return { ok: false, error: "Invalid task." };
  try {
    await archiveTask(userId, id);
    refresh();
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function moveTaskAction(id: string, dir: "up" | "down"): Promise<ActionResult> {
  const { userId } = await requireUser();
  if (!isId(id) || (dir !== "up" && dir !== "down")) return { ok: false, error: "Invalid task." };
  try {
    await moveTask(userId, id, dir);
    refresh();
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/** Sets the count done on a day, and the note when one is given. */
export async function logTaskAction(id: string, day: string, count: number, note?: string | null): Promise<ActionResult> {
  const { userId } = await requireUser();
  if (!isId(id)) return { ok: false, error: "Invalid task." };
  try {
    await logTask(userId, id, day, count, note);
    refresh();
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}
