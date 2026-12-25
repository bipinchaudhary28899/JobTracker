"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/lib/actions";
import { requireUser } from "@/lib/auth/session";
import { deleteBenchmark, deleteTalk, salaryProblem, saveBenchmark, saveTalk } from "@/lib/salary-server";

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
    const problem = salaryProblem(err);
    if (problem) return { ok: false, ...problem };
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
