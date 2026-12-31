"use server";

import { sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withUser } from "@/db";
import { getAdminSession } from "@/lib/admin-session";
import { FEATURE_KEYS } from "@/lib/features";

// Admin writes. Each one re-checks the panel's sign-in here and admin rights inside the database function.

export type AdminResult = { ok: true } | { ok: false; error: string };

async function asAdmin(fn: (userId: string) => Promise<void>): Promise<AdminResult> {
  const session = await getAdminSession();
  if (!session) return { ok: false, error: "Your admin sign-in ended. Sign in to the panel again." };
  try {
    await fn(session.userId);
  } catch (err) {
    console.error("admin action failed", err);
    const msg = err instanceof Error ? err.message : "";
    return { ok: false, error: /not found|already resolved|no such/i.test(msg) ? "That item changed or no longer exists. Refresh and try again." : "That didn't save. Try again." };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

const Settings = z.object({ paymentsEnabled: z.boolean(), premiumFeatures: z.array(z.enum(FEATURE_KEYS as [string, ...string[]])).max(50) });

export async function updateBillingSettings(input: { paymentsEnabled: boolean; premiumFeatures: string[] }) {
  const parsed = Settings.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Unknown feature in the list." } as AdminResult;
  const { paymentsEnabled, premiumFeatures } = parsed.data;
  // A Postgres array literal: the keys are validated identifiers ([a-z_]), so no quoting is needed.
  const features = `{${[...new Set(premiumFeatures)].join(",")}}`;
  return asAdmin((userId) =>
    withUser(userId, (tx) => tx.execute(sql`select admin_update_settings(${paymentsEnabled}, ${features}::text[])`)).then(() => {}),
  );
}

const Id = z.uuid();

export async function setUserPlan(targetId: string, plan: string) {
  if (!Id.safeParse(targetId).success || !["free", "premium"].includes(plan)) return { ok: false, error: "Invalid request." } as AdminResult;
  return asAdmin((userId) => withUser(userId, (tx) => tx.execute(sql`select admin_set_plan(${targetId}::uuid, ${plan})`)).then(() => {}));
}

export async function resolveUpgradeRequest(id: string, grant: boolean) {
  if (!Id.safeParse(id).success) return { ok: false, error: "Invalid request." } as AdminResult;
  return asAdmin((userId) => withUser(userId, (tx) => tx.execute(sql`select admin_resolve_upgrade_request(${id}::uuid, ${grant})`)).then(() => {}));
}

const PrivacyUpdate = z.object({
  id: z.uuid(),
  status: z.enum(["open", "in_progress", "closed"]),
  response: z.string().max(4000, "Keep the reply under 4,000 characters."),
});

export async function updatePrivacyRequest(input: { id: string; status: string; response: string }) {
  const parsed = PrivacyUpdate.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request." } as AdminResult;
  const { id, status, response } = parsed.data;
  return asAdmin((userId) =>
    withUser(userId, (tx) => tx.execute(sql`select admin_update_privacy_request(${id}::uuid, ${status}, ${response})`)).then(() => {}),
  );
}
