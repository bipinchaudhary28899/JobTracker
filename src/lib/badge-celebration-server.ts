import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { withUser } from "@/db";
import { users } from "@/db/schema";
import { getAchievements } from "@/lib/achievements-server";
import { type Celebrated, celebratedNow, type DueBadges, dueBadges, NOTHING_DUE } from "@/lib/badge-celebration";

/**
 * The badges to celebrate for this user. The first time, the badges they already have are saved as
 * celebrated, so nobody gets a queue of animations for what they earned long ago.
 */
export async function badgesToCelebrate(userId: string): Promise<DueBadges> {
  const { view } = await getAchievements(userId);
  if (view.locked) return NOTHING_DUE;
  return withUser(userId, async (tx) => {
    const [u] = await tx.select({ seen: users.badgesCelebrated }).from(users).where(eq(users.id, userId));
    if (u?.seen) return dueBadges(view, u.seen);
    await tx.update(users).set({ badgesCelebrated: celebratedNow(view) }).where(and(eq(users.id, userId), isNull(users.badgesCelebrated)));
    return NOTHING_DUE;
  });
}

/** These levels' celebration has started, so they aren't due again, here or in the app. */
export async function markBadgesCelebrated(userId: string, levels: Celebrated) {
  await withUser(userId, (tx) =>
    tx.update(users).set({ badgesCelebrated: sql`coalesce(${users.badgesCelebrated}, '{}'::jsonb) || ${JSON.stringify(levels)}::jsonb` }).where(eq(users.id, userId)),
  );
}
