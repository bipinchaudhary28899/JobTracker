// Applies db/migrations/*.sql in order, once each, using the owner connection.
//
//   npm run db:migrate                          local (.env.local DATABASE_ADMIN_URL)
//   npm run db:migrate -- --target live         live (~/.jobtracker/live.env LIVE_DATABASE_ADMIN_URL)
//   npm run db:migrate -- --target live --dry-run   list what would run, change nothing
//
// Each file runs in its own transaction, so a failure leaves that migration (and the ones after
// it) unapplied and the database as it was.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";
import { arg, ownerUrl } from "./targets";

async function main() {
  const where = arg("target") ?? "local";
  const dryRun = process.argv.includes("--dry-run");
  const url = ownerUrl(where);
  if (!url) throw new Error("DATABASE_ADMIN_URL is not set");
  const client = new Client({ connectionString: url });
  await client.connect();
  await client.query(
    "create table if not exists _migrations (name text primary key, applied_at timestamptz not null default now())",
  );
  const done = new Set(
    (await client.query<{ name: string }>("select name from _migrations")).rows.map((r) => r.name),
  );
  const dir = join(process.cwd(), "db", "migrations");
  const pending = readdirSync(dir).filter((f) => f.endsWith(".sql") && !done.has(f)).sort();
  if (!pending.length) console.log(`${where}: up to date`);
  for (const file of pending) {
    if (dryRun) {
      console.log(`${where}: would apply ${file}`);
      continue;
    }
    const sql = readFileSync(join(dir, file), "utf8");
    try {
      await client.query("begin");
      await client.query(sql);
      await client.query("insert into _migrations (name) values ($1)", [file]);
      await client.query("commit");
      console.log(`${where}: applied ${file}`);
    } catch (err) {
      await client.query("rollback");
      throw new Error(`${file} failed and was rolled back: ${err instanceof Error ? err.message : err}`);
    }
  }
  await client.end();
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
