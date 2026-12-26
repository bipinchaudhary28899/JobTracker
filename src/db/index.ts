import "server-only";
import { attachDatabasePool, waitUntil } from "@vercel/functions";
import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import type { PgTransactionConfig } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as { cqPool?: Pool };

// The pool connects as the restricted app role, so row-level security
// applies to every query it runs.
const pool = globalForDb.cqPool ?? createPool();
if (process.env.NODE_ENV !== "production") globalForDb.cqPool = pool;

// Vercel pauses an instance once it has answered, and a paused instance keeps its connections. All
// instances share about 15 of them, so they are closed after a few idle seconds, before the pause.
function createPool() {
  const p = new Pool({ connectionString: process.env.DATABASE_URL, max: 10, idleTimeoutMillis: 5_000, connectionTimeoutMillis: 15_000 });
  // A connection the database closed (see IDLE_LIMIT) must not crash the instance: the next query gets a new one.
  p.on("error", (err) => console.error("database connection lost", err.message));
  p.on("connect", (client) => client.on("error", () => {}));
  attachDatabasePool(p);
  return p;
}

/**
 * The database ends a transaction that sits idle this long. One left open by a paused instance used
 * to hold its connection for minutes; enough of them made every request in the app time out.
 * Never wait on the network inside withUser.
 */
const IDLE_LIMIT = "15s";

export const db = drizzle(pool, { schema });

export type Tx = Parameters<Parameters<NodePgDatabase<typeof schema>["transaction"]>[0]>[0];

/**
 * Runs `fn` in a transaction scoped to one student. Postgres policies read
 * `app.user_id`, so queries inside can only see and write that user's rows.
 */
export async function withUser<T>(userId: string, fn: (tx: Tx) => Promise<T>, config?: PgTransactionConfig): Promise<T> {
  const done = db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${userId}, true), set_config('idle_in_transaction_session_timeout', ${IDLE_LIMIT}, true)`);
    return fn(tx);
  }, config);
  // A page can be answered while this still runs: keep the instance awake until it is finished.
  waitUntil(done.catch(() => {}));
  return done;
}
