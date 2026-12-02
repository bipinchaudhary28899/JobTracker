"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { OPENING_STATUSES, setOpeningStatus } from "@/lib/openings";

export async function setOpeningStatusAction(id: string, status: string): Promise<{ ok: boolean; error?: string; applicationId?: string | null }> {
  const { userId } = await requireUser();
  const s = z.enum(OPENING_STATUSES).safeParse(status);
  if (!z.uuid().safeParse(id).success || !s.success) return { ok: false, error: "Invalid request." };
  try {
    const r = await setOpeningStatus(userId, id, s.data);
    revalidatePath("/openings");
    revalidatePath("/applications");
    return { ok: true, applicationId: r.applicationId };
  } catch (err) {
    console.error(err);
    return { ok: false, error: err instanceof Error ? err.message : "That didn't save." };
  }
}
