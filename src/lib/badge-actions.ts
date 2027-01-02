"use server";

import { requireUser } from "@/lib/auth/session";
import { type Celebrated, readLevels } from "@/lib/badge-celebration";
import { markBadgesCelebrated } from "@/lib/badge-celebration-server";

/** Called as a badge celebration starts. No revalidation: the page must not change under the animation. */
export async function badgesCelebrated(levels: Celebrated) {
  const { userId } = await requireUser();
  const shown = readLevels(levels);
  if (shown) await markBadgesCelebrated(userId, shown);
}
