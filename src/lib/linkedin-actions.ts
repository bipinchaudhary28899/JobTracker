"use server";

import type { ActionResult } from "@/lib/actions";
import { requireUser } from "@/lib/auth/session";
import { isId, removeDraft, updateDraft } from "@/lib/linkedin-server";

export async function updateDraftAction(id: string, change: { status?: string; postUrl?: string | null }): Promise<ActionResult> {
  const { userId } = await requireUser();
  return isId(id) ? updateDraft(userId, id, change) : { ok: false, error: "Invalid id." };
}
export async function deleteDraftAction(id: string): Promise<ActionResult> {
  const { userId } = await requireUser();
  return isId(id) ? removeDraft(userId, id) : { ok: false, error: "Invalid id." };
}
