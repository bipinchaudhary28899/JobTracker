"use server";

import { revalidatePath } from "next/cache";
import { withUser } from "@/db";
import { upgradeRequests } from "@/db/schema";
import { requireUser } from "@/lib/auth/session";
import { getBillingSettings, hasOpenUpgradeRequest, markPremiumWelcomed } from "@/lib/billing";
import { isFeatureKey } from "@/lib/features";
import { rateLimit, TOO_MANY } from "@/lib/rate-limit";

export type BillingState = { ok?: boolean; error?: string } | undefined;

/**
 * "Request Premium": there is no checkout yet, so this files a request the admin grants on the
 * admin page. When a payment provider is added, this is where checkout starts.
 */
export async function requestUpgrade(feature: string | null, note: string): Promise<BillingState> {
  const { userId } = await requireUser();
  const s = await getBillingSettings();
  if (!s.paymentsEnabled) return { error: "Premium isn't available yet." };
  if (await hasOpenUpgradeRequest(userId)) return { ok: true };
  if (!(await rateLimit("upgrade-request", userId, 5, 24 * 60 * 60))) return { error: TOO_MANY };
  try {
    await withUser(userId, (tx) =>
      tx.insert(upgradeRequests).values({
        userId,
        feature: feature && isFeatureKey(feature) ? feature : null,
        note: note.trim().slice(0, 500) || null,
      }),
    );
  } catch (err) {
    console.error("upgrade request failed", err);
    return { error: "Couldn't send the request. Try again." };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Called as the Premium celebration starts. No revalidation: the page must not change under the animation. */
export async function premiumWelcomeShown() {
  const { userId } = await requireUser();
  await markPremiumWelcomed(userId);
}
