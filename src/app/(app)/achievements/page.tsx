import { AchievementsView } from "@/components/achievements-view";
import { getAchievements } from "@/lib/achievements-server";
import { requireUser } from "@/lib/auth/session";

export const metadata = { title: "Achievements" };

// Per-student data: render on request.
export const instant = false;

export default async function AchievementsPage() {
  const { userId } = await requireUser();
  const { access, view } = await getAchievements(userId);
  return <AchievementsView view={view} access={access} />;
}
