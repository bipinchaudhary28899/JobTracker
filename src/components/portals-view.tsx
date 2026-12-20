"use client";

import { useMemo, useState, useTransition } from "react";
import { Copy, Eye, EyeOff, ExternalLink, Info, KeyRound, MoreHorizontal, Pencil, Plus, Search, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { NativeSelect } from "@/components/native-select";
import { PasswordInput } from "@/components/password-input";
import { useQuickActions } from "@/components/quick-actions";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  deletePortal, recordPortalVisit, revealPortalPassword, savePortal, savePortalCredentials, togglePortalFavorite,
} from "@/lib/actions";
import { PORTAL_CATEGORIES } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { safe } from "@/lib/safe-call";
import { LoadMore, useIncremental } from "@/components/load-more";

type Portal = {
  id: string; name: string; url: string | null; category: string; first_explored: string | null;
  last_visited: string | null; visits: number; jobs_discovered: number; is_favorite: boolean; is_preset: boolean;
  notes: string | null; applications: number; callbacks: number; interviews: number; offers: number;
  login_email: string | null; login_username: string | null; sign_in_method: string | null; has_password: boolean;
  login_origin: string | null;
};

const hasLogin = (p: Portal) => !!(p.login_email || p.login_username || p.has_password || p.sign_in_method);
const hostOf = (u: string | null) => {
  try {
    return u ? new URL(u).host.replace(/^www\./, "") : null;
  } catch {
    return null;
  }
};

const fmt = (d: string | null) =>
  d ? new Date(d + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) : "Never";

function favicon(url: string | null) {
  try {
    // Served through our own server so the browser never contacts Google (see /api/favicon).
    return url ? `/api/favicon?d=${encodeURIComponent(new URL(url).hostname)}` : null;
  } catch {
    return null;
  }
}

export function PortalsView({ portals, today }: { portals: Portal[]; today: string }) {
  const { openActivity } = useQuickActions();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [withLogin, setWithLogin] = useState(false);
  const [editing, setEditing] = useState<Portal | null | "new">(null);
  const [creds, setCreds] = useState<Portal | null>(null);
  const [, start] = useTransition();

  const list = useMemo(
    () => portals.filter((p) => (!cat || p.category === cat) && (!withLogin || p.has_password) && (!q || p.name.toLowerCase().includes(q.toLowerCase()))),
    [portals, q, cat, withLogin],
  );
  const savedLogins = portals.filter((p) => p.has_password).length;
  const paged = useIncremental(list);

  const open = (p: Portal) => {
    // Opening a portal from here is an explicit action, so record the visit.
    if (p.url) window.open(p.url, "_blank", "noopener,noreferrer");
    start(async () => {
      const res = await safe(recordPortalVisit(p.id));
      if (res.ok) toast.success(`Logged a visit to ${p.name}`, { description: "Counted toward today's square." });
      else toast.error(res.error);
    });
  };

  const totals = portals.reduce(
    (t, p) => ({ apps: t.apps + p.applications, cb: t.cb + p.callbacks, iv: t.iv + p.interviews, used: t.used + (p.visits || p.applications ? 1 : 0) }),
    { apps: 0, cb: 0, iv: 0, used: 0 },
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Career portals</h1>
          <p className="text-sm text-muted-foreground">
            {totals.used} of {portals.length} explored · {totals.apps} applications · {totals.cb} callbacks · {totals.iv} interviews
          </p>
        </div>
        <Button onClick={() => setEditing("new")}><Plus /> Add portal</Button>
      </div>

      <div className="flex items-start gap-2.5 rounded-lg border border-border bg-secondary/40 px-3.5 py-2.5 text-sm text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0" />
        <p>
          JobTracker does not track your browsing. A visit is a day you opened a portal with <span className="text-foreground">Open</span> here, applied through it or logged
          an activity on it. Found counts the jobs you logged plus the openings the watchlist checker found on its job board. Applications, callbacks and interviews come
          from the applications you link to each portal.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search portals…" className="pl-8" />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {["", ...PORTAL_CATEGORIES].map((c) => (
            <button
              key={c || "all"}
              onClick={() => setCat(c)}
              className={cn(
                "rounded-full border px-3 py-1.5 text-xs transition-colors",
                cat === c ? "border-transparent bg-foreground text-background" : "border-border text-muted-foreground hover:text-foreground",
              )}
            >
              {c || "All"}
            </button>
          ))}
          {savedLogins > 0 && (
            <button
              onClick={() => setWithLogin((v) => !v)}
              aria-pressed={withLogin}
              title="Portals with a saved password. The JobTracker Chrome extension can fill these on the portal's sign-in page."
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs transition-colors",
                withLogin ? "border-transparent bg-foreground text-background" : "border-border text-muted-foreground hover:text-foreground",
              )}
            >
              <KeyRound className="size-3" /> Saved login · {savedLogins}
            </button>
          )}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {paged.visible.map((p) => {
          const icon = favicon(p.url);
          const rate = p.applications ? Math.round((p.callbacks / p.applications) * 100) : null;
          return (
            <div key={p.id} className="surface group flex flex-col rounded-xl border border-border p-4 transition-colors hover:border-foreground/15">
              <div className="flex items-start gap-3">
                <div className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-secondary">
                  {icon ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={icon} alt="" className="size-5" loading="lazy" />
                  ) : (
                    <span className="text-sm font-semibold">{p.name[0]}</span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate font-medium">{p.name}</p>
                    {p.has_password && (
                      <span title="Saved login: the Chrome extension can fill it on this portal's sign-in page" aria-label="Saved login">
                        <KeyRound className="size-3.5 text-emerald-500" />
                      </span>
                    )}
                    <button
                      onClick={() => start(async () => { await safe(togglePortalFavorite(p.id)); })}
                      aria-label={p.is_favorite ? "Unfavourite" : "Favourite"}
                      className="text-muted-foreground hover:text-amber-400"
                    >
                      <Star className={cn("size-3.5", p.is_favorite && "fill-amber-400 text-amber-400")} />
                    </button>
                  </div>
                  <p className="text-xs text-muted-foreground">{p.category} · last visit {fmt(p.last_visited)}</p>
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="size-7" aria-label="Portal actions"><MoreHorizontal /></Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => openActivity({ type: "searched_jobs", portalId: p.id })}>
                      <Search /> Log jobs found
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setEditing(p)}><Pencil /> Edit</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setCreds(p)}><KeyRound /> Saved login</DropdownMenuItem>
                    {!p.is_preset && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          variant="destructive"
                          onSelect={() => start(async () => {
                            const r = await safe(deletePortal(p.id));
                            if (r.ok) toast.success(`Removed ${p.name}`);
                            else toast.error(r.error);
                          })}
                        >
                          <Trash2 /> Remove
                        </DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>

              <div className="mt-4 grid grid-cols-5 gap-1 text-center">
                {[
                  ["Visits", p.visits], ["Found", p.jobs_discovered], ["Applied", p.applications],
                  ["Callbacks", p.callbacks], ["Interviews", p.interviews],
                ].map(([l, v]) => (
                  <div key={l as string} className="rounded-md bg-secondary/50 py-1.5">
                    <p className="text-sm font-semibold tabular-nums">{v}</p>
                    <p className="text-[10px] text-muted-foreground">{l}</p>
                  </div>
                ))}
              </div>

              {hasLogin(p) && <LoginRow portal={p} onEdit={() => setCreds(p)} />}
              {p.notes && <p className="mt-3 line-clamp-2 text-xs text-muted-foreground">{p.notes}</p>}

              <div className="mt-auto flex items-center justify-between pt-4">
                <span className="text-xs text-muted-foreground">
                  {rate !== null ? <><span className="text-foreground">{rate}%</span> callback rate</> : p.first_explored ? `since ${fmt(p.first_explored)}` : "Not explored yet"}
                  {p.offers ? <span className="ml-2 text-emerald-400">{p.offers} offer{p.offers > 1 ? "s" : ""}</span> : null}
                </span>
                {p.url && (
                  <Button size="sm" variant="outline" onClick={() => open(p)}>
                    Open <ExternalLink />
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <LoadMore hasMore={paged.hasMore} onMore={paged.more} label="Loading more portals" />
      {!list.length && <p className="py-12 text-center text-sm text-muted-foreground">No portals match.</p>}

      <PortalDialog portal={editing} onClose={() => setEditing(null)} today={today} />
      {creds && <CredentialsDialog portal={creds} onClose={() => setCreds(null)} />}
    </div>
  );
}

function PortalDialog({ portal, onClose }: { portal: Portal | null | "new"; onClose: () => void; today: string }) {
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const p = portal === "new" ? null : portal;
  return (
    <Dialog open={portal !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md" key={p?.id ?? "new"}>
        <DialogHeader>
          <DialogTitle>{p ? `Edit ${p.name}` : "Add a portal"}</DialogTitle>
          <DialogDescription>Track any job board or company career page.</DialogDescription>
        </DialogHeader>
        <form
          action={(fd) =>
            start(async () => {
              const res = await safe(savePortal(p?.id ?? null, fd));
              if (res.ok) { toast.success(p ? "Portal updated" : "Portal added"); onClose(); }
              else { setErrors(res.fieldErrors ?? {}); toast.error(res.error); }
            })
          }
          className="space-y-3"
        >
          <div className="space-y-1.5">
            <Label htmlFor="pname" className="text-xs text-muted-foreground">Name</Label>
            <Input id="pname" name="name" defaultValue={p?.name} placeholder="e.g. Razorpay Careers" required autoFocus />
            {errors.name && <p className="text-xs text-destructive">{errors.name[0]}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="purl" className="text-xs text-muted-foreground">Website</Label>
            <Input id="purl" name="url" type="url" defaultValue={p?.url ?? ""} placeholder="https://" />
            {errors.url && <p className="text-xs text-destructive">{errors.url[0]}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pcat" className="text-xs text-muted-foreground">Category</Label>
            <NativeSelect id="pcat" name="category" defaultValue={p?.category ?? "Company Careers"}>
              {PORTAL_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pnotes" className="text-xs text-muted-foreground">Notes</Label>
            <Textarea id="pnotes" name="notes" rows={3} defaultValue={p?.notes ?? ""} placeholder="Good for backend roles; set alerts for SDE 2" />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={pending}>{p ? "Save" : "Add portal"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function LoginRow({ portal, onEdit }: { portal: Portal; onEdit: () => void }) {
  const [shown, setShown] = useState<string | null>(null);
  const [, start] = useTransition();
  const reveal = (then?: (pw: string) => void) =>
    start(async () => {
      const r = await safe(revealPortalPassword(portal.id));
      if (!r.ok) return void toast.error(r.error);
      if (then) then(r.password);
      else setShown(r.password);
    });
  return (
    <div className="mt-3 flex items-center gap-2 rounded-md border border-border bg-secondary/30 px-2.5 py-1.5 text-xs">
      <KeyRound className="size-3.5 shrink-0 text-muted-foreground" />
      <button
        onClick={onEdit}
        className="min-w-0 flex-1 truncate text-left"
        title={portal.has_password ? `Edit saved login. The Chrome extension fills it on ${hostOf(portal.login_origin) ?? hostOf(portal.url) ?? "this portal"}.` : "Edit saved login"}
      >
        {portal.login_email || portal.login_username || portal.sign_in_method || "Saved login"}
        {portal.sign_in_method && (portal.login_email || portal.login_username) ? <span className="text-muted-foreground"> · {portal.sign_in_method}</span> : null}
      </button>
      {portal.has_password && (
        <>
          <span className="font-mono tabular-nums">{shown ?? "••••••••"}</span>
          <button
            aria-label={shown ? "Hide password" : "Show password"}
            className="text-muted-foreground hover:text-foreground"
            onClick={() => (shown ? setShown(null) : reveal())}
          >
            {shown ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
          </button>
          <button
            aria-label="Copy password"
            className="text-muted-foreground hover:text-foreground"
            onClick={() => reveal((pw) => navigator.clipboard.writeText(pw).then(() => toast.success("Password copied")))}
          >
            <Copy className="size-3.5" />
          </button>
        </>
      )}
    </div>
  );
}

function CredentialsDialog({ portal, onClose }: { portal: Portal; onClose: () => void }) {
  const [pending, start] = useTransition();
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Saved login · {portal.name}</DialogTitle>
          <DialogDescription>
            Passwords are encrypted before they are stored and only shown to you. The JobTracker Chrome extension can fill this login on the
            portal&apos;s sign-in page; AI agents connected to JobTracker never see it.
          </DialogDescription>
        </DialogHeader>
        <form
          action={(fd) => start(async () => {
            const r = await safe(savePortalCredentials(portal.id, fd));
            if (r.ok) { toast.success("Login saved"); onClose(); } else toast.error(r.error);
          })}
          className="space-y-3"
        >
          <div className="space-y-1.5">
            <Label htmlFor="loginEmail" className="text-xs text-muted-foreground">Login email</Label>
            <Input id="loginEmail" name="loginEmail" type="text" autoComplete="off" defaultValue={portal.login_email ?? ""} placeholder="you@example.com" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="loginUsername" className="text-xs text-muted-foreground">Username (optional)</Label>
              <Input id="loginUsername" name="loginUsername" autoComplete="off" defaultValue={portal.login_username ?? ""} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="signInMethod" className="text-xs text-muted-foreground">Sign-in method</Label>
              <Input id="signInMethod" name="signInMethod" list="signin-methods" defaultValue={portal.sign_in_method ?? ""} placeholder="Email + password" />
              <datalist id="signin-methods">
                {["Email + password", "Google", "LinkedIn", "OTP", "No account (form only)"].map((m) => <option key={m} value={m} />)}
              </datalist>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cpw" className="text-xs text-muted-foreground">
              Password {portal.has_password ? "(leave blank to keep the saved one)" : ""}
            </Label>
            <PasswordInput id="cpw" name="password" autoComplete="new-password" required={false} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="loginUrl" className="text-xs text-muted-foreground">Sign-in page (optional)</Label>
            <Input id="loginUrl" name="loginUrl" type="url" autoComplete="off" defaultValue={portal.login_origin ?? ""} placeholder="https://company.wd5.myworkdayjobs.com" />
            <p className="text-[11px] text-muted-foreground">
              Only if you sign in on another site than {hostOf(portal.url) ?? "the portal link"}. The extension fills this login only on that site.
            </p>
          </div>
          {portal.has_password && (
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <input type="checkbox" name="clearPassword" /> Remove the saved password
            </label>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={pending}>Save login</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
