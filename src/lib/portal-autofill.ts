import "server-only";
import { revalidatePath } from "next/cache";
import { sql } from "drizzle-orm";
import { withUser } from "@/db";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { boardFromUrl, findSamePortal, SHARED_ATS_HOST } from "@/lib/import-map";

// Saved-login autofill for the Chrome extension (POST /api/v1/portals/autofill and /autofill/save).
//
// The extension sends the address of the tab it is on. Only the one portal whose link, or whose
// sign-in page (login_origin), is on that same site can come back, so a page can never get the
// login of another site. Passwords leave the server only through findLoginForPage(); the MCP
// connector and the portals list never see them.

/** Plain http is allowed only for this computer (local development and the test fixture). */
const LOOPBACK = /^(localhost|127\.0\.0\.1|\[::1\])$|\.localhost$/;

export type PageSite = { origin: string; key: string; host: string };

/**
 * The site a URL belongs to: its host without "www." (and with the port, if any), plus the company
 * path on hiring sites many companies share ("jobs.lever.co/atlassian"). Null for anything that
 * isn't https (or http on this computer).
 */
export function pageSite(raw: string | null | undefined): PageSite | null {
  if (!raw) return null;
  let u: URL;
  try {
    u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const hostname = u.hostname.toLowerCase();
  if (u.protocol !== "https:" && !(u.protocol === "http:" && LOOPBACK.test(hostname))) return null;
  if (u.username || u.password) return null;
  const host = (u.port ? `${hostname}:${u.port}` : hostname).replace(/^www\./, "");
  const first = SHARED_ATS_HOST.test(hostname) ? u.pathname.split("/").filter(Boolean)[0]?.toLowerCase() : undefined;
  return first
    ? { origin: `${u.origin}/${first}`, key: `${host}/${first}`, host }
    : { origin: u.origin, key: host, host };
}

/** A portal name for a sign-in site with no portal yet: "Naukri", "Nvidia" (Workday), "Adobe". */
export function suggestedPortalName(site: PageSite) {
  const board = boardFromUrl(`https://${site.host}`);
  if (board) return board;
  const hostname = site.host.replace(/:\d+$/, "");
  // An IP address or a one-label host (localhost) has no company name in it.
  if (/^[\d.]+$|^\[|^[^.]+$/.test(hostname)) return site.host.slice(0, 120);
  const labels = hostname.split(".");
  let word: string;
  if (SHARED_ATS_HOST.test(site.host) && site.key.includes("/")) word = site.key.split("/")[1];
  else if (/myworkdayjobs\.com$|workday\.com$|icims\.com$|taleo\.net$|successfactors\.(com|eu)$/.test(site.host)) {
    word = labels[0].replace(/^careers?-|-careers?$/g, "");
  } else {
    // Second-level label: careers.adobe.com → adobe, jobs.example.co.in → example.
    const tail = labels.length > 2 && /^(co|com|net|org|ac|gov)$/.test(labels[labels.length - 2]) ? 3 : 2;
    word = labels[Math.max(0, labels.length - tail)];
  }
  word = (word || site.host).replace(/[-_]+/g, " ").trim();
  return word.replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 120);
}

type LoginRow = {
  id: string;
  name: string;
  url: string | null;
  ats: string | null;
  login_origin: string | null;
  login_email: string | null;
  login_username: string | null;
  has_password: boolean;
  updated: Date | null;
};

async function portalsWithSite(tx: Parameters<Parameters<typeof withUser>[1]>[0]) {
  return (
    await tx.execute<LoginRow>(sql`
      select id, name, url, ats, login_origin, login_email, login_username,
             (password_ciphertext is not null) as has_password, credentials_updated_at as updated
      from portals`)
  ).rows;
}

/** The single portal on this site: a matching sign-in page beats a matching portal link, then one with a password, then the newest. */
function bestOnSite(rows: LoginRow[], site: PageSite, needLogin: boolean) {
  const scored = rows
    .map((r) => {
      const bySignIn = pageSite(r.login_origin)?.key === site.key;
      const byLink = pageSite(r.url)?.key === site.key;
      return { r, score: bySignIn ? 2 : byLink ? 1 : 0 };
    })
    .filter(({ r, score }) => score > 0 && (!needLogin || r.has_password || r.login_email || r.login_username));
  scored.sort(
    (a, b) =>
      b.score - a.score ||
      Number(b.r.has_password) - Number(a.r.has_password) ||
      (b.r.updated ? new Date(b.r.updated).getTime() : 0) - (a.r.updated ? new Date(a.r.updated).getTime() : 0),
  );
  return scored[0]?.r ?? null;
}

export type PageLogin =
  | { found: false; suggestedName: string }
  | {
      found: true;
      portal: { id: string; name: string };
      loginEmail: string | null;
      loginUsername: string | null;
      hasPassword: boolean;
      /** Only when asked for (`withPassword`) and one is saved. */
      password?: string;
    };

/**
 * The saved login for the page at `pageUrl`, or `found: false`. With `withPassword` the password
 * is decrypted; the caller must send it only to the extension that asked.
 */
export async function findLoginForPage(userId: string, site: PageSite, withPassword: boolean): Promise<PageLogin> {
  const row = await withUser(userId, async (tx) => bestOnSite(await portalsWithSite(tx), site, true));
  if (!row) return { found: false, suggestedName: suggestedPortalName(site) };
  const base = {
    found: true as const,
    portal: { id: row.id, name: row.name },
    loginEmail: row.login_email,
    loginUsername: row.login_username,
    hasPassword: row.has_password,
  };
  if (!withPassword || !row.has_password) return base;
  const c = await withUser(userId, async (tx) =>
    (await tx.execute<{ c: string | null }>(sql`select password_ciphertext c from portals where id = ${row.id}`)).rows[0]?.c,
  );
  if (!c) return { ...base, hasPassword: false };
  return { ...base, password: decryptSecret(c, `${userId}:${row.id}`) };
}

export type SaveGenerated =
  | { ok: true; portal: { id: string; name: string }; created: boolean }
  | { ok: false; code: "has_password"; portal: { id: string; name: string } }
  | { ok: false; code: "not_found" };

/**
 * Saves a password the extension generated on a create-account page, encrypted, to the portal for
 * that site. Picks the portal like the rest of the app (one portal per company): the one already
 * on this site, else the same company by name or job board link, else a new portal. Refuses to
 * replace a saved password unless `replace` is set.
 */
export async function saveGeneratedLogin(
  userId: string,
  site: PageSite,
  input: { name?: string; username?: string; password: string; portalId?: string; replace: boolean },
): Promise<SaveGenerated> {
  const name = (input.name?.trim() || suggestedPortalName(site)).slice(0, 120);
  const username = input.username?.trim().slice(0, 200) || null;
  const isEmail = !!username && /^[^\s@]+@[^\s@]+$/.test(username);
  const result = await withUser(userId, async (tx): Promise<SaveGenerated> => {
    const rows = await portalsWithSite(tx);
    let target: LoginRow | null | undefined = input.portalId ? rows.find((r) => r.id === input.portalId) : null;
    if (input.portalId && !target) return { ok: false, code: "not_found" };
    target ??= bestOnSite(rows, site, false) ?? findSamePortal(rows, name, site.origin);
    if (target?.has_password && !input.replace) return { ok: false, code: "has_password", portal: { id: target.id, name: target.name } };

    let created = false;
    if (!target) {
      const inserted = await tx.execute<{ id: string }>(sql`
        insert into portals (name, url, category) values (${name}, ${site.origin + (site.key.includes("/") ? "" : "/")}, 'Company Careers')
        on conflict (user_id, name) do nothing returning id`);
      const id = inserted.rows[0]?.id;
      if (!id) return { ok: false, code: "not_found" };
      target = { id, name, url: site.origin, ats: null, login_origin: null, login_email: null, login_username: null, has_password: false, updated: null };
      created = true;
    }

    const ciphertext = encryptSecret(input.password, `${userId}:${target.id}`);
    await tx.execute(sql`
      update portals set
        password_ciphertext = ${ciphertext},
        login_origin = ${site.origin},
        login_email = ${isEmail ? username : sql`login_email`},
        login_username = ${!isEmail && username ? username : sql`login_username`},
        sign_in_method = coalesce(sign_in_method, 'Email + password'),
        credentials_updated_at = now()
      where id = ${target.id}`);
    return { ok: true, portal: { id: target.id, name: target.name }, created };
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
