"use client";

import { useState, useTransition } from "react";
import { Loader2, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CONTACT_RELATIONS, REFERRAL_STATUSES, type Contact, referralMeta, relationLabel } from "@/lib/contact-types";
import { deleteContactAction, saveContactAction } from "@/lib/contacts-actions";
import { cn } from "@/lib/utils";

const fmt = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const todayIso = () => new Date().toLocaleDateString("en-CA");

/**
 * Contacts: the people who can refer you or move things along. Kept simple: a list, a search
 * and one form. A follow-up date puts the contact in the inbox on that day.
 */
export function ContactsView({ contacts }: { contacts: Contact[] }) {
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Contact | "new" | null>(null);
  const needle = q.trim().toLowerCase();
  const shown = needle
    ? contacts.filter((c) => [c.name, c.company, c.role].some((x) => x?.toLowerCase().includes(needle)))
    : contacts;
  const today = todayIso();

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Contacts</h1>
          <p className="text-sm text-muted-foreground">
            People who can refer you or move things along. Set a follow-up date and it shows in your inbox.
          </p>
        </div>
        <Button onClick={() => setEditing("new")}><Plus /> Add contact</Button>
      </div>

      {contacts.length > 0 && (
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or company" className="pl-9" aria-label="Search contacts" />
        </div>
      )}

      {shown.length ? (
        <ul className="surface divide-y divide-border overflow-hidden rounded-xl border border-border">
          {shown.map((c) => {
            const st = referralMeta(c.referralStatus);
            const due = c.nextFollowUp && c.nextFollowUp <= today && c.referralStatus !== "referred" && c.referralStatus !== "declined";
            return (
              <li key={c.id}>
                <button type="button" onClick={() => setEditing(c)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-accent/40">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-secondary text-sm font-semibold">
                    {c.name.trim().charAt(0).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{c.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {[c.role, c.company].filter(Boolean).join(" · ") || relationLabel(c.relation)}
                    </span>
                  </span>
                  {c.nextFollowUp && (
                    <span className={cn("hidden text-xs sm:inline", due ? "font-medium text-amber-400" : "text-muted-foreground")}>
                      {due ? "Follow up" : "Next"} {fmt(c.nextFollowUp)}
                    </span>
                  )}
                  {c.referralStatus !== "none" && (
                    <span className="shrink-0 rounded-full px-2 py-0.5 text-xs font-medium" style={{ color: st.color, background: `${st.color}1a` }}>
                      {st.label}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="surface rounded-xl border border-dashed border-border px-6 py-12 text-center">
          <p className="font-medium">{contacts.length ? "No one matches that search" : "No contacts yet"}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {contacts.length ? "Try another name or company." : "Add a friend at a company you like, a recruiter who reached out, or a hiring manager. Referrals get the most replies."}
          </p>
          {!contacts.length && <Button className="mt-4" onClick={() => setEditing("new")}><Plus /> Add your first contact</Button>}
        </div>
      )}

      <ContactDialog contact={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

function ContactDialog({ contact, onClose }: { contact: Contact | "new" | null; onClose: () => void }) {
  const open = contact !== null;
  const c = contact && contact !== "new" ? contact : null;
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{c ? c.name : "Add contact"}</DialogTitle>
          <DialogDescription>Only the name is required.</DialogDescription>
        </DialogHeader>
        {open && <ContactForm key={c?.id ?? "new"} contact={c} onDone={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function Chips<T extends string>({ options, value, onChange }: { options: readonly { key: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button key={o.key} type="button" onClick={() => onChange(o.key)} aria-pressed={value === o.key}
          className={cn("rounded-full border px-3 py-1 text-xs font-medium", value === o.key ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function ContactForm({ contact: c, onDone }: { contact: Contact | null; onDone: () => void }) {
  const [v, setV] = useState({
    name: c?.name ?? "", company: c?.company ?? "", role: c?.role ?? "",
    relation: c?.relation ?? "referrer", referralStatus: c?.referralStatus ?? "none",
    nextFollowUp: c?.nextFollowUp ?? "", email: c?.email ?? "", linkedinUrl: c?.linkedinUrl ?? "", notes: c?.notes ?? "",
  });
  const set = <K extends keyof typeof v>(k: K, x: (typeof v)[K]) => setV((s) => ({ ...s, [k]: x }));
  const [pending, start] = useTransition();
  const save = () => start(async () => {
    const r = await saveContactAction(c?.id ?? null, v);
    if (!r.ok) return void toast.error(r.error);
    toast.success(c ? "Contact saved" : "Contact added");
    onDone();
  });
  const remove = () => {
    if (!c || !confirm(`Delete ${c.name}?`)) return;
    start(async () => {
      const r = await deleteContactAction(c.id);
      if (!r.ok) return void toast.error(r.error);
      toast.success("Contact deleted");
      onDone();
    });
  };

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="space-y-1.5">
        <Label htmlFor="ct-name">Name</Label>
        <Input id="ct-name" value={v.name} onChange={(e) => set("name", e.target.value)} maxLength={120} required autoFocus={!c} placeholder="e.g. Priya Sharma" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor="ct-company">Company</Label><Input id="ct-company" value={v.company} onChange={(e) => set("company", e.target.value)} maxLength={200} placeholder="e.g. Google" /></div>
        <div className="space-y-1.5"><Label htmlFor="ct-role">Their role</Label><Input id="ct-role" value={v.role} onChange={(e) => set("role", e.target.value)} maxLength={200} placeholder="e.g. Senior SWE" /></div>
      </div>
      <div className="space-y-1.5">
        <Label>Who they are</Label>
        <Chips options={CONTACT_RELATIONS} value={v.relation} onChange={(x) => set("relation", x)} />
      </div>
      <div className="space-y-1.5">
        <Label>Referral</Label>
        <Chips options={REFERRAL_STATUSES} value={v.referralStatus} onChange={(x) => set("referralStatus", x)} />
        {c?.askedOn && <p className="text-xs text-muted-foreground">Asked on {fmt(c.askedOn)}.</p>}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="ct-follow">Follow up on</Label>
        <div className="flex flex-wrap items-center gap-2">
          <Input id="ct-follow" type="date" value={v.nextFollowUp} onChange={(e) => set("nextFollowUp", e.target.value)} className="w-auto" />
          {[3, 7].map((d) => (
            <Button key={d} type="button" variant="outline" size="sm"
              onClick={() => set("nextFollowUp", new Date(Date.now() + d * 86_400_000).toLocaleDateString("en-CA"))}>
              In {d} days
            </Button>
          ))}
          {v.nextFollowUp && <Button type="button" variant="ghost" size="sm" onClick={() => set("nextFollowUp", "")}>Clear</Button>}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor="ct-email">Email <span className="font-normal text-muted-foreground">(optional)</span></Label><Input id="ct-email" type="email" value={v.email} onChange={(e) => set("email", e.target.value)} maxLength={320} /></div>
        <div className="space-y-1.5"><Label htmlFor="ct-li">LinkedIn <span className="font-normal text-muted-foreground">(optional)</span></Label><Input id="ct-li" type="url" value={v.linkedinUrl} onChange={(e) => set("linkedinUrl", e.target.value)} maxLength={2000} placeholder="https://linkedin.com/in/..." /></div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="ct-notes">Notes</Label>
        <Textarea id="ct-notes" value={v.notes} onChange={(e) => set("notes", e.target.value)} maxLength={5000} rows={3} placeholder="How you know them, what you asked, what they said" />
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-border pt-4">
        {c ? (
          <Button type="button" variant="ghost" size="sm" className="text-muted-foreground" onClick={remove} disabled={pending}><Trash2 /> Delete</Button>
        ) : <span />}
        <Button type="submit" disabled={pending || !v.name.trim()}>{pending && <Loader2 className="animate-spin" />} {c ? "Save" : "Add contact"}</Button>
      </div>
    </form>
  );
}
