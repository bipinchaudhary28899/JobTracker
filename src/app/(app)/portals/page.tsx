import type { Metadata } from "next";
import { PortalsView } from "@/components/portals-view";
import { requireUser } from "@/lib/auth/session";
import { getProfile, listPortals } from "@/lib/data";

export const metadata: Metadata = { title: "Career portals" };

// Per-student data: render on request.
export const instant = false;

export default async function PortalsPage() {
  const { userId } = await requireUser();
  const [portals, profile] = await Promise.all([listPortals(userId), getProfile(userId)]);
  return <PortalsView portals={portals} today={profile.today} />;
}
