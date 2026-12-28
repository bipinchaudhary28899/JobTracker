import type { NextRequest } from "next/server";

/** Whether a request that changes something comes from JobTracker's own pages. */
export function sameOrigin(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (!origin) return req.headers.get("sec-fetch-site") !== "cross-site";
  try {
    const host = new URL(origin).host;
    const allowed = [req.headers.get("x-forwarded-host"), req.headers.get("host")];
    if (process.env.APP_URL) allowed.push(new URL(process.env.APP_URL).host);
    return allowed.includes(host);
  } catch {
    return false;
  }
}
