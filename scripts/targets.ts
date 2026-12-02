// Where the CLI sync scripts write. Both connect as the restricted app role, so
// row-level security limits every statement to one student's rows.
//
//   local  DATABASE_URL + CREDENTIALS_KEY from .env.local
//   live   LIVE_DATABASE_URL + LIVE_CREDENTIALS_KEY from ~/.jobtracker/live.env (private, never in the repo)
import { config, parse } from "dotenv";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Client } from "pg";

config({ path: ".env.local", quiet: true });

export const LIVE_ENV = join(homedir(), ".jobtracker", "live.env");

export function target(name: string) {
  if (name === "local") return { url: process.env.DATABASE_URL, key: process.env.CREDENTIALS_KEY };
  if (name === "live") {
    if (!existsSync(LIVE_ENV)) throw new Error(`No live settings: ${LIVE_ENV} is missing.`);
    const env = parse(readFileSync(LIVE_ENV));
    return { url: env.LIVE_DATABASE_URL, key: env.LIVE_CREDENTIALS_KEY };
  }
  throw new Error(`Unknown --target ${name} (use local or live)`);
}

/**
 * The owner connection, for migrations and admin set-up only (never the app).
 *   local  DATABASE_ADMIN_URL from .env.local
 *   live   LIVE_DATABASE_ADMIN_URL from ~/.jobtracker/live.env (Supabase: postgres.<ref> on port 5432)
 */
export function ownerUrl(name: string) {
  if (name === "local") return process.env.DATABASE_ADMIN_URL;
  if (name === "live") {
    if (!existsSync(LIVE_ENV)) throw new Error(`No live settings: ${LIVE_ENV} is missing.`);
    const url = parse(readFileSync(LIVE_ENV)).LIVE_DATABASE_ADMIN_URL;
    if (!url) throw new Error(`Add LIVE_DATABASE_ADMIN_URL (the Supabase postgres connection, port 5432) to ${LIVE_ENV}.`);
    return url;
  }
  throw new Error(`Unknown --target ${name} (use local or live)`);
}

/** Connects to the target, finds the student and opens a transaction scoped to them. */
export async function openForStudent(where: string, email: string) {
  const { url, key } = target(where);
  if (!url) throw new Error(`No database URL for the ${where} target.`);
  const c = new Client({ connectionString: url });
  await c.connect();
  try {
    const found = await c.query<{ id: string }>("select id from auth_find_user_by_email($1)", [email]);
    const uid = found.rows[0]?.id;
    if (!uid) throw new Error(`No JobTracker account for ${email} (${where}). Sign up first, then re-run.`);
    await c.query("begin");
    await c.query("select set_config('app.user_id', $1, true)", [uid]);
    return { c, uid, key };
  } catch (e) {
    await c.end();
    throw e;
  }
}

export function arg(name: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}
