// Loads a LinkedIn post analysis into one student's account.
//
//   npm run import:linkedin -- --email you@example.com --file /path/to/linkedin.json [--target local|live] [--dry-run]
//
// The file: { posts: [...], report: {...} }, with the fields of src/lib/linkedin-store.ts. Keep it outside the
// repository: it's private. Re-running is safe: posts are matched by link and get what the file says.
// Connects as the restricted app role, in one transaction, so it changes only this student's rows, all or nothing.
import { readFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/node-postgres";
import { savePosts, saveReport } from "../src/lib/linkedin-store";
import { arg, openForStudent } from "./targets";

type File = { posts?: unknown[]; report?: unknown };

async function main() {
  const email = arg("email")?.toLowerCase(), file = arg("file"), where = arg("target") ?? "local";
  const dryRun = process.argv.includes("--dry-run");
  if (!email || !file) throw new Error("Usage: --email you@example.com --file linkedin.json [--target local|live] [--dry-run]");
  const data = JSON.parse(readFileSync(file, "utf8")) as File;
  const { c } = await openForStudent(where, email);
  try {
    const db = drizzle({ client: c });
    if (data.posts?.length) {
      const r = await savePosts(db, data.posts);
      console.log(`Posts: ${r.added} added, ${r.updated} updated`);
    }
    if (data.report) { await saveReport(db, data.report); console.log("Findings saved"); }
    await c.query(dryRun ? "rollback" : "commit");
    console.log(dryRun ? `Dry run on ${where}: nothing was changed.` : `Saved on ${where}.`);
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    await c.end();
  }
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
