import { z } from "zod";
import { authed, noStoreJson as noStore, readJson } from "@/lib/api";
import { pageSite, saveGeneratedLogin } from "@/lib/portal-autofill";
import { logAccess } from "@/lib/privacy-server";
import { rateLimit, TOO_MANY } from "@/lib/rate-limit";

// The Chrome extension saves a password it generated on a portal's create-account page:
//   { url, password, username?, name?, portalId?, replace? }
// The password is encrypted before it is stored and is never echoed back. If the portal already
// has a saved password the answer is 409 `has_password` unless `replace` is true.

const Body = z.object({
  url: z.string().trim().min(1).max(2000),
  password: z.string().min(8).max(500),
  username: z.string().trim().max(200).optional(),
  name: z.string().trim().max(120).optional(),
  portalId: z.uuid().optional(),
  replace: z.boolean().optional().default(false),
});

export async function POST(req: Request) {
  return authed(req, async (userId) => {
    const parsed = Body.safeParse(await readJson(req));
    if (!parsed.success) return noStore({ error: "Missing or invalid fields." }, 400);
    const site = pageSite(parsed.data.url);
    if (!site) return noStore({ error: "Passwords are saved only for https pages." }, 400);
    if (!(await rateLimit("autofill-save", userId, 20, 60 * 60))) return noStore({ error: TOO_MANY }, 429);

    const { password, username, name, portalId, replace } = parsed.data;
    const r = await saveGeneratedLogin(userId, site, { password, username, name, portalId, replace });
    if (!r.ok) {
      return r.code === "has_password"
        ? noStore({ error: `${r.portal.name} already has a saved password.`, code: r.code, portal: r.portal }, 409)
        : noStore({ error: "Portal not found.", code: r.code }, 404);
    }
    await logAccess(userId, "portal_password_saved");
    return noStore(r);
  });
}
