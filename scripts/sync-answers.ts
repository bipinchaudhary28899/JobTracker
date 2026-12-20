// Merges a private "base answers" file into one student's JobTracker profile, so the
// answers application forms ask for are ready to copy on the web and the Android app.
//
//   npm run sync:answers -- you@example.com [--file ~/jobs/application-answers.json] [--target local|live] [--overwrite] [--dry-run]
//
// File: { "profile": { ...any profile fields }, "answers": [{ "q": "...", "a": "..." }] }
// (the same fields as PATCH /api/v1/profile; validated with the same rules).
//
// Merge rules, so edits made in the app are never lost:
//   - Answers: questions missing from the profile are added (matched ignoring case and
//     spacing). A question that already exists keeps the app's answer, unless --overwrite.
//     Answers added in the app are always kept.
//   - Profile fields: only blank fields are filled, unless --overwrite.
// With no --target, both local and live (when ~/.jobtracker/live.env exists) are synced.
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { CandidateProfileSchema, EMPTY_PROFILE, type CandidateProfile } from "../src/lib/candidate-profile";
import { LIVE_ENV, arg, openForStudent } from "./targets";

const norm = (q: string) => q.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const blank = (v: unknown) => v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0);

function readBase(file: string) {
  if (!existsSync(file)) throw new Error(`Not found: ${file}`);
  const raw = JSON.parse(readFileSync(file, "utf8")) as { profile?: Record<string, unknown>; answers?: unknown };
  const profile = CandidateProfileSchema.omit({ answers: true }).partial().strict().parse(raw.profile ?? {});
  const answers = CandidateProfileSchema.shape.answers.parse(raw.answers ?? []);
  return { profile, answers };
}

async function syncOne(where: string, email: string, base: ReturnType<typeof readBase>, overwrite: boolean, dry: boolean) {
  const { c } = await openForStudent(where, email);
  try {
    const row = (await c.query("select * from candidate_profiles")).rows[0] as Record<string, unknown> | undefined;
    const snake = (k: string) => k.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`);
    // Numeric columns arrive as strings from pg; the schema coerces them back to numbers.
    const current = CandidateProfileSchema.parse(
      row
        ? Object.fromEntries(Object.keys(EMPTY_PROFILE).map((k) => [k, row[snake(k)] ?? (EMPTY_PROFILE as Record<string, unknown>)[k]]))
        : EMPTY_PROFILE,
    );

    const next: CandidateProfile = { ...current };
    const filled: string[] = [];
    for (const [k, v] of Object.entries(base.profile) as [keyof CandidateProfile, never][]) {
      if (blank(v)) continue;
      const have = current[k];
      if (overwrite ? JSON.stringify(have) !== JSON.stringify(v) : blank(have)) {
        (next as Record<string, unknown>)[k] = v;
        filled.push(k);
      }
    }

    const byQ = new Map(current.answers.map((a, i) => [norm(a.q), i]));
    const answers = [...current.answers];
    let added = 0;
    let updated = 0;
    for (const a of base.answers) {
      const i = byQ.get(norm(a.q));
      if (i === undefined) {
        byQ.set(norm(a.q), answers.push(a) - 1);
        added++;
      } else if (overwrite && answers[i].a !== a.a) {
        answers[i] = { q: answers[i].q, a: a.a };
        updated++;
      }
    }
    if (answers.length > 150) throw new Error(`That would make ${answers.length} saved answers; the limit is 150.`);
    next.answers = answers;

    if (filled.length || added || updated) {
      const cols = Object.keys(EMPTY_PROFILE);
      const values = cols.map((k) => {
        const v = (next as Record<string, unknown>)[k];
        return k === "answers" ? JSON.stringify(v) : v;
      });
      await c.query(
        `insert into candidate_profiles (${cols.map(snake).join(", ")}, updated_at)
         values (${cols.map((_, i) => `$${i + 1}`).join(", ")}, now())
         on conflict (user_id) do update set ${cols.map((k) => `${snake(k)} = excluded.${snake(k)}`).join(", ")}, updated_at = now()`,
        values,
      );
    }
    await c.query(dry ? "rollback" : "commit");
    console.log(
      `[${where}]${dry ? " Dry run, nothing saved:" : ""} ${added} answers added, ${updated} updated, ` +
      `${filled.length ? `filled ${filled.join(", ")}` : "no profile fields changed"}. ${answers.length} saved answers in total.`,
    );
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    await c.end();
  }
}

async function main() {
  const email = (arg("email") ?? process.argv.slice(2).find((a) => a.includes("@")))?.toLowerCase();
  if (!email) throw new Error("Usage: npm run sync:answers -- you@example.com [--file path] [--target local|live] [--overwrite] [--dry-run]");
  const file = (arg("file") ?? "~/jobs/application-answers.json").replace(/^~(?=\/)/, homedir());
  const base = readBase(file);
  const where = arg("target");
  const targets = where ? [where] : ["local", ...(existsSync(LIVE_ENV) ? ["live"] : [])];
  let failed = false;
  for (const t of targets) {
    try {
      await syncOne(t, email, base, process.argv.includes("--overwrite"), process.argv.includes("--dry-run"));
    } catch (e) {
      failed = true;
      console.error(`[${t}] ${e instanceof Error ? e.message : e}`);
    }
  }
  if (failed) process.exit(1);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
