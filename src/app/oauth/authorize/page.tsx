import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AccountGuard } from "@/components/account-guard";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { requireSignedIn, requireUser } from "@/lib/auth/session";
import { featureAccess } from "@/lib/billing";
import { getClient, parseScopes } from "@/lib/oauth";
import { approveAuthorization, denyAuthorization } from "@/lib/oauth-actions";
import { getProfile } from "@/lib/data";
import { hasCurrentConsent } from "@/lib/privacy";

export const instant = false;
export const metadata: Metadata = { title: "Connect an AI agent" };

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

function Problem({ message }: { message: string }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-6">
      <Logo />
      <h1 className="text-xl font-semibold">This connection link isn&rsquo;t valid</h1>
      <p className="text-sm text-muted-foreground">{message} Start the connection again from your AI app.</p>
    </main>
  );
}

/** "Allow <client> to use your JobTracker?" — the OAuth consent step for the MCP connector. */
export default async function AuthorizePage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const client = await getClient(one(sp.client_id));
  const redirectUri = one(sp.redirect_uri);
  // Never redirect anywhere until the client and its exact redirect URI check out.
  if (!client) return <Problem message="The app asking for access isn't registered." />;
  if (!client.redirect_uris.includes(redirectUri)) return <Problem message="The return address doesn't match the app's registration." />;

  const state = one(sp.state);
  const fail = (error: string, description: string) => {
    const url = new URL(redirectUri);
    url.searchParams.set("error", error);
    url.searchParams.set("error_description", description);
    if (state) url.searchParams.set("state", state);
    redirect(url.toString());
  };
  if (one(sp.response_type) !== "code") fail("unsupported_response_type", "Only response_type=code is supported");
  const challenge = one(sp.code_challenge);
  if (one(sp.code_challenge_method) !== "S256" || !/^[A-Za-z0-9_-]{43,128}$/.test(challenge)) fail("invalid_request", "PKCE with S256 is required");

  // Agree to the privacy notice first, then come straight back here.
  const signedIn = await requireSignedIn();
  if (!hasCurrentConsent(signedIn.consentVersion)) {
    const here = `/oauth/authorize?${new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (v === undefined ? [] : [[k, one(v)]])))}`;
    redirect(`/consent?next=${encodeURIComponent(here)}`);
  }
  const { userId } = await requireUser();
  const access = await featureAccess(userId, "ai_connections");
  if (!access.allowed)
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-6">
        <Logo />
        <h1 className="text-xl font-semibold">AI connections need Premium</h1>
        <p className="text-sm text-muted-foreground">
          Connecting {client.client_name} to JobTracker is part of the Premium plan. Request Premium in{" "}
          <a href="/settings#plan" className="underline underline-offset-4">Settings › Plan</a>, then start the connection again from {client.client_name}.
        </p>
      </main>
    );
  const me = await getProfile(userId);
  const wantsWrite = parseScopes(one(sp.scope)).includes("write");
  const host = new URL(redirectUri).host;

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-10">
      <AccountGuard key={userId} account={userId} email={me.email} />
      <Logo />
      <div className="surface mt-8 rounded-xl border border-border p-6">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">Connect an AI agent</p>
        <h1 className="mt-1 text-xl font-semibold">Allow <span className="text-primary">{client.client_name}</span> to use your JobTracker?</h1>
        <p className="mt-2 text-sm text-muted-foreground">Signed in as {me.email}.</p>

        <form className="mt-5 space-y-4">
          <input type="hidden" name="client_id" value={client.client_id} />
          <input type="hidden" name="redirect_uri" value={redirectUri} />
          <input type="hidden" name="code_challenge" value={challenge} />
          <input type="hidden" name="state" value={state} />
          <input type="hidden" name="allow_write" value={wantsWrite ? "1" : "0"} />

          <ul className="space-y-3 text-sm">
            <li className="flex gap-3 rounded-lg border border-border p-3">
              <span className="mt-0.5 size-2 shrink-0 rounded-full bg-primary" />
              <span><span className="font-medium">Read</span> your profile, saved answers and applications, so it can fill job forms for you.</span>
            </li>
            {wantsWrite && (
              <li>
                <label className="flex cursor-pointer gap-3 rounded-lg border border-border p-3 hover:bg-accent/40">
                  <input type="checkbox" name="write" defaultChecked className="mt-0.5 size-4 accent-[var(--signal)]" />
                  <span><span className="font-medium">Make changes:</span> log applications, update their status, save new answers and log activity.</span>
                </label>
              </li>
            )}
          </ul>
          <p className="text-xs text-muted-foreground">
            It can&rsquo;t delete anything, see your saved portal passwords, or change your account. You can disconnect it any
            time in Settings &rsaquo; AI connections, and everything it changes is listed there.
          </p>

          <div className="flex gap-2 pt-1">
            <Button formAction={approveAuthorization} className="flex-1">Allow</Button>
            <Button formAction={denyAuthorization} variant="outline" className="flex-1">Cancel</Button>
          </div>
          <p className="text-center text-[11px] text-muted-foreground">You&rsquo;ll be sent back to {host}.</p>
        </form>
      </div>
    </main>
  );
}
