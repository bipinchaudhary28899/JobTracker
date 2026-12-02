import { registerClient } from "@/lib/oauth";
import { oauthJson, preflight } from "@/lib/oauth-http";
import { clientIp, rateLimit } from "@/lib/rate-limit";

// RFC 7591 dynamic client registration. Clients are public (no secret) and must use PKCE;
// registering grants nothing by itself: the student still signs in and approves.
export async function POST(req: Request) {
  // Registration is open to anyone (RFC 7591), so cap it per IP to keep the table from being flooded.
  if (!(await rateLimit("oauth-register", await clientIp(), 20, 60 * 60)))
    return oauthJson({ error: "slow_down", error_description: "Too many registrations. Try again later." }, 429);
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return oauthJson({ error: "invalid_client_metadata", error_description: "Body must be JSON" }, 400);
  }
  let r: Awaited<ReturnType<typeof registerClient>>;
  try {
    r = await registerClient(body);
  } catch (err) {
    console.error("oauth register failed", err);
    return oauthJson({ error: "server_error", error_description: "Registration failed. Try again." }, 500);
  }
  if ("error" in r) return oauthJson({ error: "invalid_redirect_uri", error_description: r.error }, 400);
  return oauthJson(
    {
      client_id: r.client.client_id,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: r.client.client_name,
      redirect_uris: r.client.redirect_uris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      scope: "read write",
    },
    201,
  );
}
export const OPTIONS = preflight;
