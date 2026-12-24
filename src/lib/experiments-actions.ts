"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/lib/actions";
import { requireUser } from "@/lib/auth/session";
import { lockedMessage } from "@/lib/billing";
import { createExperiment, deleteExperiment, endExperiment, reopenExperiment } from "@/lib/experiments-server";

/** Runs one change for the signed-in student. The application form lists the groups on every page. */
async function change(id: string | null, run: (userId: string) => Promise<string | void>): Promise<ActionResult> {
  const { userId } = await requireUser();
  if (id !== null && !z.uuid().safeParse(id).success) return { ok: false, error: "Invalid experiment." };
  try {
    const made = await run(userId);
    revalidatePath("/", "layout");
    return { ok: true, id: made ?? undefined };
  } catch (err) {
    if (err instanceof z.ZodError) return { ok: false, error: err.issues[0]?.message ?? "Check the fields." };
    console.error(err);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

export async function createExperimentAction(input: unknown): Promise<ActionResult> {
  const { userId: me } = await requireUser();
  const locked = await lockedMessage(me, "analytics");
  if (locked) return { ok: false, error: locked };
  return change(null, (userId) => createExperiment(userId, input));
}
export async function endExperimentAction(id: string, conclusion: string): Promise<ActionResult> {
  return change(id, (userId) => endExperiment(userId, id, { conclusion }));
}
export async function reopenExperimentAction(id: string): Promise<ActionResult> {
  return change(id, (userId) => reopenExperiment(userId, id));
}
export async function deleteExperimentAction(id: string): Promise<ActionResult> {
  return change(id, (userId) => deleteExperiment(userId, id));
}
