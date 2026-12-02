import type { NextRequest } from "next/server";
import { getSession } from "@/lib/auth/session";

// Career-portal icons, fetched by our server from Google's favicon service so that students'
// browsers never contact Google (their IP address and the portals they use stay with us).
// Signed-in only, and only ever fetches google.com with a validated hostname, so it can't be
// used as an open proxy.

const HOST = /^(?=.{1,253}$)(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/;

export async function GET(req: NextRequest) {
  if (!(await getSession())) return new Response(null, { status: 401 });
  const domain = (req.nextUrl.searchParams.get("d") ?? "").trim().toLowerCase();
  if (!HOST.test(domain)) return new Response(null, { status: 400 });
  try {
    const res = await fetch(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`, {
      signal: AbortSignal.timeout(5000),
    });
    // Sites without an icon get Google's default globe with a 404 status: show it all the same.
    const type = res.headers.get("content-type") ?? "";
    if (!type.startsWith("image/")) return new Response(null, { status: 404 });
    const body = await res.arrayBuffer();
    if (body.byteLength > 100_000) return new Response(null, { status: 404 });
    return new Response(body, {
      headers: {
        "Content-Type": type,
        "Cache-Control": `private, max-age=${res.ok ? 604800 : 86400}`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}
