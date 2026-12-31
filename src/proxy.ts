import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify } from "jose";
import { ACCOUNT_HEADER, fromAnotherAccount, REFUSED_CODE, REFUSED_HEADER, REFUSED_MESSAGE } from "@/lib/account-guard";

// Optimistic redirect only; every page and action re-checks the session
// (requireUser) and Postgres row-level security enforces tenant isolation.
// /api/mcp and /api/oauth authenticate with agent keys / OAuth themselves; /.well-known is discovery metadata.
// /privacy is the public notice and contact form; /consent finishes a first Google sign-in.
// /admin has its own sign-in (admin-session.ts): its pages send anyone without one to /admin/login.
// /w/<token> is one person's year wrap, opened from the Android app with a link that soon ends.
// /s/<link> is a public "Share my journey" card (a signed snapshot the student chose to share).
const PUBLIC = ["/login", "/signup", "/privacy", "/consent", "/admin", "/s", "/w", "/r", "/api/r", "/api/auth", "/api/v1", "/downloads", "/api/mcp", "/api/oauth", "/.well-known"];

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
  "Access-Control-Allow-Headers": `Authorization, Content-Type, ${ACCOUNT_HEADER}, x-jt-admin`,
};

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  // Mobile API: token auth (no cookies), so CORS can be open for the Expo web preview.
  if (pathname.startsWith("/api/v1")) {
    if (req.method === "OPTIONS") return new NextResponse(null, { status: 204, headers: CORS });
    const res = NextResponse.next();
    for (const [k, v] of Object.entries(CORS)) res.headers.set(k, v);
    return res;
  }
  // The panel's pages check their own sign-in again (requireAdmin); this only saves a visitor without one the wait.
  if ((pathname === "/admin" || pathname.startsWith("/admin/")) && pathname !== "/admin/login" && !req.cookies.has("cq_admin"))
    return NextResponse.redirect(new URL("/admin/login", req.url));
  const isPublic = PUBLIC.some((p) => pathname === p || pathname.startsWith(p + "/"));
  // The Android app sends its session as a Bearer header (no cookies). Accept it for /api/* routes
  // (exports, backup, resumes); the handlers re-verify it with requireUser like a cookie session.
  const bearer = pathname.startsWith("/api/") ? req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1] : undefined;
  const token = req.cookies.get("cq_session")?.value ?? bearer;
  let signedIn = false;
  let userId: unknown;
  if (token && process.env.SESSION_SECRET) {
    try {
      userId = (await jwtVerify(token, new TextEncoder().encode(process.env.SESSION_SECRET))).payload.userId;
      signedIn = true;
    } catch {}
  }
  // A page opened for one account, saving after this browser signed in to another: refuse before anything runs.
  if (signedIn && fromAnotherAccount(req.method, req.headers.get(ACCOUNT_HEADER), userId))
    return NextResponse.json({ ok: false, error: REFUSED_MESSAGE, code: REFUSED_CODE }, { status: 409, headers: { [REFUSED_HEADER]: "1", "Cache-Control": "no-store" } });
  if (!signedIn && !isPublic) {
    const res = NextResponse.redirect(new URL("/login", req.url));
    // Come back to the "Allow Claude?" page after signing in (read once by afterSignInPath()).
    if (pathname === "/oauth/authorize") {
      res.cookies.set("cq_next", pathname + req.nextUrl.search, {
        httpOnly: true, sameSite: "lax", path: "/", maxAge: 600, secure: req.nextUrl.protocol === "https:",
      });
    }
    return res;
  }
  // /login?switch=1 is the account menu's "Switch account": signed in, picking another saved account.
  const switching = pathname === "/login" && req.nextUrl.searchParams.get("switch") === "1";
  if (signedIn && !switching && (pathname === "/login" || pathname === "/signup"))
    return NextResponse.redirect(new URL("/", req.url));
  return NextResponse.next();
}

export const config = {
  // The web app manifest must load signed out: browsers fetch it without cookies when installing the site.
  // So must the year wrap's music (.m4a): people coming from the Android app aren't signed in in their browser.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|.*\\.(?:svg|png|jpg|webp|ico|m4a)$).*)"],
};
