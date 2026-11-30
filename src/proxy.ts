import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify } from "jose";

// Optimistic redirect only; every page and action re-checks the session
// (requireUser) and Postgres row-level security enforces tenant isolation.
const PUBLIC = ["/login", "/signup", "/api/auth"];

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isPublic = PUBLIC.some((p) => pathname === p || pathname.startsWith(p + "/"));
  const token = req.cookies.get("cq_session")?.value;
  let signedIn = false;
  if (token && process.env.SESSION_SECRET) {
    try {
      await jwtVerify(token, new TextEncoder().encode(process.env.SESSION_SECRET));
      signedIn = true;
    } catch {}
  }
  if (!signedIn && !isPublic) return NextResponse.redirect(new URL("/login", req.url));
  if (signedIn && (pathname === "/login" || pathname === "/signup"))
    return NextResponse.redirect(new URL("/", req.url));
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|ico)$).*)"],
};
