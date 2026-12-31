import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { cache } from "react";
import { db, withUser } from "@/db";
import { appSettings, upgradeRequests, users } from "@/db/schema";
import { type FeatureAccess, type FeatureKey, featureInfo, isFeatureKey, type Plan } from "@/lib/features";

// The premium switch (migration 013). Off by default: every feature is free until an admin turns
// payments on AND marks the feature premium. Admins always have everything.

export const getBillingSettings = cache(async () => {
  try {
    const [row] = await db.select().from(appSettings).limit(1);
    return {
      paymentsEnabled: row?.paymentsEnabled ?? false,
      premiumFeatures: (row?.premiumFeatures ?? []).filter(isFeatureKey),
      updatedAt: row?.updatedAt ?? null,
    };
  } catch (err) {
    // Never lock people out because the settings row couldn't be read.
    console.error("billing settings unavailable", err);
    return { paymentsEnabled: false, premiumFeatures: [] as FeatureKey[], updatedAt: null };
  }
});

const accountOf = cache(async (userId: string) =>
  withUser(userId, async (tx) => {
    const [u] = await tx.select({ plan: users.plan, role: users.role }).from(users).where(eq(users.id, userId));
    const open = await tx.select({ id: upgradeRequests.id }).from(upgradeRequests).where(eq(upgradeRequests.status, "open")).limit(1);
    return { plan: (u?.plan ?? "free") as Plan, admin: u?.role === "admin", requested: open.length > 0 };
  }),
);

export async function featureAccess(userId: string, feature: FeatureKey): Promise<FeatureAccess> {
  const s = await getBillingSettings();
  const premium = s.paymentsEnabled && s.premiumFeatures.includes(feature);
  if (!premium) return { allowed: true, premium: false, plan: "free", requested: false };
  const a = await accountOf(userId);
  return { allowed: a.admin || a.plan === "premium", premium: true, plan: a.plan, requested: a.requested };
}

/** Thrown-free check for server actions: an error message when the feature is locked, else null. */
export async function lockedMessage(userId: string, feature: FeatureKey) {
  const access = await featureAccess(userId, feature);
  return access.allowed ? null : `${featureInfo(feature).label} is a Premium feature. Request Premium in Settings › Plan.`;
}

export async function planOverview(userId: string) {
  const s = await getBillingSettings();
  const a = await accountOf(userId);
  return {
    paymentsEnabled: s.paymentsEnabled,
    plan: a.plan,
    admin: a.admin,
    requested: a.requested,
    premiumFeatures: s.premiumFeatures.map((k) => featureInfo(k)),
  };
}
export type PlanOverview = Awaited<ReturnType<typeof planOverview>>;

/** The Premium celebration has started, so it isn't due again (src/lib/premium-welcome.ts). */
export async function markPremiumWelcomed(userId: string) {
  await withUser(userId, (tx) =>
    tx.update(users).set({ premiumWelcomedAt: sql`now()` }).where(and(eq(users.id, userId), eq(users.plan, "premium"))),
  );
}

/** Used by billing-actions; kept here so the query shape stays in one place. */
export async function hasOpenUpgradeRequest(userId: string) {
  const open = await withUser(userId, (tx) =>
    tx.select({ id: upgradeRequests.id }).from(upgradeRequests).where(and(eq(upgradeRequests.userId, userId), eq(upgradeRequests.status, "open"))).limit(1),
  );
  return open.length > 0;
}
