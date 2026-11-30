import { ActivityTimeline } from "@/components/activity-timeline";
import { requireUser } from "@/lib/auth/session";
import { getProfile, listActivities } from "@/lib/data";

// Per-student data: render on request.
export const instant = false;

export default async function ActivityPage() {
  const { userId } = await requireUser();
  const [data, profile] = await Promise.all([listActivities(userId, 250), getProfile(userId)]);
  return <ActivityTimeline items={data.items} today={data.today} counted={profile.countedActivityTypes} />;
}
