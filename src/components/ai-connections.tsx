"use client";

import { useState, useTransition } from "react";
import { Check, Copy, KeyRound, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { NativeSelect } from "@/components/native-select";
import { Section } from "@/components/settings-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createAgentKeyAction, revokeAgentKeyAction } from "@/lib/agent-actions";
import { cn } from "@/lib/utils";

// Labels ("5 min ago", "until 1 Mar 2027", active/expired) are worked out on the server in the
// student's time zone, so the server and browser render the same text.
export type AgentKeyRow = {
  id: string; name: string; prefix: string; scopes: string[]; source: string;
  state: "active" | "expired" | "revoked"; lastUsed: string; validity: string;
};
export type AgentEventRow = { id: string; agent: string; summary: string; when: string };

const day = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

// Older browsers and plain-http LAN addresses block the Clipboard API; fall back to a selection copy.
async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    const el = document.createElement("textarea");
    el.value = value;
    el.style.cssText = "position:fixed;top:-1000px;opacity:0";
    document.body.appendChild(el);
    el.select();
    try { return document.execCommand("copy"); } catch { return false; } finally { el.remove(); }
  }
}

function CopyField({ value, label, secret = false }: { value: string; label: string; secret?: boolean }) {
  const [done, setDone] = useState(false);
  return (
    <div className={cn("flex items-center gap-2 rounded-lg border px-3 py-2", secret ? "border-primary/40 bg-primary/5" : "border-border bg-accent/30")}>
      <code className="min-w-0 flex-1 truncate font-mono text-xs" title={secret ? undefined : value}>{value}</code>
      <Button
        type="button" variant="ghost" size="icon" className="size-7 shrink-0" aria-label={`Copy ${label}`}
        onClick={async () => {
          if (await copyText(value)) {
            setDone(true);
            toast.success(`${label} copied`);
            setTimeout(() => setDone(false), 1500);
          } else toast.error("Couldn't copy. Select the text instead.");
        }}
      >
        {done ? <Check className="size-3.5 text-emerald-400" /> : <Copy className="size-3.5" />}
      </Button>
    </div>
  );
}

export function AiConnections({ connectorUrl, keys, events, locked = false }: { connectorUrl: string; keys: AgentKeyRow[]; events: AgentEventRow[]; locked?: boolean }) {
  const [pending, start] = useTransition();
  const [created, setCreated] = useState<{ key: string; name: string; expiresAt: string } | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [tab, setTab] = useState<"claude" | "code">("claude");
  const active = keys.filter((k) => k.state === "active");
  const inactive = keys.filter((k) => k.state !== "active").slice(0, 5);

  const revoke = (k: AgentKeyRow) => {
    if (!confirm(`Disconnect "${k.name}"? Any agent using it loses access immediately.`)) return;
    start(async () => {
      try {
        const r = await revokeAgentKeyAction(k.id);
        if (r.ok) toast.success(`${k.name} disconnected`);
        else toast.error("Couldn't revoke that key.");
      } catch {
        toast.error("Couldn't reach the server. The key is still active; try again.");
      }
    });
  };

  return (
    <Section
      id="ai-connections"
      title="AI connections"
      description="Let Claude or another AI agent read your profile and saved answers to fill job applications, and log what it applied to. Only agents you connect here can get in."
    >
      <div className="space-y-6">
        {locked && (
          <div className="rounded-lg border border-primary/40 bg-primary/5 p-3 text-sm">
            <p className="font-medium">AI connections are part of Premium.</p>
            <p className="mt-0.5 text-muted-foreground">
              Agents can&rsquo;t reach your data until you&rsquo;re on Premium. Request it under <a href="#plan" className="underline underline-offset-4">Plan</a>. You can still disconnect agents below.
            </p>
          </div>
        )}
        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">Connector URL (MCP)</p>
          <CopyField value={connectorUrl} label="Connector URL" />
        </div>

        <div className="rounded-lg border border-border">
          <div className="flex border-b border-border text-sm">
            {([["claude", "Claude app / claude.ai"], ["code", "Claude Code & other agents"]] as const).map(([k, label]) => (
              <button
                key={k} type="button" onClick={() => setTab(k)}
                className={cn("flex-1 px-3 py-2 transition-colors", tab === k ? "bg-accent/50 font-medium" : "text-muted-foreground hover:text-foreground")}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="p-4 text-sm">
            {tab === "claude" ? (
              <ol className="list-decimal space-y-1.5 pl-5 text-muted-foreground">
                <li>In Claude, open <span className="text-foreground">Settings › Connectors</span> and choose <span className="text-foreground">Add custom connector</span>.</li>
                <li>Name it <span className="text-foreground">JobTracker</span> and paste the connector URL above.</li>
                <li>Click <span className="text-foreground">Connect</span>. JobTracker opens: sign in if asked and press <span className="text-foreground">Allow</span>.</li>
                <li>In a chat, turn JobTracker on and ask, e.g. &ldquo;Fill this job application for me&rdquo; or &ldquo;Log that I applied&rdquo;.</li>
              </ol>
            ) : (
              <div className="space-y-2 text-muted-foreground">
                <p>Create a key below, then add the connector with it. In Claude Code:</p>
                <CopyField value={`claude mcp add --transport http jobtracker ${connectorUrl} --header "Authorization: Bearer ${created?.key ?? "<your key>"}"`} label="Command" />
                <p className="text-xs">Any MCP client works the same way: the URL above plus an <code className="font-mono">Authorization: Bearer</code> header with your key.</p>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium">Connected agents and keys</p>
            {!showForm && !locked && (
              <Button variant="outline" size="sm" className="h-8" onClick={() => { setShowForm(true); setCreated(null); }}>
                <Plus /> Create key
              </Button>
            )}
          </div>

          {created && (
            <div className="space-y-2 rounded-lg border border-primary/40 bg-primary/5 p-3">
              <p className="text-sm font-medium">Copy your key now: it won&rsquo;t be shown again.</p>
              <CopyField value={created.key} label="Key" secret />
              <p className="text-xs text-muted-foreground">&ldquo;{created.name}&rdquo; works until {day(created.expiresAt)}. Treat it like a password: anyone with it can act as you in JobTracker within its access.</p>
            </div>
          )}

          {showForm && (
            <form
              className="grid gap-2 rounded-lg border border-border p-3 sm:grid-cols-[1fr_auto_auto_auto]"
              action={(fd) => start(async () => {
                try {
                  const r = await createAgentKeyAction(fd);
                  if (r.ok) {
                    setCreated(r);
                    setShowForm(false);
                    setTab("code");
                    toast.success("Key created");
                  } else toast.error(r.error);
                } catch {
                  toast.error("Couldn't reach the server. No key was created.");
                }
              })}
            >
              <Input name="name" placeholder="Name, e.g. Claude Code on my laptop" maxLength={80} required aria-label="Key name" />
              <NativeSelect name="access" defaultValue="write" aria-label="Access">
                <option value="write">Read &amp; write</option>
                <option value="read">Read only</option>
              </NativeSelect>
              <NativeSelect name="days" defaultValue="90" aria-label="Expires after">
                <option value="30">30 days</option>
                <option value="90">90 days</option>
                <option value="365">1 year</option>
              </NativeSelect>
              <div className="flex gap-2">
                <Button type="submit" disabled={pending}>{pending && <Loader2 className="animate-spin" />}Create</Button>
                <Button type="button" variant="ghost" onClick={() => setShowForm(false)}>Cancel</Button>
              </div>
            </form>
          )}

          <ul className="divide-y divide-border rounded-lg border border-border">
            {active.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5">
                <KeyRound className="size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5 text-sm">
                    <span className="truncate font-medium">{k.name}</span>
                    <span className={cn("rounded border px-1 text-[10px]", k.scopes.includes("write") ? "border-primary/30 bg-primary/10 text-primary" : "border-border text-muted-foreground")}>
                      {k.scopes.includes("write") ? "Read & write" : "Read only"}
                    </span>
                    <span className="rounded border border-border px-1 text-[10px] text-muted-foreground">{k.source === "oauth" ? "Connected app" : `Key ${k.prefix}…`}</span>
                  </p>
                  <p className="text-xs text-muted-foreground">Last used {k.lastUsed} · {k.validity}</p>
                </div>
                <Button variant="ghost" size="sm" className="h-7 text-xs text-muted-foreground hover:text-rose-400" disabled={pending} onClick={() => revoke(k)}>
                  Revoke
                </Button>
              </li>
            ))}
            {!active.length && <li className="px-3 py-4 text-sm text-muted-foreground">No agents connected yet.</li>}
          </ul>
          {inactive.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Ended: {inactive.map((k) => `${k.name} (${k.state})`).join(", ")}.
            </p>
          )}
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium">What agents did</p>
          {events.length ? (
            <ul className="divide-y divide-border rounded-lg border border-border text-sm">
              {events.map((e) => (
                <li key={e.id} className="flex items-baseline gap-3 px-3 py-2">
                  <span className="w-20 shrink-0 text-xs text-muted-foreground">{e.when}</span>
                  <span className="min-w-0 flex-1"><span className="font-medium">{e.agent}</span> <span className="text-muted-foreground">·</span> {e.summary}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Nothing yet. Reads aren&rsquo;t listed; every change an agent makes is.</p>
          )}
        </div>
      </div>
    </Section>
  );
}
