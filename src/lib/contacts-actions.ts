"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/lib/actions";
import { requireUser } from "@/lib/auth/session";
import { deleteContact, saveContact } from "@/lib/contacts";

const refresh = () => revalidatePath("/", "layout");

function fail(err: unknown): ActionResult {
  if (err instanceof z.ZodError) return { ok: false, error: err.issues[0]?.message ?? "Check the fields." };
  console.error(err);
  return { ok: false, error: err instanceof Error && err.message.length < 200 ? err.message : "Something went wrong. Please try again." };
}

/** Adds (id null) or updates a contact. */
export async function saveContactAction(id: string | null, values: Record<string, unknown>): Promise<ActionResult> {
  const { userId } = await requireUser();
  if (id && !z.uuid().safeParse(id).success) return { ok: false, error: "Invalid contact." };
  try {
    await saveContact(userId, id, values);
    refresh();
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function deleteContactAction(id: string): Promise<ActionResult> {
  const { userId } = await requireUser();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Invalid contact." };
  try {
    await deleteContact(userId, id);
    refresh();
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}
