// Loads a LinkedIn post analysis and drafts, with their pictures, into one student's account.
//
//   npm run import:linkedin -- --email you@example.com --file /path/to/linkedin.json [--target local|live] [--dry-run]
//
// The file: { posts: [...], report: {...}, drafts: [{ ...draft, image: "picture.png" }] }, with the fields of
// src/lib/linkedin-store.ts. Pictures are read from the file's own folder. Keep it outside the repository: it's private.
// Re-running is safe: posts are matched by link and drafts by title, and both get what the file says.
// Connects as the restricted app role, in one transaction, so it changes only this student's rows, all or nothing.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { saveDraft, saveImage, savePosts, saveReport } from "../src/lib/linkedin-store";
import { arg, openForStudent } from "./targets";

type File = { posts?: unknown[]; report?: unknown; drafts?: (Record<string, unknown> & { title: string; image?: string })[] };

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
    for (const { image, ...draft } of data.drafts ?? []) {
      const known = (await db.execute<{ id: string }>(sql`select id from linkedin_drafts where title = ${draft.title} order by created_at desc limit 1`)).rows[0]?.id ?? null;
      const id = await saveDraft(db, known, draft);
      if (image) await saveImage(db, id, readFileSync(resolve(dirname(file), image)));
      console.log(`Draft ${known ? "updated" : "added"}: ${draft.title}${image ? " (with picture)" : ""}`);
    }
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
