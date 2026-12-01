import { baseUrl } from "@/lib/agent-auth";
import { oauthJson, preflight } from "@/lib/oauth-http";

// RFC 9728: tells MCP clients which authorization server protects /api/mcp.
// Served at /.well-known/oauth-protected-resource and /.well-known/oauth-protected-resource/api/mcp.
export function GET(req: Request) {
  const base = baseUrl(req);
  return oauthJson({
    resource: `${base}/api/mcp`,
    resource_name: "JobTracker",
    authorization_servers: [base],
    scopes_supported: ["read", "write"],
    bearer_methods_supported: ["header"],
  });
}
export const OPTIONS = preflight;
