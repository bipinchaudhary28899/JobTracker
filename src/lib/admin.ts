import "server-only";
import { sql } from "drizzle-orm";
import { cache } from "react";
import { withUser } from "@/db";
import type { Person } from "@/lib/admin-stats";
import { getBillingSettings } from "@/lib/billing";
import { RESPONSE_DAYS } from "@/lib/privacy";

// The admin panel's data. The panel has its own sign-in (admin-session.ts). Who is an admin lives in the
// database (users.role, set by the operator), and every admin query runs through SECURITY DEFINER functions
// that check it again (migrations 013 and 032), so a bug here can't hand admin data to anyone else.

/** Whether the account has the admin role. It decides who sees the link to the panel, not who gets in. */
export const isAdmin = cache(async (userId: string) => {
  try {
    const r = await withUser(userId, (tx) => tx.execute<{ ok: boolean }>(sql`select is_admin() as ok`));
    return r.rows[0]?.ok === true;
  } catch {
    return false;
  }
});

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

// ---------------------------------------------------------------- track records

const adminTimezone = cache(async (userId: string) =>
  (await withUser(userId, (tx) => tx.execute<{ tz: string; today: string }>(sql`
    select timezone tz, to_char(now() at time zone timezone, 'YYYY-MM-DD') today from users where id = app_user_id()`))).rows[0]);

type PersonRow = {
  id: string; name: string; email: string; role: string; plan: string; joined: Date; last_seen: Date | null; tracked: number; counted: boolean;
  sent: number; sent_30d: number; callbacks: number; interviews: number; offers: number; rejected: number; in_progress: number;
  active_days: number; active_days_30d: number; current_streak: number; longest_streak: number; idle_days: number | null;
};

/** Every account with its numbers, newest first, or just one. */
export async function getPeople(adminId: string, personId: string | null = null): Promise<Person[]> {
  const { tz } = await adminTimezone(adminId);
  const fmt = new Intl.DateTimeFormat("en-IN", { timeZone: tz, day: "numeric", month: "short", year: "numeric" });
  const rows = (await withUser(adminId, (tx) => tx.execute<PersonRow>(sql`select * from admin_people(${personId}::uuid)`))).rows;
  return rows.map((r) => ({
    id: r.id, name: r.name, email: r.email, role: r.role, plan: r.plan, tracked: r.tracked,
    joined: fmt.format(new Date(r.joined)), joinedAt: new Date(r.joined).getTime(), lastSeen: r.last_seen ? fmt.format(new Date(r.last_seen)) : null,
    numbers: r.counted ? {
      sent: r.sent, sent30: r.sent_30d, callbacks: r.callbacks, interviews: r.interviews, offers: r.offers, rejected: r.rejected,
      inProgress: r.in_progress, activeDays: r.active_days, activeDays30: r.active_days_30d, streak: r.current_streak,
      longest: r.longest_streak, idleDays: r.idle_days,
    } : null,
  }));
}

export type Week = { week: string; signups: number; activePeople: number; activeDays: number; sent: number; callbacks: number; interviews: number };

/** Week by week, oldest first: everyone together, or one person. */
export async function getWeekly(adminId: string, personId: string | null = null, weeks = 16): Promise<Week[]> {
  const { today } = await adminTimezone(adminId);
  return (await withUser(adminId, (tx) => tx.execute<Week>(sql`
    select to_char(week, 'YYYY-MM-DD') week, signups, active_people "activePeople", active_days "activeDays", sent, callbacks, interviews
    from admin_weekly(${personId}::uuid, ${weeks}, ${today}::date)`))).rows;
}

/** One person's applications by status, activities by type and rounds by outcome. */
export async function getPersonCounts(adminId: string, personId: string) {
  const rows = (await withUser(adminId, (tx) => tx.execute<{ kind: string; key: string; n: number }>(sql`
    select * from admin_person_counts(${personId}::uuid) order by n desc`))).rows;
  const of = (kind: string) => rows.filter((r) => r.kind === kind).map(({ key, n }) => ({ key, n }));
  return { statuses: of("status"), activities: of("activity"), rounds: of("round") };
}

export const getAdminOverview = async (adminId: string) =>
  (await withUser(adminId, (tx) => tx.execute<{ o: Overview }>(sql`select admin_overview() as o`))).rows[0].o;
