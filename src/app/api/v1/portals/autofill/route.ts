import { z } from "zod";
import { authed, noStoreJson as noStore, readJson } from "@/lib/api";
import { pageSite, findLoginForPage } from "@/lib/portal-autofill";
import { logAccess } from "@/lib/privacy-server";
import { rateLimit, TOO_MANY } from "@/lib/rate-limit";

// The Chrome extension asks for the saved login of the site it is on, to fill that site's
// sign-in form. It sends the page address (origin and path, no query) in the body, never in the
// URL. Only the portal on that same site can come back (see src/lib/portal-autofill.ts).
//
//   { url, check: true }  → is there a login here? `{ found, portal, loginEmail, loginUsername, hasPassword }`
//   { url }               → the same plus `password`, decrypted for this one response
//
// This is the only place a saved password leaves the server besides the owner's own
// reveal/copy in the web app. Session tokens only: AI agent keys are a different format and are
// refused by `authed`, and the MCP connector has no tool for this.

const Body = z.object({
  url: z.string().trim().min(1).max(2000),
  check: z.boolean().optional().default(false),
});

export async function POST(req: Request) {
  return authed(req, async (userId) => {
    const parsed = Body.safeParse(await readJson(req));
    if (!parsed.success) return noStore({ error: "Send the page address as `url`." }, 400);
    const site = pageSite(parsed.data.url);
    if (!site) return noStore({ error: "Saved logins are filled only on https pages." }, 400);

    const { check } = parsed.data;
    // Checks are cheap (no password); fills are limited harder.
    const allowed = check
      ? await rateLimit("autofill-check", userId, 240, 60 * 60)
      : await rateLimit("autofill-fill", userId, 60, 60 * 60);
    if (!allowed) return noStore({ error: TOO_MANY }, 429);

    const login = await findLoginForPage(userId, site, !check);
    if (!check && login.found && login.password !== undefined) await logAccess(userId, "portal_login_filled");
    return noStore(login);
  });
}
