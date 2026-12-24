import "server-only";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { withUser, type Tx } from "@/db";
import { CountsSchema, type Reading } from "@/lib/visibility";

// Storage for the counts in visibility.ts (migration 021).

/** Everything saved in the last 400 days. */
export async function listCounts(tx: Tx): Promise<Reading[]> {
  const r = await tx.execute<Reading>(sql`
    select metric as key, to_char(day, 'YYYY-MM-DD') as day, value from visibility_counts where day > current_date - 400 order by day desc`);
  return r.rows;
}

/**
 * Saves the numbers read on one day, replacing what that day had. An empty one (null or "") is removed.
 * A day after the student's today is refused.
 */
export async function saveCounts(userId: string, day: unknown, values: unknown) {
  const d = z.iso.date("Pick the day you read them.").parse(day);
  const given = Object.entries(CountsSchema.parse(values ?? {})).filter((x): x is [string, number | null] => x[1] !== undefined);
  await withUser(userId, async (tx) => {
    const future = await tx.execute<{ future: boolean }>(sql`
      select ${d}::date > (now() at time zone u.timezone)::date as future from users u where u.id = ${userId}`);
    if (future.rows[0]?.future) throw new Error("That day hasn't happened yet.");
    let changed = 0;
    for (const [metric, value] of given) {
      const r = value === null
        ? await tx.execute(sql`delete from visibility_counts where metric = ${metric} and day = ${d}::date`)
        : await tx.execute(sql`
            insert into visibility_counts (metric, day, value) values (${metric}, ${d}::date, ${value})
            on conflict (user_id, metric, day) do update set value = excluded.value, updated_at = now()`);
      changed += r.rowCount ?? 0;
    }
    if (!changed) throw new Error("Enter at least one number.");
  });
}
