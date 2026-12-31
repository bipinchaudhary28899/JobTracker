// Gives an account admin rights and sets the admin panel's own username and password, or takes both
// away. There is deliberately no way to do this from the app: it needs the owner connection.
//
//   npm run admin -- you@example.com                  local
//   npm run admin -- you@example.com --target live    live
//   npm run admin -- you@example.com --sql            changes nothing: prints the SQL to run yourself
//                                                     (for the Supabase SQL editor; it holds a hash, not the password)
//   npm run admin -- you@example.com --revoke         back to a normal account, and the panel login is deleted
//
// It asks for the username and password, so they never end up in the shell history, the code or the
// repository. Running it again replaces them and ends every open panel session.
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import bcrypt from "bcryptjs";
import { Client } from "pg";
import { adminLoginProblem } from "../src/lib/admin-credentials";
import { arg, ownerUrl } from "./targets";

/** Asks each question in turn. What is typed for a hidden one isn't shown. */
async function askFor<K extends string>(questions: { key: K; text: string; hidden?: boolean }[]) {
  let hide = false;
  const output = new Writable({ write(chunk, _enc, done) { if (!hide) process.stdout.write(chunk); done(); } });
  const rl = createInterface({ input: process.stdin, output, terminal: process.stdin.isTTY });
  const lines = rl[Symbol.asyncIterator]();
  const answers = {} as Record<K, string>;
  for (const q of questions) {
    process.stdout.write(q.text);
    hide = !!q.hidden;
    answers[q.key] = (await lines.next()).value ?? "";
    hide = false;
    if (q.hidden) process.stdout.write("\n");
  }
  rl.close();
  return answers;
}

const quote = (s: string) => `'${s.replaceAll("'", "''")}'`;

async function main() {
  const email = process.argv.slice(2).find((a) => a.includes("@"))?.trim().toLowerCase();
  if (!email) throw new Error("Usage: npm run admin -- you@example.com [--target live] [--sql] [--revoke]");
  const where = arg("target") ?? "local";
  const revoke = process.argv.includes("--revoke");
  const printSql = process.argv.includes("--sql");
  const url = printSql ? null : ownerUrl(where);
  if (!printSql && !url) throw new Error("No owner connection for " + where);

  let username = "", hash = "";
  if (!revoke) {
    const a = await askFor([
      { key: "username", text: "Admin panel username: " },
      { key: "password", text: "Admin panel password (not shown): ", hidden: true },
      { key: "again", text: "The same password again: ", hidden: true },
    ]);
    username = a.username.trim().toLowerCase();
    const problem = adminLoginProblem(username, a.password) ?? (a.password === a.again ? null : "The passwords don't match.");
    if (problem) throw new Error(problem);
    hash = await bcrypt.hash(a.password, 12);
  }

  if (printSql) {
    console.log("\nRun this in the database's SQL editor:\n");
    console.log(revoke
      ? `delete from admin_logins where user_id = (select id from users where email = ${quote(email)});\nupdate users set role = 'user' where email = ${quote(email)};`
      : `update users set role = 'admin' where email = ${quote(email)};\n` +
        `insert into admin_logins (user_id, username, password_hash)\n  select id, ${quote(username)}, ${quote(hash)} from users where email = ${quote(email)}\n` +
        `on conflict (user_id) do update set username = excluded.username, password_hash = excluded.password_hash, changed_at = now();`);
    return;
  }

  const c = new Client({ connectionString: url! });
  await c.connect();
  try {
    await c.query("begin");
    const r = await c.query<{ id: string }>("update users set role = $1 where email = $2 returning id", [revoke ? "user" : "admin", email]);
    if (!r.rowCount) throw new Error(`No account for ${email} on ${where}. Sign up first.`);
    if (revoke) await c.query("delete from admin_logins where user_id = $1", [r.rows[0].id]);
    else await c.query(
      `insert into admin_logins (user_id, username, password_hash) values ($1, $2, $3)
       on conflict (user_id) do update set username = excluded.username, password_hash = excluded.password_hash, changed_at = now()`,
      [r.rows[0].id, username, hash],
    );
    await c.query("commit");
  } finally {
    await c.end();
  }
  console.log(revoke
    ? `${where}: ${email} is a normal account now, and its admin panel login is gone.`
    : `${where}: ${email} is an admin. Sign in to the panel at /admin/login with the username and password you just set.`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
