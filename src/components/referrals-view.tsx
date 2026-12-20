"use client";

import { useMemo, useState, useTransition } from "react";
import { Check, Copy, ExternalLink, Link2, Loader2, Plus, Send, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { Contact } from "@/lib/contact-types";
import type { ReferOffer } from "@/lib/referrals";
import {
  askMessage, groupMessage, linkedinPost, type MessageMe, nudgeMessage, REFERRAL_RULES, REFERRAL_STATUS, type Referee, type ReferralJob,
  type ReferralOpportunity, thankMessage,
} from "@/lib/referral-types";
import {
  acceptReferOfferAction, applyViaReferralAction, askReferralAction, createReferPageAction, revokeReferPagesAction,
  saveReferralMeAction, thankReferralsAction, updateReferralAction,
} from "@/lib/referrals-actions";
import { cn } from "@/lib/utils";

type Page = { id: string; jobs: number; offers: number; created_at: string; revoked: boolean; companies: string[] | null };
type Me = MessageMe & { custom: boolean };

const fmt = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const sameCompany = (a: string | null, b: string | null) => {
  const k = (s: string | null) => (s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ")[0] ?? "";
  return !!k(a) && k(a) === k(b);
};

async function copy(text: string, what = "Message") {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${what} copied`);
  } catch {
    toast.error("Couldn't copy. Select the text and copy it instead.");
  }
}

/**
 * Referrals, per job. For each job: everyone you asked and where each stands. Ask 2+ people so one
 * slow reply doesn't hold you up; when one refers you, apply with their link and thank the rest.
 */
export function ReferralsView({ today, jobs, opportunities, me, contacts, pages, offers, site }: {
  today: string; jobs: ReferralJob[]; opportunities: ReferralOpportunity[]; me: Me; contacts: Contact[];
  pages: Page[]; offers: ReferOffer[]; site: string;
}) {
  const [ask, setAsk] = useState<AskTarget | null>(null);
  const todo = jobs.flatMap((j) => j.todo.map((t) => ({ job: j, t })));
  const active = jobs.filter((j) => !j.referredBy || !j.applied || j.todo.length);
  const done = jobs.filter((j) => !active.includes(j));
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Referrals</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Ask {REFERRAL_RULES.minReferees}+ people per job so one slow reply doesn&rsquo;t hold you up. When someone refers you, apply with their
            link and thank the others. If nothing comes in {REFERRAL_RULES.applyAnywayAfterDays} days, apply directly.
          </p>
        </div>
        <Button onClick={() => setAsk({ applicationId: null, company: "", role: "", jobRef: "", applied: false, preselect: [] })}><Plus /> Ask for a referral</Button>
      </div>

      {todo.length > 0 && (
        <section className="surface rounded-xl border border-border">
          <h2 className="border-b border-border px-4 py-3 text-sm font-semibold">Needs attention <span className="font-normal text-muted-foreground">({todo.length})</span></h2>
          <ul className="divide-y divide-border">
            {todo.slice(0, 12).map(({ job, t }, i) => (
              <li key={i} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
                <span className={cn("size-2 shrink-0 rounded-full", t.kind === "apply_via_link" || t.kind === "apply_anyway" ? "bg-amber-400" : t.kind === "thank" ? "bg-purple-400" : "bg-sky-400")} />
                <span className="min-w-0 flex-1"><span className="font-medium">{job.company}{job.role ? ` · ${job.role}` : ""}</span><span className="block text-xs text-muted-foreground">{t.text}</span></span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-sm font-semibold">Your jobs <span className="font-normal text-muted-foreground">({active.length})</span></h2>
        {active.length ? active.map((j) => <JobCard key={j.key} job={j} me={me} today={today} onAskMore={() => setAsk({ applicationId: j.applicationId, company: j.company, role: j.role ?? "", jobRef: j.jobRef ?? "", applied: j.applied, preselect: [] })} />)
          : <p className="surface rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">No referral asks yet. Start with the opportunities below.</p>}
        {done.length > 0 && <details className="text-sm"><summary className="cursor-pointer text-muted-foreground">Done ({done.length})</summary><div className="mt-3 space-y-3">{done.map((j) => <JobCard key={j.key} job={j} me={me} today={today} onAskMore={() => {}} />)}</div></details>}
      </section>

      {opportunities.length > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="text-sm font-semibold">Opportunities <span className="font-normal text-muted-foreground">({opportunities.length})</span></h2>
            <p className="text-xs text-muted-foreground">Open applications where you know someone and haven&rsquo;t asked yet. Warm leads (alumni, ex-colleagues) first.</p>
          </div>
          <ul className="surface divide-y divide-border overflow-hidden rounded-xl border border-border">
            {opportunities.slice(0, 25).map((o) => (
              <li key={o.applicationId} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{o.company} · {o.role}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {o.people.slice(0, 4).map((p) => `${p.name}${p.warm ? " ★" : ""}`).join(", ")}{o.people.length > 4 ? ` +${o.people.length - 4}` : ""}
                  </p>
                </div>
                <Button size="sm" variant="outline" onClick={() => setAsk({
                  applicationId: o.applicationId, company: o.company, role: o.role, jobRef: o.jobUrl ?? "",
                  applied: !["saved", "interested"].includes(o.status), preselect: o.people.slice(0, REFERRAL_RULES.minReferees + 1).map((p) => p.contactId),
                })}><Send /> Ask</Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <IntroCard me={me} />
      <ReferPageCard me={me} pages={pages} offers={offers} site={site}
        companies={pages.find((p) => !p.revoked)?.companies ?? [...new Set(opportunities.map((o) => o.company).concat(jobs.map((j) => j.company)))]} />

      <AskDialog target={ask} onClose={() => setAsk(null)} me={me} contacts={contacts} />
    </div>
  );
}

function JobCard({ job, me, today, onAskMore }: { job: ReferralJob; me: Me; today: string; onAskMore: () => void }) {
  const [pending, start] = useTransition();
  const waiting = job.referees.filter((r) => r.status === "asked" || r.status === "no_reply");
  const act = (fn: () => Promise<{ ok: boolean; error?: string }>, msg: string) => start(async () => {
    const r = await fn();
    if (!r.ok) toast.error(r.error ?? "Something went wrong.");
    else toast.success(msg);
  });
  return (
    <div className="surface rounded-xl border border-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium">{job.company}{job.role ? ` · ${job.role}` : ""}</p>
          <p className="text-xs text-muted-foreground">
            {job.applied ? "Applied" : "Not applied yet"}
            {job.jobRef ? <> · {/^https?:/.test(job.jobRef) ? <a href={job.jobRef} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">job link</a> : `Job ID ${job.jobRef}`}</> : null}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {job.referredBy && !job.applied && (
            <Button size="sm" disabled={pending} onClick={() => act(() => applyViaReferralAction(job.referredBy!.referralId), "Logged as applied with the referral")}>
              <Check /> I applied with {job.referredBy.firstName}&rsquo;s referral
            </Button>
          )}
          {!job.referredBy && <Button size="sm" variant="outline" onClick={onAskMore}><Users /> Ask more people</Button>}
        </div>
      </div>
      {job.todo[0] && <p className="mt-2 rounded-md bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-300">{job.todo[0].text}</p>}
      <ul className="mt-3 space-y-2">
        {job.referees.map((r) => (
          <RefereeRow key={r.referralId} r={r} job={job} me={me} today={today} someoneReferred={!!job.referredBy && job.referredBy.referralId !== r.referralId} onAct={act} pending={pending} />
        ))}
      </ul>
      {job.referredBy && waiting.length > 1 && (
        <div className="mt-3 flex justify-end">
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => act(() => thankReferralsAction(waiting.map((w) => w.referralId)), "Marked as thanked")}>
            Mark all {waiting.length} as thanked
          </Button>
        </div>
      )}
    </div>
  );
}

function RefereeRow({ r, job, me, today, someoneReferred, onAct, pending }: {
  r: Referee; job: ReferralJob; me: Me; today: string; someoneReferred: boolean; pending: boolean;
  onAct: (fn: () => Promise<{ ok: boolean; error?: string }>, msg: string) => void;
}) {
  const [linkOpen, setLinkOpen] = useState(false);
  const [link, setLink] = useState(r.referralLink ?? "");
  const meta = REFERRAL_STATUS[r.status];
  const waiting = r.status === "asked" || r.status === "no_reply";
  const days = Math.round((Date.parse(today) - Date.parse(r.askedOn)) / 86_400_000);
  const msgArgs = { to: r.name, me, company: job.company, role: job.role, jobRef: job.jobRef, applied: job.applied };
  const message = someoneReferred && waiting ? thankMessage(msgArgs) : waiting && days >= REFERRAL_RULES.slowAfterDays ? nudgeMessage(msgArgs) : askMessage(msgArgs);
  const label = someoneReferred && waiting ? "Copy thank-you" : waiting && days >= REFERRAL_RULES.slowAfterDays ? "Copy follow-up" : "Copy ask";
  return (
    <li className="rounded-lg border border-border px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 text-sm">
          <span className="font-medium">{r.name}</span>
          <span className="text-xs text-muted-foreground"> · asked {fmt(r.askedOn)}{waiting ? ` (${days}d)` : ""} via {r.channel}{r.respondedOn ? ` · ${r.status === "referred" ? "referred" : "replied"} ${fmt(r.respondedOn)}` : ""}</span>
        </span>
        <span className="rounded-full px-2 py-0.5 text-xs font-medium" style={{ color: meta.color, background: `${meta.color}1a` }}>{meta.label}</span>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {(waiting || r.status === "referred") && <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => copy(message)}><Copy /> {r.status === "referred" ? "Copy ask" : label}</Button>}
        {r.linkedinUrl && <Button size="sm" variant="outline" className="h-7 text-xs" asChild><a href={r.linkedinUrl} target="_blank" rel="noopener noreferrer"><ExternalLink /> LinkedIn</a></Button>}
        {waiting && !someoneReferred && <Button size="sm" className="h-7 text-xs" onClick={() => setLinkOpen((v) => !v)}><Check /> Referred me</Button>}
        {waiting && !someoneReferred && <Button size="sm" variant="ghost" className="h-7 text-xs" disabled={pending} onClick={() => onAct(() => updateReferralAction(r.referralId, { status: "declined" }), "Marked declined")}>Declined</Button>}
        {waiting && !someoneReferred && r.status !== "no_reply" && days >= REFERRAL_RULES.slowAfterDays && <Button size="sm" variant="ghost" className="h-7 text-xs" disabled={pending} onClick={() => onAct(() => updateReferralAction(r.referralId, { status: "no_reply" }), "Marked no reply")}>No reply</Button>}
        {waiting && someoneReferred && <Button size="sm" className="h-7 text-xs" disabled={pending} onClick={() => onAct(() => thankReferralsAction([r.referralId]), `Marked ${r.firstName} as thanked`)}><Check /> Thanked</Button>}
        {r.referralLink && <Button size="sm" variant="ghost" className="h-7 text-xs" asChild><a href={r.referralLink} target="_blank" rel="noopener noreferrer"><Link2 /> Referral link</a></Button>}
      </div>
      {linkOpen && (
        <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); onAct(() => updateReferralAction(r.referralId, { status: "referred", referralLink: link }), `${r.firstName} referred you`); setLinkOpen(false); }}>
          <Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Referral link from the email (optional)" className="h-8 text-xs" />
          <Button size="sm" type="submit" className="h-8" disabled={pending}>Save</Button>
        </form>
      )}
    </li>
  );
}

type AskTarget = { applicationId: string | null; company: string; role: string; jobRef: string; applied: boolean; preselect: string[] };

function AskDialog({ target, onClose, me, contacts }: { target: AskTarget | null; onClose: () => void; me: Me; contacts: Contact[] }) {
  return (
    <Dialog open={!!target} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Ask for a referral</DialogTitle>
          <DialogDescription>Pick 2 or more people. Copy each message, send it on LinkedIn or WhatsApp, then save.</DialogDescription>
        </DialogHeader>
        {target && <AskForm key={`${target.applicationId}-${target.company}`} t={target} me={me} contacts={contacts} onDone={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function AskForm({ t, me, contacts, onDone }: { t: AskTarget; me: Me; contacts: Contact[]; onDone: () => void }) {
  const [company, setCompany] = useState(t.company);
  const [role, setRole] = useState(t.role);
  const [jobRef, setJobRef] = useState(t.jobRef);
  const [applied, setApplied] = useState(t.applied);
  const [channel, setChannel] = useState<"linkedin" | "whatsapp" | "email" | "other">("linkedin");
  const [picked, setPicked] = useState<string[]>(t.preselect);
  const [q, setQ] = useState("");
  const [pending, start] = useTransition();
  const pool = useMemo(() => {
    const at = contacts.filter((c) => sameCompany(c.company, company));
    const others = q.trim() ? contacts.filter((c) => !at.includes(c) && `${c.name} ${c.company}`.toLowerCase().includes(q.toLowerCase())) : [];
    return [...at, ...others].slice(0, 30);
  }, [contacts, company, q]);
  const fixed = !!t.applicationId;
  const save = () => start(async () => {
    const r = await askReferralAction(fixed ? { contactIds: picked, applicationId: t.applicationId, channel } : { contactIds: picked, company, role, jobRef, channel });
    if (!r.ok) return void toast.error(r.error);
    toast.success(`Saved ${picked.length} ask${picked.length === 1 ? "" : "s"}`);
    onDone();
  });
  const chosen = contacts.filter((c) => picked.includes(c.id));
  return (
    <div className="space-y-4">
      {fixed ? (
        <p className="rounded-lg border border-border px-3 py-2 text-sm"><span className="font-medium">{company} · {role}</span><span className="block text-xs text-muted-foreground">{applied ? "You've applied: the message says so and asks them to refer you for it." : "Not applied yet: the message gives the job ID and asks for a referral first."}</span></p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5"><Label htmlFor="ak-co">Company</Label><Input id="ak-co" value={company} onChange={(e) => setCompany(e.target.value)} placeholder="e.g. Microsoft" /></div>
          <div className="space-y-1.5"><Label htmlFor="ak-role">Role</Label><Input id="ak-role" value={role} onChange={(e) => setRole(e.target.value)} placeholder="e.g. Software Engineer II" /></div>
          <div className="space-y-1.5"><Label htmlFor="ak-ref">Job ID or link</Label><Input id="ak-ref" value={jobRef} onChange={(e) => setJobRef(e.target.value)} placeholder="e.g. 200069046" /></div>
          <label className="flex items-center gap-2 text-sm sm:col-span-3"><input type="checkbox" checked={applied} onChange={(e) => setApplied(e.target.checked)} /> I&rsquo;ve already applied to this job</label>
        </div>
      )}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label>People {company ? `at ${company}` : ""} <span className="font-normal text-muted-foreground">({picked.length} picked)</span></Label>
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search other contacts" className="h-8 w-48 text-xs" />
        </div>
        <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-border p-2">
          {pool.length ? pool.map((c) => (
            <label key={c.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm hover:bg-accent/40">
              <input type="checkbox" checked={picked.includes(c.id)} onChange={(e) => setPicked((p) => e.target.checked ? [...p, c.id] : p.filter((x) => x !== c.id))} />
              <span className="min-w-0 flex-1 truncate">{c.name} <span className="text-xs text-muted-foreground">· {c.role ?? c.company}</span></span>
              {/warm lead/i.test(c.notes ?? "") && <span className="text-xs text-amber-400">★ warm</span>}
            </label>
          )) : <p className="px-2 py-3 text-xs text-muted-foreground">No contacts at {company || "this company"} yet. Add them on the Contacts page, or search above.</p>}
        </div>
        <div className="flex gap-1.5 text-xs">
          {(["linkedin", "whatsapp", "email", "other"] as const).map((c) => (
            <button key={c} type="button" onClick={() => setChannel(c)} className={cn("rounded-full border px-2.5 py-0.5 capitalize", channel === c ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground")}>{c === "linkedin" ? "LinkedIn" : c}</button>
          ))}
        </div>
      </div>
      {chosen.length > 0 && (
        <div className="space-y-2">
          <Label>Messages</Label>
          {chosen.map((c) => {
            const msg = askMessage({ to: c.name, me, company, role, jobRef, applied });
            return (
              <div key={c.id} className="rounded-lg border border-border p-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium">{c.name}</span>
                  <div className="flex gap-1.5">
                    <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => copy(msg)}><Copy /> Copy</Button>
                    {c.linkedinUrl && <Button size="sm" variant="outline" className="h-7 text-xs" asChild><a href={c.linkedinUrl} target="_blank" rel="noopener noreferrer"><ExternalLink /> LinkedIn</a></Button>}
                  </div>
                </div>
                <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-muted-foreground">{msg}</pre>
              </div>
            );
          })}
        </div>
      )}
      <div className="flex justify-end gap-2 border-t border-border pt-3">
        <Button variant="ghost" onClick={onDone}>Cancel</Button>
        <Button disabled={pending || !picked.length || !company.trim()} onClick={save}>{pending && <Loader2 className="animate-spin" />} Save {picked.length || ""} ask{picked.length === 1 ? "" : "s"}</Button>
      </div>
    </div>
  );
}

function IntroCard({ me }: { me: Me }) {
  const [intro, setIntro] = useState(me.intro);
  const [pitch, setPitch] = useState(me.pitch);
  const [pending, start] = useTransition();
  const sample = { to: "Aman Shroff", me: { ...me, intro, pitch }, company: "Adobe", role: "Software Development Engineer 3", jobRef: "R173717" };
  return (
    <details className="surface rounded-xl border border-border p-4" open={!me.custom}>
      <summary className="cursor-pointer text-sm font-semibold">Your message {me.custom ? "" : <span className="font-normal text-muted-foreground">(set this once)</span>}</summary>
      <div className="mt-3 space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="rf-intro">First paragraph: who you are</Label>
          <Textarea id="rf-intro" value={intro} onChange={(e) => setIntro(e.target.value)} maxLength={600} rows={3} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="rf-pitch">Second paragraph: why you, and that you&rsquo;re keen</Label>
          <Textarea id="rf-pitch" value={pitch} onChange={(e) => setPitch(e.target.value)} maxLength={600} rows={2} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {[true, false].map((applied) => (
            <div key={String(applied)} className="rounded-lg border border-border p-3">
              <p className="mb-1.5 text-xs font-medium text-muted-foreground">{applied ? "When you've already applied" : "When you haven't applied yet"}</p>
              <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed">{askMessage({ ...sample, applied })}</pre>
            </div>
          ))}
        </div>
        <div className="flex justify-end">
          <Button size="sm" disabled={pending} onClick={() => start(async () => {
            const r = await saveReferralMeAction(intro, pitch);
            if (r.ok) { toast.success("Saved"); } else toast.error(r.error);
          })}>{pending && <Loader2 className="animate-spin" />} Save</Button>
        </div>
      </div>
    </details>
  );
}

function ReferPageCard({ me, pages, offers, site, companies }: { me: Me; pages: Page[]; offers: ReferOffer[]; site: string; companies: string[] }) {
  const live = pages.find((p) => !p.revoked);
  const [url, setUrl] = useState(live ? `${site}/r/${live.id}` : "");
  const [pending, start] = useTransition();
  const open = offers.filter((o) => !o.handled);
  return (
    <section className="surface space-y-3 rounded-xl border border-border p-4">
      <div>
        <h2 className="text-sm font-semibold">&ldquo;Refer me&rdquo; link for groups</h2>
        <p className="text-xs text-muted-foreground">
          For your alumni WhatsApp group or a LinkedIn post: one link. People who can refer pick their company and leave their details; offers show up below, and you reach out with the job ID. LinkedIn shows the banner as the link&rsquo;s preview.
        </p>
      </div>
      {url ? (
        <div className="space-y-2">
          <div className="flex gap-2">
            <Input readOnly value={url} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
            <Button variant="outline" onClick={() => copy(url, "Link")}><Copy /> Link</Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => copy(groupMessage({ me, url, companies }), "Group message")}><Copy /> Copy WhatsApp group message</Button>
            <Button size="sm" variant="outline" onClick={() => copy(linkedinPost({ me, url, companies }), "LinkedIn post")}><Copy /> Copy LinkedIn post</Button>
            <Button size="sm" variant="outline" asChild style={{ background: "#0a66c2", color: "#fff" }}>
              <a href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`} target="_blank" rel="noopener noreferrer"><ExternalLink /> Post on LinkedIn</a>
            </Button>
            <Button size="sm" variant="outline" asChild><a href={`${url}/opengraph-image`} download="refer-me-banner.png" target="_blank" rel="noopener noreferrer">Banner image</a></Button>
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => start(async () => {
              const r = await createReferPageAction();
              if (r.ok) { setUrl(r.url); toast.success("New link made with your latest applications"); } else toast.error(r.error);
            })}>Refresh jobs</Button>
            <Button size="sm" variant="ghost" className="text-muted-foreground" disabled={pending} onClick={() => start(async () => {
              const r = await revokeReferPagesAction();
              if (r.ok) { setUrl(""); toast.success("Link turned off"); } else toast.error(r.error);
            })}>Turn off</Button>
          </div>
        </div>
      ) : (
        <Button size="sm" disabled={pending} onClick={() => start(async () => {
          const r = await createReferPageAction();
          if (r.ok) setUrl(r.url); else toast.error(r.error);
        })}>{pending && <Loader2 className="animate-spin" />} Make a link</Button>
      )}
      {offers.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-medium">Offers ({open.length} new)</p>
          {offers.slice(0, 20).map((o) => (
            <div key={o.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm">
              <span className="min-w-0 flex-1">
                <span className="font-medium">{o.name}</span>{o.company ? ` · ${o.company}` : ""}
                <span className="block text-xs text-muted-foreground">{[o.job, o.contact, o.message].filter(Boolean).join(" · ")}</span>
              </span>
              {o.handled ? <span className="text-xs text-muted-foreground">Added</span> : (
                <Button size="sm" variant="outline" className="h-7 text-xs" disabled={pending} onClick={() => start(async () => {
                  const r = await acceptReferOfferAction(o.id);
                  if (r.ok) toast.success(`${o.name} added as a referrer`); else toast.error(r.error);
                })}><Plus /> Add as referrer</Button>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
