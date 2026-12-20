"use client";

import { useMemo, useState } from "react";
import { Check, Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

type Job = { key: string; company: string; role: string; jobRef: string | null };
const OTHER = "__other__";
const ANY = "__any__";
const k = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * The public "I can refer" form. Every company the student is targeting is listed (searchable),
 * plus "Other" to type any company. Where there are open applications the referrer can pick one,
 * or offer for another role with a job link.
 */
export function ReferOfferForm({ id, jobs, companies: all, name: owner }: { id: string; jobs: Job[]; companies: string[]; name: string }) {
  const companies = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of [...all, ...jobs.map((j) => j.company)]) if (!m.has(k(c))) m.set(k(c), c);
    return [...m.values()].sort((a, b) => a.localeCompare(b));
  }, [all, jobs]);
  const [q, setQ] = useState("");
  const [company, setCompany] = useState("");
  const [otherCompany, setOtherCompany] = useState("");
  const [jobKey, setJobKey] = useState("");
  const [jobLink, setJobLink] = useState("");
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const shown = q.trim() ? companies.filter((c) => k(c).includes(k(q))) : companies;
  const roles = company && company !== OTHER ? jobs.filter((j) => k(j.company) === k(company)) : [];
  const finalCompany = company === OTHER ? otherCompany.trim() : company;
  const wantsLink = company === OTHER || !roles.length || jobKey === ANY;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const note = [jobLink.trim() && `Role/job: ${jobLink.trim()}`, message.trim()].filter(Boolean).join(" · ");
      const r = await fetch(`/api/r/${id}`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, company: finalCompany, contact, jobKey: jobKey === ANY ? "" : jobKey, message: note }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "Couldn't send. Try again.");
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (done)
    return (
      <div className="surface rounded-xl border border-border p-6 text-center">
        <Check className="mx-auto size-8 text-primary" />
        <p className="mt-2 font-semibold">Thank you!</p>
        <p className="text-sm text-muted-foreground">{owner} will reach out with the resume and job ID.</p>
      </div>
    );

  return (
    <form onSubmit={submit} className="surface space-y-4 rounded-xl border border-border p-5">
      <div className="space-y-2">
        <Label htmlFor="ro-q">Where do you work? <span className="font-normal text-muted-foreground">({companies.length} companies)</span></Label>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input id="ro-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your company" className="pl-9" />
        </div>
        <div className="flex max-h-56 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-border p-2">
          {shown.map((c) => (
            <button key={c} type="button" onClick={() => { setCompany(c); setJobKey(""); }}
              className={cn("rounded-full border px-3 py-1 text-xs font-medium", company === c ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground")}>
              {c}
            </button>
          ))}
          <button type="button" onClick={() => { setCompany(OTHER); setJobKey(""); }}
            className={cn("rounded-full border border-dashed px-3 py-1 text-xs font-medium", company === OTHER ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground")}>
            Other company…
          </button>
        </div>
        {company === OTHER && <Input value={otherCompany} onChange={(e) => setOtherCompany(e.target.value)} maxLength={200} placeholder="Your company" autoFocus />}
      </div>

      {company && company !== OTHER && roles.length > 0 && (
        <div className="space-y-2">
          <Label>Which role can you refer for?</Label>
          <div className="space-y-1.5">
            {roles.map((j) => (
              <label key={j.key} className={cn("flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-sm", jobKey === j.key ? "border-primary bg-primary/5" : "border-border")}>
                <input type="radio" name="job" className="mt-1" checked={jobKey === j.key} onChange={() => setJobKey(j.key)} />
                <span className="min-w-0">
                  <span className="block font-medium">{j.role}</span>
                  {j.jobRef && /^https?:/.test(j.jobRef) && <a href={j.jobRef} target="_blank" rel="noopener noreferrer" className="block truncate text-xs text-primary hover:underline">{j.jobRef}</a>}
                </span>
              </label>
            ))}
            <label className={cn("flex cursor-pointer items-center gap-2 rounded-lg border p-2.5 text-sm", jobKey === ANY ? "border-primary bg-primary/5" : "border-border")}>
              <input type="radio" name="job" checked={jobKey === ANY} onChange={() => setJobKey(ANY)} />
              <span>Another role at {company}</span>
            </label>
          </div>
        </div>
      )}
      {finalCompany && wantsLink && (
        <div className="space-y-1.5">
          <Label htmlFor="ro-link">Role or job link you can refer for <span className="font-normal text-muted-foreground">(optional)</span></Label>
          <Input id="ro-link" value={jobLink} onChange={(e) => setJobLink(e.target.value)} maxLength={500} placeholder="e.g. SDE 2 Backend, or a careers link" />
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor="ro-name">Your name</Label><Input id="ro-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required /></div>
        <div className="space-y-1.5"><Label htmlFor="ro-contact">Phone, email or LinkedIn</Label><Input id="ro-contact" value={contact} onChange={(e) => setContact(e.target.value)} maxLength={320} /></div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="ro-msg">Note <span className="font-normal text-muted-foreground">(optional)</span></Label>
        <Textarea id="ro-msg" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={500} rows={2} placeholder="e.g. Send me your resume on WhatsApp" />
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button type="submit" className="w-full" disabled={busy || !name.trim() || !finalCompany}>{busy && <Loader2 className="animate-spin" />} I can refer</Button>
    </form>
  );
}
