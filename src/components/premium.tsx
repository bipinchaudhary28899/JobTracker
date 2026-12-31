"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Check, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { PremiumBadge } from "@/components/premium-badge";
import { Section } from "@/components/settings-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { requestUpgrade } from "@/lib/billing-actions";
import type { PlanOverview } from "@/lib/billing";

export function RequestButton({ feature, requested, note = "" }: { feature: string | null; requested: boolean; note?: string }) {
  const router = useRouter();
  const [done, setDone] = useState(requested);
  const [pending, start] = useTransition();
  if (done)
    return <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><Check className="size-4 text-primary" /> Requested. You&rsquo;ll get Premium as soon as it&rsquo;s approved.</p>;
  return (
    <Button
      disabled={pending}
      onClick={() =>
        start(async () => {
          try {
            const r = await requestUpgrade(feature, note);
            if (r?.error) return void toast.error(r.error);
            setDone(true);
            toast.success("Premium requested");
            router.refresh();
          } catch {
            toast.error("Couldn't reach the server. Try again.");
          }
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" /> : <Sparkles />} Request Premium
    </Button>
  );
}

/** Shown in place of a feature that needs Premium (only while payments are on). */
export function PremiumGate({ feature, label, description, requested }: { feature: string; label: string; description: string; requested: boolean }) {
  return (
    <div className="surface mx-auto max-w-lg rounded-xl border border-border p-6 text-center">
      <div className="mx-auto grid size-11 place-items-center rounded-full bg-primary/10 text-primary"><Sparkles className="size-5" /></div>
      <h2 className="mt-4 text-lg font-semibold">{label} is a Premium feature</h2>
      <p className="mt-1.5 text-sm text-muted-foreground">{description} Your data stays yours either way: you can still view, export and delete everything.</p>
      <div className="mt-5 flex justify-center"><RequestButton feature={feature} requested={requested} /></div>
    </div>
  );
}

/** Settings › Plan. Rendered only while payments are on (or for admins). */
export function PlanCard({ plan }: { plan: PlanOverview }) {
  const [note, setNote] = useState("");
  const premium = plan.plan === "premium" || plan.admin;
  return (
    <Section id="plan" title="Plan" description="What's included in your plan.">
      <div className="flex flex-wrap items-center gap-2">
        {premium && !plan.admin ? <PremiumBadge /> : <Badge variant={premium ? "default" : "secondary"}>{plan.admin ? "Admin (everything included)" : "Free"}</Badge>}
        {!plan.paymentsEnabled && <span className="text-xs text-muted-foreground">Payments are off: everything is free right now.</span>}
      </div>
      {plan.premiumFeatures.length > 0 && (
        <ul className="mt-4 space-y-2 text-sm">
          {plan.premiumFeatures.map((f) => (
            <li key={f.key} className="flex gap-2">
              {premium ? <Check className="mt-0.5 size-4 shrink-0 text-primary" /> : <Sparkles className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
              <span><span className="font-medium">{f.label}</span> <span className="text-muted-foreground">· {f.description}</span></span>
            </li>
          ))}
        </ul>
      )}
      {!premium && plan.paymentsEnabled && (
        <div className="mt-4 space-y-3">
          {!plan.requested && (
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} placeholder="Anything we should know? (optional)" />
          )}
          <RequestButton feature={null} requested={plan.requested} note={note} />
        </div>
      )}
    </Section>
  );
}
