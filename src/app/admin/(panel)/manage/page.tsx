import type { Metadata } from "next";
import { AdminConsole } from "@/components/admin/console";
import { getAdminData } from "@/lib/admin";
import { requireAdmin } from "@/lib/admin-session";
import { getProfile } from "@/lib/data";
import { PREMIUM_CANDIDATES } from "@/lib/features";
import { RESPONSE_DAYS } from "@/lib/privacy";

export const instant = false;
export const metadata: Metadata = { title: "Manage - Admin" };

export default async function ManagePage({ searchParams }: PageProps<"/admin/manage">) {
  const { userId } = await requireAdmin();
  const { q } = await searchParams;
  const { timezone } = await getProfile(userId);
  const data = await getAdminData(userId, timezone, typeof q === "string" ? q : "");
  return (
    <AdminConsole
      data={data}
      features={PREMIUM_CANDIDATES.map((f) => ({ key: f.key, label: f.label, description: f.description }))}
      responseDays={RESPONSE_DAYS}
    />
  );
}
