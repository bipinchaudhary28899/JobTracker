import { authed, json, noStoreJson, readJson } from "@/lib/api";
import { checkAdminLogin } from "@/lib/admin-session";

/** `{ username, password }` of the admin panel → `{ token }`, to send as X-JT-Admin. Lasts 8 hours. */
export async function POST(req: Request) {
  return authed(req, async () => {
    const b = await readJson(req);
    const r = await checkAdminLogin(String(b.username ?? ""), String(b.password ?? ""));
    return r.ok ? noStoreJson({ token: r.token }) : json({ error: r.error }, 400);
  });
}
