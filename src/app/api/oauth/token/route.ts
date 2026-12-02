import { ACCESS_TOKEN_TTL_S, createAgentKey, refreshAgentKey } from "@/lib/agent-auth";
import { getClient, redeemAuthorizationCode } from "@/lib/oauth";
import { oauthJson, preflight } from "@/lib/oauth-http";
import { clientIp, rateLimit } from "@/lib/rate-limit";

// RFC 6749 token endpoint: authorization_code (with PKCE) and refresh_token grants.
// Access tokens are JobTracker agent keys that live a day; refresh tokens last 90 days and
// are single-use (each refresh returns a new one). Revoking the connection in Settings kills both.

async function params(req: Request): Promise<Record<string, string>> {
  const type = req.headers.get("content-type") ?? "";
  try {
    if (type.includes("application/json")) {
      const body = (await req.json()) as Record<string, unknown>;
      return Object.fromEntries(Object.entries(body).map(([k, v]) => [k, typeof v === "string" ? v : String(v ?? "")]));
    }
    return Object.fromEntries(new URLSearchParams(await req.text()));
  } catch {
    return {};
  }
}

const fail = (error: string, description: string, status = 400) => oauthJson({ error, error_description: description }, status);

export async function POST(req: Request) {
  if (!(await rateLimit("oauth-token", await clientIp(), 60, 10 * 60)))
    return fail("slow_down", "Too many token requests. Try again in a few minutes.", 429);
  try {
    return await exchange(req);
  } catch (err) {
    console.error("oauth token failed", err);
    return fail("server_error", "Something went wrong. Try again.", 500);
  }
}

async function exchange(req: Request) {
  const p = await params(req);
  const client = await getClient(p.client_id);
  if (!client) return fail("invalid_client", "Unknown client_id", 401);

  if (p.grant_type === "authorization_code") {
    if (!p.redirect_uri || !client.redirect_uris.includes(p.redirect_uri)) return fail("invalid_grant", "redirect_uri does not match");
    const granted = await redeemAuthorizationCode(p.code ?? "", client.client_id, p.redirect_uri, p.code_verifier ?? "");
    if (!granted) return fail("invalid_grant", "The code is invalid, expired, already used, or the PKCE verifier doesn't match");
    const k = await createAgentKey(granted.userId, {
      name: client.client_name, scopes: granted.scopes, expiresInSeconds: ACCESS_TOKEN_TTL_S,
      source: "oauth", clientId: client.client_id, withRefresh: true,
    });
    return oauthJson({ access_token: k.key, token_type: "Bearer", expires_in: ACCESS_TOKEN_TTL_S, refresh_token: k.refreshToken, scope: k.scopes.join(" ") });
  }

  if (p.grant_type === "refresh_token") {
    const r = await refreshAgentKey(p.refresh_token ?? "", client.client_id);
    if (!r) return fail("invalid_grant", "The refresh token is invalid, expired, revoked or already used");
    return oauthJson({ access_token: r.key, token_type: "Bearer", expires_in: ACCESS_TOKEN_TTL_S, refresh_token: r.refreshToken, scope: r.scopes.join(" ") });
  }

  return fail("unsupported_grant_type", "Use authorization_code or refresh_token");
}
export const OPTIONS = preflight;
