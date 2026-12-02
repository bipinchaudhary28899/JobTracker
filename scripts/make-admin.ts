// Gives an account admin rights (the /admin page), or takes them away. There is deliberately no
// way to do this from the app: it needs the owner connection.
//
//   npm run admin -- you@example.com                  local
//   npm run admin -- you@example.com --target live    live
//   npm run admin -- you@example.com --revoke         back to a normal account
import { Client } from "pg";
import { arg, ownerUrl } from "./targets";

async function main() {
  const email = process.argv.slice(2).find((a) => a.includes("@"))?.trim().toLowerCase();
  if (!email) throw new Error("Usage: npm run admin -- you@example.com [--target live] [--revoke]");
  const where = arg("target") ?? "local";
  const role = process.argv.includes("--revoke") ? "user" : "admin";
  const url = ownerUrl(where);
  if (!url) throw new Error("No owner connection for " + where);
  const c = new Client({ connectionString: url });
  await c.connect();
  const r = await c.query<{ email: string; role: string }>("update users set role = $1 where email = $2 returning email, role", [role, email]);
  await c.end();
  if (!r.rowCount) throw new Error(`No account for ${email} on ${where}. Sign up first.`);
  console.log(`${where}: ${r.rows[0].email} is now ${r.rows[0].role === "admin" ? "an admin" : "a normal account"}.`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
