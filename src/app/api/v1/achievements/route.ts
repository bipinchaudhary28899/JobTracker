import { getAchievements } from "@/lib/achievements-server";
import { authed, json } from "@/lib/api";

/**
 * Badges for the Android app and the browser extension. While Achievements is a locked Premium
 * feature for this user, every badge comes back locked (`locked: true`) and no progress is sent.
 */
export async function GET(req: Request) {
  return authed(req, async (userId) => {
    const { access, view } = await getAchievements(userId);
    return json({ ...view, access: { premium: access.premium, plan: access.plan, requested: access.requested } });
  });
}
