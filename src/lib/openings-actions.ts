"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { isDismissReason } from "@/lib/job-advice";
import { OPENING_STATUSES, setOpeningStatus } from "@/lib/openings";
import { changeWatchlist } from "@/lib/watchlist";

export async function setOpeningStatusAction(id: string, status: string, reason?: string | null): Promise<{ ok: boolean; error?: string; applicationId?: string | null }> {
  const { userId } = await requireUser();
  const s = z.enum(OPENING_STATUSES).safeParse(status);
  if (!z.uuid().safeParse(id).success || !s.success || (reason && !isDismissReason(reason))) return { ok: false, error: "Invalid request." };
  try {
    const r = await setOpeningStatus(userId, id, s.data, { reason: isDismissReason(reason) ? reason : null });
    revalidatePath("/openings");
    revalidatePath("/applications");
    return { ok: true, applicationId: r.applicationId };
  } catch (err) {
    console.error(err);
    return { ok: false, error: err instanceof Error ? err.message : "That didn't save." };
  }
}

const Names = z.array(z.string().trim().min(1).max(200)).max(300);

/** Starts and stops watching companies, by name. */
export async function changeWatchlistAction(change: { add: string[]; remove: string[] }): Promise<{ ok: boolean; error?: string }> {
  const { userId } = await requireUser();
  const v = z.object({ add: Names, remove: Names }).safeParse(change);
  if (!v.success) return { ok: false, error: "Invalid request." };
  try {
    await changeWatchlist(userId, v.data);
    revalidatePath("/openings");
    revalidatePath("/portals");
    return { ok: true };
  } catch (err) {
    console.error(err);
    return { ok: false, error: "That didn't save." };
  }
}
