import { baseUrl } from "@/lib/agent-auth";
import { oauthJson, preflight } from "@/lib/oauth-http";

// RFC 8414 authorization server metadata for the MCP connector's OAuth flow.
export function GET(req: Request) {
  const base = baseUrl(req);
  return oauthJson({
    issuer: base,
    authorization_endpoint: `${base}/oauth/authorize`,
    token_endpoint: `${base}/api/oauth/token`,
    registration_endpoint: `${base}/api/oauth/register`,
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none"],
    code_challenge_methods_supported: ["S256"],
    scopes_supported: ["read", "write"],
    service_documentation: `${base}/settings#ai-connections`,
  });
}
export const OPTIONS = preflight;
