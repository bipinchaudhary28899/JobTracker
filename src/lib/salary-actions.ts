"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/lib/actions";
import { requireUser } from "@/lib/auth/session";
import { deleteBenchmark, deleteTalk, saveBenchmark, saveTalk } from "@/lib/salary-server";

const isId = (id: unknown) => z.uuid().safeParse(id).success;

/** Runs a change for the signed-in student and turns problems into a message for the form. */
async function change(ids: unknown[], fn: (userId: string) => Promise<unknown>): Promise<ActionResult> {
  const { userId } = await requireUser();
  if (!ids.every(isId)) return { ok: false, error: "Invalid id." };
  try {
    await fn(userId);
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    if (err instanceof z.ZodError) return { ok: false, error: err.issues[0].message, fieldErrors: z.flattenError(err).fieldErrors as Record<string, string[]> };
    // Only our own messages reach the page; database errors carry the query.
    if (err instanceof Error && err.constructor === Error) return { ok: false, error: err.message };
    console.error(err);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

export async function saveTalkAction(id: string | null, applicationId: string, values: Record<string, unknown>, markOffer: boolean) {
  return change([applicationId, ...(id ? [id] : [])], (userId) => saveTalk(userId, id, applicationId, values, markOffer === true));
}
export async function deleteTalkAction(id: string) {
  return change([id], (userId) => deleteTalk(userId, id));
}
export async function saveBenchmarkAction(id: string | null, values: Record<string, unknown>) {
  return change(id ? [id] : [], (userId) => saveBenchmark(userId, id, values));
}
export async function deleteBenchmarkAction(id: string) {
  return change([id], (userId) => deleteBenchmark(userId, id));
}
