"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/lib/actions";
import { requireUser } from "@/lib/auth/session";
import { lockedMessage } from "@/lib/billing";
import { saveCounts } from "@/lib/visibility-server";

/** Saves the LinkedIn or Naukri numbers read on a day. They only show on Analytics, so they are locked with it. */
export async function saveCountsAction(day: string, values: Record<string, string | number | null>): Promise<ActionResult> {
  const { userId } = await requireUser();
  const locked = await lockedMessage(userId, "analytics");
  if (locked) return { ok: false, error: locked };
  try {
    await saveCounts(userId, day, values);
    revalidatePath("/analytics");
    return { ok: true };
  } catch (err) {
    if (err instanceof z.ZodError) {
      const { formErrors, fieldErrors } = z.flattenError(err);
      return { ok: false, error: formErrors[0] ?? "Please fix the highlighted fields.", fieldErrors: fieldErrors as Record<string, string[]> };
    }
    console.error(err);
    return { ok: false, error: err instanceof Error && err.message.length < 200 ? err.message : "Something went wrong. Please try again." };
  }
}
