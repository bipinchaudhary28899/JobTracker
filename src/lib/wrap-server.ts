import "server-only";
import { sql } from "drizzle-orm";
import { withUser } from "@/db";
import { achievementFacts } from "@/lib/achievements-server";
import { getProfile } from "@/lib/data";
import { buildWrap, type WrapRow, wrapYear } from "@/lib/wrap";

/**
 * The signed-in student's year so far: null outside the last week of December (25th to 31st in their time zone),
 * and `wrap: null` if they sent no applications this year. Totals and places come from
 * wrap_year() (migration 028), which counts everyone the same way and returns no one else's numbers.
 */
export async function getWrap(userId: string) {
  const p = await getProfile(userId);
  const year = wrapYear(p.today);
  if (!year) return null;
  const [facts, rows] = await Promise.all([
    achievementFacts(userId),
    withUser(userId, async (tx) => (await tx.execute<WrapRow>(sql`select * from wrap_year(${year})`)).rows),
  ]);
  const wrap = buildWrap({
    year, today: p.today, name: p.name, rows,
    applied: facts.applied, activeDays: facts.activeDays, shortlists: facts.callbacks,
    roundsCleared: facts.roundsCleared, offers: facts.offers,
  });
  return { year, wrap };
}
