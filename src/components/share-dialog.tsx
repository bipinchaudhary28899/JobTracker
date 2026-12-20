"use client";

import { useEffect, useState, useTransition } from "react";
import { ArrowLeft, Check, Copy, Download, Link2, Loader2, Share2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ShareCard } from "@/components/share-card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { createShareLink, getShareOptions, stopSharing, type ShareResult } from "@/lib/share-actions";
import { DEFAULT_STATS, MOMENTS, type MomentChoices, type MomentKind, SHARE_STATS, type ShareStatKey } from "@/lib/share-types";
import { cn } from "@/lib/utils";

const NAME_MODES = [
  { key: "full", label: "Full name" },
  { key: "first", label: "First name" },
  { key: "none", label: "Hide name" },
] as const;

async function copy(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${what} copied`);
  } catch {
    toast.error("Couldn't copy. Select and copy it instead.");
  }
}

/**
 * "Share my journey": choose which real highlights to show, then share the card on LinkedIn, X or
 * WhatsApp. Nothing is public until a link is made, and "Stop sharing" ends every link at once.
 */
export function ShareDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const [name, setName] = useState<"full" | "first" | "none">("full");
  const [headline, setHeadline] = useState(true);
  const [stats, setStats] = useState<ShareStatKey[]>(DEFAULT_STATS);
  const [badges, setBadges] = useState(true);
  // The moment on the card: none (just the journey), or an interview call / OA / offer from their
  // tracker, or a new job they type in.
  const [kind, setKind] = useState<MomentKind | null>(null);
  const [appId, setAppId] = useState<string | null>(null);
  const [role, setRole] = useState("");
  const [company, setCompany] = useState("");
  const [moments, setMoments] = useState<MomentChoices | null>(null);
  const [result, setResult] = useState<Extract<ShareResult, { ok: true }> | null>(null);
  // Period: all time, this job search (from the first application after the latest long gap), or custom dates.
  const [periods, setPeriods] = useState<{ first: string | null; current: string | null; today: string; gapDays: number } | null>(null);
  const [mode, setMode] = useState<"all" | "current" | "custom">("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  useEffect(() => {
    if (!open || periods) return;
    getShareOptions().then((p) => {
      setPeriods(p);
      setMoments(p.moments);
      // Default to "This job search" when there was an earlier one; otherwise all time is the same thing.
      if (p.current && p.first && p.current !== p.first) { setMode("current"); setFrom(p.current); }
      else setFrom(p.first ?? "");
    }).catch(() => {});
  }, [open, periods]);
  const [pending, start] = useTransition();

  const choices = kind && kind !== "landed" ? (moments?.[kind] ?? []) : [];
  const momentReady = !kind || (kind === "landed" ? !!(role.trim() || company.trim()) : !!appId);
  const pickKind = (k: MomentKind | null) => {
    setKind(k);
    setAppId(k && k !== "landed" ? (moments?.[k][0]?.id ?? null) : null);
  };
  const toggle = (k: ShareStatKey) => setStats((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]));
  const make = () =>
    start(async () => {
      const r = await createShareLink({
        name, headline, badges,
        period: mode === "all" ? { mode } : { mode, from: from || null, to: to || null },
        stats: SHARE_STATS.map((s) => s.key).filter((k) => stats.includes(k)),
        moment: kind === "landed" ? { kind, role, company } : kind ? { kind, applicationId: appId } : null,
      });
      if (!r.ok) return void toast.error(r.error);
      setResult(r);
    });

  const url = result?.url ?? "";
  const enc = encodeURIComponent;
  const targets = result
    ? [
        { label: "LinkedIn", href: `https://www.linkedin.com/sharing/share-offsite/?url=${enc(url)}`, color: "#0a66c2" },
        { label: "X", href: `https://twitter.com/intent/tweet?url=${enc(url)}`, color: "#000" },
        { label: "WhatsApp", href: `https://wa.me/?text=${enc(url)}`, color: "#25d366" },
      ]
    : [];

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) setResult(null); onOpenChange(v); }}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto overflow-x-hidden sm:max-w-2xl [&>*]:min-w-0">
        <DialogHeader>
          <DialogTitle>Share my journey</DialogTitle>
          <DialogDescription>
            Show how your search went, with real numbers from your tracker. You choose what&rsquo;s on the card; nothing else is shared.
          </DialogDescription>
        </DialogHeader>

        {!result ? (
          <div className="space-y-5">
            <div className="space-y-3 rounded-lg border border-border p-3">
              <div className="space-y-2">
                <Label>Share a moment</Label>
                <div className="flex flex-wrap gap-1.5">
                  {[{ kind: null, label: "Just my journey" }, ...MOMENTS].map((m) => (
                    <button key={m.kind ?? "none"} type="button" onClick={() => pickKind(m.kind)} aria-pressed={kind === m.kind}
                      className={cn("rounded-full border px-3 py-1 text-xs font-medium", kind === m.kind ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground")}>
                      {m.label}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">
                  Every step counts: an interview call, an OA from a company you wanted, an offer, or the new job.
                </p>
              </div>
              {kind && kind !== "landed" && (
                choices.length ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="sh-app">Which one?</Label>
                    <select id="sh-app" value={appId ?? ""} onChange={(e) => setAppId(e.target.value || null)}
                      className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm">
                      {choices.map((c) => (
                        <option key={c.id} value={c.id}>{c.company} · {c.role}{c.on ? ` · ${c.on}` : ""}</option>
                      ))}
                    </select>
                    <p className="text-xs text-muted-foreground">From your tracker, so the card shows the real company and role.</p>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">{MOMENTS.find((m) => m.kind === kind)?.none}</p>
                )
              )}
              {kind === "landed" && (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5"><Label htmlFor="sh-role">Role</Label><Input id="sh-role" value={role} onChange={(e) => setRole(e.target.value)} maxLength={80} placeholder="e.g. SDE 2" /></div>
                    <div className="space-y-1.5"><Label htmlFor="sh-company">Company</Label><Input id="sh-company" value={company} onChange={(e) => setCompany(e.target.value)} maxLength={80} placeholder="e.g. Razorpay" /></div>
                  </div>
                  {!!moments?.offer.length && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs text-muted-foreground">From your offers:</span>
                      {moments.offer.slice(0, 4).map((o) => (
                        <button key={o.id} type="button" onClick={() => { setRole(o.role); setCompany(o.company); }}
                          className="rounded-full border border-border px-2.5 py-0.5 text-xs text-muted-foreground hover:text-foreground">
                          {o.company}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="space-y-2">
              <Label>Your name on the card</Label>
              <div className="flex flex-wrap gap-1.5">
                {NAME_MODES.map((m) => (
                  <button key={m.key} type="button" onClick={() => setName(m.key)}
                    className={cn("rounded-full border px-3 py-1 text-xs font-medium", name === m.key ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground")}>
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="sh-headline">Show my headline</Label>
              <Switch id="sh-headline" checked={headline} onCheckedChange={setHeadline} />
            </div>

            <div className="space-y-2 rounded-lg border border-border p-3">
              <Label>Period</Label>
              <div className="flex flex-wrap gap-1.5">
                {([
                  { key: "current", label: "This job search" },
                  { key: "all", label: "All time" },
                  { key: "custom", label: "Custom dates" },
                ] as const).map((m) => (
                  <button key={m.key} type="button"
                    onClick={() => { setMode(m.key); if (m.key === "current" && periods?.current) { setFrom(periods.current); setTo(""); } }}
                    className={cn("rounded-full border px-3 py-1 text-xs font-medium", mode === m.key ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground")}>
                    {m.label}
                  </button>
                ))}
              </div>
              {mode !== "all" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="sh-from">From</Label>
                    <Input id="sh-from" type="date" value={from} max={to || periods?.today} onChange={(e) => setFrom(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="sh-to">To <span className="font-normal text-muted-foreground">(empty = today)</span></Label>
                    <Input id="sh-to" type="date" value={to} min={from || undefined} max={periods?.today} onChange={(e) => setTo(e.target.value)} />
                  </div>
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                {mode === "all"
                  ? "Everything in your tracker."
                  : mode === "current"
                    ? `Your current search started ${from || "with your first application"}: the first application after a ${periods?.gapDays ?? 45}+ day break. Change it if you started earlier or later.`
                    : "Only applications sent between these dates count (and their interviews and offers)."}
              </p>
            </div>

            <div className="space-y-2">
              <Label>Highlights</Label>
              <div className="flex flex-wrap gap-1.5">
                {SHARE_STATS.map((s) => (
                  <button key={s.key} type="button" onClick={() => toggle(s.key)} aria-pressed={stats.includes(s.key)}
                    className={cn("flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium", stats.includes(s.key) ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground")}>
                    {stats.includes(s.key) && <Check className="size-3" />}{s.label}
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">Numbers are taken from your tracker when you make the link. Four fit best on the image.</p>
            </div>

            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="sh-badges">Show my top badges</Label>
              <Switch id="sh-badges" checked={badges} onCheckedChange={setBadges} />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
              <StopSharing />
              <Button onClick={make} disabled={pending || !momentReady}>{pending ? <Loader2 className="animate-spin" /> : <Link2 />} Create share link</Button>
            </div>
          </div>
        ) : (
          <div className="min-w-0 space-y-4">
            <ShareCard s={result.snapshot} />
            <div className="flex flex-wrap gap-2">
              {targets.map((t) => (
                <Button key={t.label} asChild style={{ background: t.color, color: "#fff" }} className="border border-white/15 hover:opacity-90">
                  <a href={t.href} target="_blank" rel="noopener noreferrer"><Share2 /> {t.label}</a>
                </Button>
              ))}
              {typeof navigator !== "undefined" && "share" in navigator && (
                <Button variant="outline" onClick={() => navigator.share({ title: "My job search", url }).catch(() => {})}><Share2 /> More…</Button>
              )}
            </div>
            <div className="flex min-w-0 gap-2">
              <Input readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 font-mono text-xs" aria-label="Share link" />
              <Button variant="outline" onClick={() => copy(url, "Link")}><Copy /> Link</Button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">LinkedIn, X and WhatsApp show this card as the link&rsquo;s preview. Add your own words there.</p>
              <Button variant="outline" size="sm" asChild><a href={`${url}/opengraph-image`} download="jobtracker-card.png"><Download /> Image</a></Button>
            </div>
            <div className="flex justify-between border-t border-border pt-4">
              <Button variant="ghost" onClick={() => setResult(null)}><ArrowLeft /> Change what&rsquo;s shown</Button>
              <StopSharing />
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function StopSharing() {
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost" size="sm" className="text-muted-foreground" disabled={pending}
      onClick={() => {
        if (!confirm("Stop sharing? Every link you've shared so far will stop working.")) return;
        start(async () => {
          await stopSharing();
          toast.success("All your share links are off");
        });
      }}
    >
      {pending ? <Loader2 className="animate-spin" /> : <Trash2 />} Stop sharing all links
    </Button>
  );
}
