"use server";

import { headers } from "next/headers";
import { requireUser } from "@/lib/auth/session";
import { rateLimit, TOO_MANY } from "@/lib/rate-limit";
import { buildSnapshot, MomentError, parseShareOptions, revokeShares, saveShare, searchPeriods, shareMoments, shareUrl } from "@/lib/share";
import type { ShareSnapshot } from "@/lib/share-types";

export type ShareResult = { ok: true; url: string; snapshot: ShareSnapshot } | { ok: false; error: string };

async function site() {
  const h = await headers();
  return (process.env.APP_URL || `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`).replace(/\/+$/, "");
}

/** Makes a public link for the chosen highlights (numbers worked out on the server). */
export async function createShareLink(options: Record<string, unknown>): Promise<ShareResult> {
  const { userId } = await requireUser();
  if (!(await rateLimit("share-link", userId, 30, 60 * 60))) return { ok: false, error: TOO_MANY };
  try {
    const snapshot = await buildSnapshot(userId, parseShareOptions(options));
    const url = shareUrl(await site(), await saveShare(userId, snapshot));
    return { ok: true, url, snapshot };
  } catch (err) {
    if (err instanceof MomentError) return { ok: false, error: err.message };
    console.error("share link failed", err);
    return { ok: false, error: "Couldn't make the link. Try again." };
  }
}

/** Ends every link shared so far. */
export async function stopSharing(): Promise<{ ok: boolean }> {
  const { userId } = await requireUser();
  await revokeShares(userId);
  return { ok: true };
}

/** When the student's searches started (period picker) and the moments they can share. */
export async function getShareOptions() {
  const { userId } = await requireUser();
  const [periods, moments] = await Promise.all([searchPeriods(userId), shareMoments(userId)]);
  return { ...periods, moments };
}
