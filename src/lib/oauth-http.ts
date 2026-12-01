import "server-only";

// Shared response helpers for the public OAuth / discovery endpoints (no cookies; open CORS).
export const OAUTH_CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Mcp-Protocol-Version",
};

export const oauthJson = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", Pragma: "no-cache", ...OAUTH_CORS },
  });

export const preflight = () => new Response(null, { status: 204, headers: OAUTH_CORS });
