import "server-only";
import { sql } from "drizzle-orm";
import { notFound } from "next/navigation";
import { cache } from "react";
import { withUser } from "@/db";
import { requireUser } from "@/lib/auth/session";
import { getBillingSettings } from "@/lib/billing";
import { RESPONSE_DAYS } from "@/lib/privacy";

// The admin page. Who is an admin lives in the database (users.role, set by the operator with
// SQL), and every admin query runs through SECURITY DEFINER functions that check it again
// (migration 013), so a bug here can't hand admin data to anyone else.

export const isAdmin = cache(async (userId: string) => {
  try {
    const r = await withUser(userId, (tx) => tx.execute<{ ok: boolean }>(sql`select is_admin() as ok`));
    return r.rows[0]?.ok === true;
  } catch {
    return false;
  }
});

/** The signed-in admin, or a 404 for everyone else (the page doesn't admit it exists). */
export async function requireAdmin() {
  const user = await requireUser();
  if (!(await isAdmin(user.userId))) notFound();
  return user;
}

type Overview = {
  users: number; premium: number; signups_7d: number; active_7d: number; applications: number;
  privacy_open: number; privacy_overdue: number; upgrades_open: number;
};
type UserRow = {
  id: string; email: string; name: string; role: string; plan: string; created_at: Date;
  last_seen: Date | null; applications: number; consented: boolean;
};
type UpgradeRow = {
  id: string; user_id: string; email: string; name: string; plan: string; feature: string | null;
  note: string | null; status: string; created_at: Date;
};
type PrivacyRow = {
  id: string; user_id: string | null; name: string; email: string; kind: string; message: string;
  status: string; response: string | null; created_at: Date; closed_at: Date | null;
};
type LogRow = { id: string; admin_email: string; action: string; target: string | null; detail: Record<string, unknown>; created_at: Date };

const DAY = 24 * 60 * 60 * 1000;

export async function getAdminData(userId: string, timezone: string, search: string) {
  const fmt = new Intl.DateTimeFormat("en-IN", { timeZone: timezone, day: "numeric", month: "short", year: "numeric" });
  const fmtTime = new Intl.DateTimeFormat("en-IN", { timeZone: timezone, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  const q = search.trim().slice(0, 100);
  const [overview, accounts, upgrades, privacy, log] = await withUser(userId, async (tx) => [
    (await tx.execute<{ o: Overview }>(sql`select admin_overview() as o`)).rows[0].o,
    (await tx.execute<UserRow>(sql`select * from admin_list_users(${q}, 100, 0)`)).rows,
    (await tx.execute<UpgradeRow>(sql`select * from admin_list_upgrade_requests()`)).rows,
    (await tx.execute<PrivacyRow>(sql`select * from admin_list_privacy_requests()`)).rows,
    (await tx.execute<LogRow>(sql`select * from admin_recent_log(30)`)).rows,
  ] as const);
  const billing = await getBillingSettings();
  const now = Date.now();
  return {
    overview,
    billing: { paymentsEnabled: billing.paymentsEnabled, premiumFeatures: billing.premiumFeatures as string[] },
    search: q,
    accounts: accounts.map((u) => ({
      id: u.id, email: u.email, name: u.name, role: u.role, plan: u.plan, consented: u.consented,
      applications: Number(u.applications), joined: fmt.format(new Date(u.created_at)),
      lastSeen: u.last_seen ? fmtTime.format(new Date(u.last_seen)) : "—", self: u.id === userId,
    })),
    upgrades: upgrades.map((r) => ({
      id: r.id, email: r.email, name: r.name, plan: r.plan, feature: r.feature, note: r.note, status: r.status,
      when: fmtTime.format(new Date(r.created_at)),
    })),
    privacy: privacy.map((r) => {
      const created = new Date(r.created_at).getTime();
      const due = created + RESPONSE_DAYS * DAY;
      return {
        id: r.id, name: r.name, email: r.email, kind: r.kind, message: r.message, status: r.status,
        response: r.response ?? "", signedIn: !!r.user_id, when: fmtTime.format(new Date(r.created_at)),
        due: fmt.format(new Date(due)), legalDue: fmt.format(new Date(created + 90 * DAY)),
        overdue: r.status !== "closed" && now > due,
      };
    }),
    log: log.map((l) => ({ id: l.id, admin: l.admin_email, action: l.action, target: l.target, detail: JSON.stringify(l.detail), when: fmtTime.format(new Date(l.created_at)) })),
  };
}
export type AdminData = Awaited<ReturnType<typeof getAdminData>>;
