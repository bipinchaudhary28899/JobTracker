"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/lib/actions";
import { requireUser } from "@/lib/auth/session";
import { AskedQuestionSchema } from "@/lib/interview-questions";
import { QuestionChanged, updateQuestion } from "@/lib/interviews";

const Patch = AskedQuestionSchema.pick({ result: true, topic: true }).partial();

/** Rates one question, or changes its topic. */
export async function updateQuestionAction(
  roundId: string, index: number, question: string, patch: Record<string, unknown>,
): Promise<ActionResult> {
  const { userId } = await requireUser();
  const input = z.object({ roundId: z.uuid(), index: z.number().int().min(0).max(1000), question: z.string().max(5000) }).safeParse({ roundId, index, question });
  // Only the keys sent are changed; parsing alone would turn a missing one into null.
  const parsed = Patch.safeParse(patch);
  if (!input.success || !parsed.success) return { ok: false, error: "Check the topic and result." };
  const change = Object.fromEntries(Object.entries(parsed.data).filter(([k]) => k in patch));
  try {
    await updateQuestion(userId, roundId, index, question, change);
    revalidatePath("/interviews");
    return { ok: true };
  } catch (err) {
    if (err instanceof QuestionChanged) return { ok: false, error: err.message };
    console.error(err);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}
