"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Check, Loader2, Search, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { NativeSelect } from "@/components/native-select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  type AdminResult, resolveUpgradeRequest, setUserPlan, updateBillingSettings, updatePrivacyRequest,
} from "@/lib/admin-actions";
import type { AdminData } from "@/lib/admin";
import { cn } from "@/lib/utils";

type Feature = { key: string; label: string; description: string };

function Card({ id, title, description, children, aside }: { id?: string; title: string; description?: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section id={id} className="surface scroll-mt-20 rounded-xl border border-border p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-semibold">{title}</h2>
          {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
        </div>
        {aside}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** Runs an admin action with a toast either way, then refreshes the page's data. */
function useAdminAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<AdminResult>, success: string, after?: () => void) =>
    start(async () => {
      try {
        const r = await fn();
        if (!r.ok) return void toast.error(r.error);
        toast.success(success);
        after?.();
        router.refresh();
      } catch {
        toast.error("Couldn't reach the server. Nothing was changed.");
      }
    });
  return { pending, run };
}

export function AdminConsole({ data, features, responseDays }: { data: AdminData; features: Feature[]; responseDays: number }) {
  const o = data.overview;
  const stats = [
    { label: "Accounts", value: o.users },
    { label: "Premium", value: o.premium },
    { label: "New in 7 days", value: o.signups_7d },
    { label: "Active in 7 days", value: o.active_7d },
    { label: "Applications tracked", value: o.applications },
    { label: "Privacy requests open", value: o.privacy_open, warn: o.privacy_overdue > 0, note: o.privacy_overdue ? `${o.privacy_overdue} overdue` : undefined },
    { label: "Upgrade requests", value: o.upgrades_open },
  ];
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight"><ShieldCheck className="size-6 text-primary" /> Admin</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          The premium switch, accounts and requests. Admins never see anyone&rsquo;s applications, notes or saved passwords: only
          account details, counts and the requests people send.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {stats.map((s) => (
          <div key={s.label} className={cn("surface rounded-xl border border-border p-3", s.warn && "border-destructive/50")}>
            <p className="line-clamp-2 min-h-8 text-xs leading-4 text-muted-foreground">{s.label}</p>
            <p className={cn("mt-1 text-2xl font-semibold tabular-nums", s.warn && "text-destructive")}>{Number(s.value).toLocaleString("en-IN")}</p>
            {s.note && <p className="text-[11px] text-destructive">{s.note}</p>}
          </div>
        ))}
      </div>

      <BillingCard initial={data.billing} features={features} freeUsers={o.users - o.premium} />
      <UpgradeRequests rows={data.upgrades} features={features} />
      <PrivacyRequests rows={data.privacy} responseDays={responseDays} />
      <Accounts rows={data.accounts} search={data.search} />
      <AdminLog rows={data.log} />
    </div>
  );
}

// ---------------------------------------------------------------- payments switch

function BillingCard({ initial, features, freeUsers }: { initial: AdminData["billing"]; features: Feature[]; freeUsers: number }) {
  const [enabled, setEnabled] = useState(initial.paymentsEnabled);
  const [picked, setPicked] = useState<string[]>(initial.premiumFeatures);
  const [confirming, setConfirming] = useState(false);
  const { pending, run } = useAdminAction();
  const changed = enabled !== initial.paymentsEnabled || picked.slice().sort().join() !== initial.premiumFeatures.slice().sort().join();
  const locking = enabled && picked.length > 0;
  const toggle = (k: string) => setPicked((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]));
  const save = () => run(() => updateBillingSettings({ paymentsEnabled: enabled, premiumFeatures: picked }), "Saved. It applies right away.", () => setConfirming(false));
  // Turning gating on (or locking more features) affects people now, so confirm it first.
  const newlyLocked = locking && (!initial.paymentsEnabled || picked.some((k) => !initial.premiumFeatures.includes(k)));

  return (
    <Card
      id="payments"
      title="Payments and premium"
      description="Off: every feature is free for everyone. On: the features ticked below need the Premium plan. There's no checkout yet; people ask for Premium and you grant it under Upgrade requests."
      aside={<Badge variant={initial.paymentsEnabled ? "default" : "secondary"}>{initial.paymentsEnabled ? "Payments on" : "Payments off"}</Badge>}
    >
      <div className="flex items-center justify-between gap-4 rounded-lg border border-border p-3">
        <div>
          <p className="text-sm font-medium">Payments</p>
          <p className="text-xs text-muted-foreground">Master switch for premium features. Admins always have everything.</p>
        </div>
        <Switch checked={enabled} onCheckedChange={setEnabled} aria-label="Payments" />
      </div>
      <fieldset className="mt-4" disabled={pending}>
        <legend className="text-sm font-medium">Premium features</legend>
        <p className="text-xs text-muted-foreground">Data export, account deletion and privacy controls are always free, by law.</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          {features.map((f) => (
            <label key={f.key} className={cn("flex cursor-pointer gap-3 rounded-lg border border-border p-3 text-sm", picked.includes(f.key) && "border-primary/60 bg-primary/5")}>
              <input type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" checked={picked.includes(f.key)} onChange={() => toggle(f.key)} />
              <span>
                <span className="font-medium">{f.label}</span>
                <span className="block text-xs text-muted-foreground">{f.description}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mt-4 flex items-center gap-3">
        <Button disabled={!changed || pending} onClick={() => (newlyLocked ? setConfirming(true) : save())}>
          {pending && <Loader2 className="animate-spin" />} Save
        </Button>
        {changed && <span className="text-xs text-muted-foreground">Unsaved changes</span>}
        {!enabled && picked.length > 0 && <span className="text-xs text-muted-foreground">Ticked features stay free while payments are off.</span>}
      </div>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Lock these features for free accounts?</AlertDialogTitle>
            <AlertDialogDescription>
              {picked.map((k) => features.find((f) => f.key === k)?.label).filter(Boolean).join(", ")} will need Premium for
              {" "}{freeUsers.toLocaleString("en-IN")} free {freeUsers === 1 ? "account" : "accounts"}, starting now. They keep their data
              and can still export or delete it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); save(); }} disabled={pending}>
              {pending && <Loader2 className="animate-spin" />} Turn on
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

// ---------------------------------------------------------------- upgrade requests

function UpgradeRequests({ rows, features }: { rows: AdminData["upgrades"]; features: Feature[] }) {
  const { pending, run } = useAdminAction();
  const label = (k: string | null) => (k ? features.find((f) => f.key === k)?.label ?? k : "Premium");
  return (
    <Card id="upgrades" title="Upgrade requests" description="People who asked for Premium. Granting switches their plan at once.">
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No requests yet.</p>
      ) : (
        <ul className="divide-y divide-border">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{r.name} <span className="font-normal text-muted-foreground">· {r.email}</span></p>
                <p className="text-xs text-muted-foreground">{label(r.feature)} · {r.when}{r.note ? ` · “${r.note}”` : ""}</p>
              </div>
              {r.status === "open" ? (
                <div className="flex gap-2">
                  <Button size="sm" disabled={pending} onClick={() => run(() => resolveUpgradeRequest(r.id, true), `${r.name} is on Premium now.`)}><Check /> Grant</Button>
                  <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => resolveUpgradeRequest(r.id, false), "Request declined.")}><X /> Decline</Button>
                </div>
              ) : (
                <Badge variant={r.status === "granted" ? "default" : "secondary"}>{r.status === "granted" ? "Granted" : "Declined"}</Badge>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------- privacy requests (DPDP)

const KIND_LABEL: Record<string, string> = {
  question: "Question", access: "Copy of data", correction: "Correction", erasure: "Erasure",
  nomination: "Nominee", grievance: "Grievance", other: "Other",
};
const STATUS_LABEL: Record<string, string> = { open: "Open", in_progress: "In progress", closed: "Closed" };

function PrivacyRequests({ rows, responseDays }: { rows: AdminData["privacy"]; responseDays: number }) {
  return (
    <Card
      id="privacy"
      title="Privacy requests"
      description={`Sent from the privacy notice page. Answer by email, then record what you did here. We promise a reply within ${responseDays} days; the DPDP Rules allow at most 90.`}
    >
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No requests yet.</p>
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => <PrivacyRequestItem key={r.id} r={r} />)}
        </ul>
      )}
    </Card>
  );
}

function PrivacyRequestItem({ r }: { r: AdminData["privacy"][number] }) {
  const [status, setStatus] = useState(r.status);
  const [response, setResponse] = useState(r.response);
  const { pending, run } = useAdminAction();
  const changed = status !== r.status || response !== r.response;
  return (
    <li className={cn("rounded-lg border border-border p-3", r.overdue && "border-destructive/50")}>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline">{KIND_LABEL[r.kind] ?? r.kind}</Badge>
        <Badge variant={r.status === "closed" ? "secondary" : "default"}>{STATUS_LABEL[r.status] ?? r.status}</Badge>
        {r.overdue && <Badge variant="destructive">Overdue</Badge>}
        <span className="text-xs text-muted-foreground">{r.when} · reply by {r.due} (legal limit {r.legalDue})</span>
      </div>
      <p className="mt-2 text-sm">
        <span className="font-medium">{r.name}</span>{" "}
        <a className="text-muted-foreground underline underline-offset-4" href={`mailto:${r.email}`}>{r.email}</a>
        {r.signedIn && <span className="text-xs text-muted-foreground"> · has an account</span>}
      </p>
      <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted-foreground">{r.message}</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-[160px_1fr_auto] sm:items-start">
        <NativeSelect value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status" disabled={pending}>
          <option value="open">Open</option>
          <option value="in_progress">In progress</option>
          <option value="closed">Closed</option>
        </NativeSelect>
        <Textarea value={response} onChange={(e) => setResponse(e.target.value)} rows={2} maxLength={4000} placeholder="What you did or replied (your record)" disabled={pending} />
        <Button size="sm" disabled={!changed || pending} onClick={() => run(() => updatePrivacyRequest({ id: r.id, status, response }), "Request updated.")}>
          {pending && <Loader2 className="animate-spin" />} Save
        </Button>
      </div>
    </li>
  );
}

// ---------------------------------------------------------------- accounts

function Accounts({ rows, search }: { rows: AdminData["accounts"]; search: string }) {
  const { pending, run } = useAdminAction();
  return (
    <Card
      id="accounts"
      title="Accounts"
      description="Newest first, up to 100. Last seen comes from the security log (kept one year)."
      aside={
        <form className="flex gap-2" action="/admin" method="get">
          <Input name="q" defaultValue={search} placeholder="Search name or email" className="h-8 w-52" aria-label="Search accounts" />
          <Button size="sm" variant="outline" type="submit"><Search /> Search</Button>
        </form>
      }
    >
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No accounts match.</p>
      ) : (
        <div className="-mx-5 overflow-x-auto px-5">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr className="border-b border-border">
                <th className="py-2 pr-3 font-medium">Account</th>
                <th className="py-2 pr-3 font-medium">Plan</th>
                <th className="py-2 pr-3 font-medium">Joined</th>
                <th className="py-2 pr-3 font-medium">Last seen</th>
                <th className="py-2 pr-3 text-right font-medium">Apps</th>
                <th className="py-2 pr-3 font-medium">Consent</th>
                <th className="py-2 font-medium"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((u) => (
                <tr key={u.id}>
                  <td className="max-w-[260px] py-2.5 pr-3">
                    <p className="truncate font-medium">{u.name}{u.role === "admin" && <Badge variant="outline" className="ml-2">Admin</Badge>}{u.self && <span className="ml-1 text-xs text-muted-foreground">(you)</span>}</p>
                    <p className="truncate text-xs text-muted-foreground">{u.email}</p>
                  </td>
                  <td className="py-2.5 pr-3"><Badge variant={u.plan === "premium" ? "default" : "secondary"}>{u.plan === "premium" ? "Premium" : "Free"}</Badge></td>
                  <td className="py-2.5 pr-3 whitespace-nowrap text-muted-foreground">{u.joined}</td>
                  <td className="py-2.5 pr-3 whitespace-nowrap text-muted-foreground">{u.lastSeen}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{u.applications.toLocaleString("en-IN")}</td>
                  <td className="py-2.5 pr-3">{u.consented ? <Check className="size-4 text-primary" aria-label="Agreed" /> : <span className="text-xs text-muted-foreground">Pending</span>}</td>
                  <td className="py-2.5 text-right">
                    <Button
                      size="sm" variant="ghost" disabled={pending}
                      onClick={() => run(() => setUserPlan(u.id, u.plan === "premium" ? "free" : "premium"), u.plan === "premium" ? `${u.name} is on Free now.` : `${u.name} is on Premium now.`)}
                    >
                      {u.plan === "premium" ? "Move to Free" : "Give Premium"}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function AdminLog({ rows }: { rows: AdminData["log"] }) {
  return (
    <Card id="log" title="Admin activity" description="Every change made on this page, newest first.">
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing yet.</p>
      ) : (
        <ul className="space-y-1.5 text-xs">
          {rows.map((l) => (
            <li key={l.id} className="flex flex-wrap gap-x-2 text-muted-foreground">
              <span className="tabular-nums">{l.when}</span>
              <span className="text-foreground">{l.action.replaceAll("_", " ")}</span>
              <span className="truncate">{l.admin}</span>
              <code className="truncate font-mono">{l.detail}</code>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
