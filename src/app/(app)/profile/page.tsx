import type { Metadata } from "next";
import { ProfileView } from "@/components/profile-view";
import { requireUser } from "@/lib/auth/session";
import { getProfileOverview } from "@/lib/profile";
import { getTrack } from "@/lib/tracks";

// Per-student data: render on request.
export const instant = false;

export const metadata: Metadata = { title: "Profile" };

export default async function ProfilePage() {
  const { userId } = await requireUser();
  const overview = await getProfileOverview(userId);
  return <ProfileView overview={overview} trackLabel={getTrack(overview.user.track).label} />;
}
