"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import type { ActionResult } from "@/lib/actions";
import { requireUser } from "@/lib/auth/session";
import {
  acceptReferOffer, applyViaReferral, askReferral, createReferPage, deleteReferral, markThanked, revokeReferPages,
  saveReferralMe, updateReferral,
} from "@/lib/referrals";

const refresh = () => revalidatePath("/", "layout");
const fail = (err: unknown): ActionResult => {
  console.error(err);
  return { ok: false, error: err instanceof Error && err.message.length < 200 ? err.message : "Something went wrong. Please try again." };
};
async function run(fn: (userId: string) => Promise<unknown>): Promise<ActionResult> {
  const { userId } = await requireUser();
  try {
    await fn(userId);
    refresh();
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function askReferralAction(input: Record<string, unknown>) { return run((u) => askReferral(u, input)); }
export async function updateReferralAction(id: string, input: Record<string, unknown>) { return run((u) => updateReferral(u, id, input)); }
export async function thankReferralsAction(ids: string[]) { return run((u) => markThanked(u, ids)); }
export async function applyViaReferralAction(id: string) { return run((u) => applyViaReferral(u, id)); }
export async function deleteReferralAction(id: string) { return run((u) => deleteReferral(u, id)); }
export async function saveReferralMeAction(intro: string, pitch: string) { return run((u) => saveReferralMe(u, { intro, pitch })); }
export async function acceptReferOfferAction(id: string) { return run((u) => acceptReferOffer(u, id)); }
export async function revokeReferPagesAction() { return run((u) => revokeReferPages(u)); }

/** Makes a "Refer me" page for all open applications; returns its URL. */
export async function createReferPageAction(): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const { userId } = await requireUser();
  try {
    const id = await createReferPage(userId);
    const h = await headers();
    const site = (process.env.APP_URL || `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`).replace(/\/+$/, "");
    refresh();
    return { ok: true, url: `${site}/r/${id}` };
  } catch (err) {
    const f = fail(err);
    return { ok: false, error: f.ok ? "" : f.error };
  }
}
