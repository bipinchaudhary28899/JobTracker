import "server-only";
import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import type { PgTransactionConfig } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as { cqPool?: Pool };

// The pool connects as the restricted app role, so row-level security
// applies to every query it runs.
const pool =
  globalForDb.cqPool ??
  new Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
if (process.env.NODE_ENV !== "production") globalForDb.cqPool = pool;

export const db = drizzle(pool, { schema });

export type Tx = Parameters<Parameters<NodePgDatabase<typeof schema>["transaction"]>[0]>[0];

/**
 * Runs `fn` in a transaction scoped to one student. Postgres policies read
 * `app.user_id`, so queries inside can only see and write that user's rows.
 */
export async function withUser<T>(userId: string, fn: (tx: Tx) => Promise<T>, config?: PgTransactionConfig): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
    return fn(tx);
  }, config);
}
