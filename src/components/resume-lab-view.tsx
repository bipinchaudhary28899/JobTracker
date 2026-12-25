"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Check, CircleAlert, Copy, Loader2, Minus, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";
import { NativeSelect } from "@/components/native-select";
import { DiffView, EvidenceList } from "@/components/resume-diff";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  checkJobAction, compareVersionsAction, dismissSuggestionAction, previewEditsAction, recordResumeSentAction, restoreVersionAction, saveEditsAction, versionSourceAction,
} from "@/lib/resume-lab-actions";
import type { ResumeDiff } from "@/lib/resume-diff";
import type { JobCheck, PendingSuggestion, ResumeHistory, ResumeLab, VersionDiff } from "@/lib/resume-lab";
import type { Match, MatchState } from "@/lib/resume-match";
import { cn } from "@/lib/utils";

export type LabTab = "match" | "versions" | "callbacks";
const TABS: { key: LabTab; label: string }[] = [
  { key: "match", label: "Match to a job" }, { key: "versions", label: "Versions" }, { key: "callbacks", label: "Callbacks" },
];
const day = (d: string | null) => (d ? new Date(d + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "date not known");
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const card = "surface rounded-xl border border-border p-5";

export function ResumeLabView({ lab, tab, history }: { lab: ResumeLab; tab: LabTab; history: ResumeHistory | null }) {
  const copies = lab.resumes.length - new Set(lab.resumes.map((r) => r.hash)).size;
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Resumes</h1>
        <p className="text-sm text-muted-foreground">
          {lab.resumes.length === 0 ? "Match your resume to a job, keep every version, and see which one gets replies."
            : copies > 0 ? `${many(lab.resumes.length, "resume")}, but only ${many(lab.resumes.length - copies, "different text")}. Resumes with the same text are counted as one here.`
              : `${many(lab.resumes.length, "resume")}, each with its own text.`}
        </p>
      </div>
      <nav className="flex gap-1 border-b border-border" aria-label="Resume sections">
        {TABS.map((t) => (
          <Link key={t.key} href={`/resumes?tab=${t.key}`} aria-current={tab === t.key ? "page" : undefined}
            className={cn("-mb-px border-b-2 px-3 py-2 text-sm", tab === t.key ? "border-primary font-medium" : "border-transparent text-muted-foreground hover:text-foreground")}>
            {t.label}
          </Link>
        ))}
      </nav>
      {/* Callbacks work without LaTeX; the other two need the text. */}
      {tab === "callbacks" ? <Callbacks lab={lab} /> : lab.resumes.length === 0 ? (
        <div className={card}>
          <h2 className="font-semibold">Add a resume with its LaTeX source</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {lab.withoutText ? `You have ${many(lab.withoutText, "resume")} saved without LaTeX source. ` : ""}The text is read from the .tex file, so a PDF alone isn&apos;t enough. In Overleaf, download main.tex and upload it with the PDF.
          </p>
          <Button className="mt-3" asChild><Link href="/profile?tab=resumes">Add a resume</Link></Button>
        </div>
      ) : tab === "match" ? <MatchTab lab={lab} /> : history ? <Versions key={history.resume.id} lab={lab} history={history} /> : null}
    </div>
  );
}

// ---------------------------------------------------------------- match

type Sent = { resumeId: string | null; jobText: string; applicationId: string | null };

function MatchTab({ lab }: { lab: ResumeLab }) {
  const [busy, start] = useTransition();
  const [resumeId, setResumeId] = useState("");
  const [applicationId, setApplicationId] = useState("");
  const [jobText, setJobText] = useState("");
  const [result, setResult] = useState<{ check: JobCheck; sent: Sent } | null>(null);

  const check = (sent: Sent) => start(async () => {
    const r = await checkJobAction(sent);
    if (!r.ok) return void toast.error(r.error);
    setResult({ check: r.data, sent });
  });

  return (
    <div className="space-y-5">
      <form className={cn(card, "space-y-4")} onSubmit={(e) => { e.preventDefault(); check({ resumeId: resumeId || null, jobText: applicationId ? "" : jobText, applicationId: applicationId || null }); }}>
        {lab.jobs.length > 0 && (
          <div className="space-y-1.5">
            <Label htmlFor="rl-app">Job</Label>
            <NativeSelect id="rl-app" value={applicationId} onChange={(e) => setApplicationId(e.target.value)}>
              <option value="">Paste a job description</option>
              {lab.jobs.map((j) => <option key={j.id} value={j.id}>{j.title} at {j.company}</option>)}
            </NativeSelect>
          </div>
        )}
        {!applicationId && (
          <div className="space-y-1.5">
            <Label htmlFor="rl-jd">Job description</Label>
            <Textarea id="rl-jd" rows={8} className="max-h-96" maxLength={20000} value={jobText} onChange={(e) => setJobText(e.target.value)} placeholder="Paste the whole posting, including its requirements" />
          </div>
        )}
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-56 flex-1 space-y-1.5">
            <Label htmlFor="rl-resume">Resume</Label>
            <NativeSelect id="rl-resume" value={resumeId} onChange={(e) => setResumeId(e.target.value)}>
              <option value="">Pick the closest one for me</option>
              {lab.resumes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </NativeSelect>
          </div>
          <Button type="submit" disabled={busy || (!applicationId && jobText.trim().length < 80)}>{busy && <Loader2 className="animate-spin" />} Compare</Button>
        </div>
      </form>
      {result && <Report key={`${result.check.resume.id}-${result.check.resume.number}-${result.sent.applicationId}-${result.sent.jobText.length}`} {...result} onSaved={(id) => check({ ...result.sent, resumeId: id })} />}
    </div>
  );
}

const STATE: Record<MatchState, { label: (m: Match) => string; tone: "good" | "part" | "bad" }> = {
  shown: { label: (m) => `Shown in ${m.where.slice(0, 2).join(" and ")}`, tone: "good" },
  listed: { label: () => "Only in your skills list or summary", tone: "good" },
  covered: { label: (m) => `Covered by ${m.where[0]}`, tone: "good" },
  elsewhere: { label: (m) => `Not in this resume, but in: ${m.where[0]}`, tone: "part" },
  alternative: { label: (m) => `Not needed: the job also accepts ${m.where[0]}`, tone: "part" },
  missing: { label: () => "Not on your profile or resume", tone: "bad" },
};

function SkillRows({ title, rows }: { title: string; rows: Match[] }) {
  if (!rows.length) return null;
  return (
    <div>
      <h3 className="text-sm font-medium">{title}</h3>
      <ul className="mt-2 divide-y divide-border">
        {rows.map((m) => {
          const s = STATE[m.state];
          return (
            <li key={m.skill} className="flex items-start gap-2.5 py-2 text-sm" title={`The job says: ${m.asked}`}>
              {s.tone === "good" ? <Check className="mt-0.5 size-4 shrink-0 text-[var(--signal)]" aria-label="Has it" /> : s.tone === "bad" ? <X className="mt-0.5 size-4 shrink-0 text-destructive" aria-label="Missing" /> : <Minus className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-label="Partly" />}
              <span className="w-28 shrink-0 font-medium sm:w-40">{m.skill}</span>
              <span className="min-w-0 text-muted-foreground">{s.label(m)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Report({ check: c, sent, onSaved }: { check: JobCheck; sent: Sent; onSaved: (id: string) => void }) {
  return (
    <>
      <section className={cn(card, "space-y-4")}>
        <div>
          <h2 className="font-semibold">
            {c.must.total ? `${c.resume.name} covers ${c.must.met} of ${c.must.total} required skills` : `${c.resume.name} covers ${c.nice.met} of ${c.nice.total} skills`}
          </h2>
          <p className="text-sm text-muted-foreground">
            {[
              c.tried.length > 1 ? `Closest of your ${c.tried.length} different texts` : "",
              c.must.total && c.nice.total ? `${c.nice.met} of ${c.nice.total} nice-to-haves` : "",
              c.years ? `Asks for ${c.years.asked} years; you have ${c.years.have}` : "",
            ].filter(Boolean).join(". ")}
          </p>
        </div>
        <SkillRows title="Required" rows={c.matches.filter((m) => m.must)} />
        <SkillRows title="Nice to have" rows={c.matches.filter((m) => !m.must)} />
        {c.advice.length > 0 && (
          <ul className="space-y-3 border-t border-border pt-4">
            {c.advice.map((a) => (
              <li key={a.title} className="flex gap-2.5 text-sm">
                <CircleAlert className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <div><p className="font-medium">{a.title}</p><p className="text-muted-foreground">{a.detail}</p></div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Suggestions c={c} sent={sent} onSaved={onSaved} />

      {c.experience.length > 0 && (
        <section className={card}>
          <h2 className="font-semibold">Your most relevant experience</h2>
          <p className="text-sm text-muted-foreground">Lines you already have that fit this job best. Useful for a cover note or an interview answer too.</p>
          <ol className="mt-3 divide-y divide-border">
            {c.experience.map((e) => (
              <li key={e.text} className="py-3 text-sm">
                <p>{e.text}</p>
                <p className="mt-1 text-xs text-muted-foreground">{e.entry ? `${e.entry}. ` : ""}Shows {e.matches.join(", ")}.{e.inResume ? "" : ` Not in this resume; it's from ${e.source}.`}</p>
              </li>
            ))}
          </ol>
        </section>
      )}
    </>
  );
}

function SuggestionRow({ checked, onChange, title, meta, before, after, reason, evidence, note, disabled, children }: {
  checked: boolean; onChange: (on: boolean) => void; title: string; meta?: string; before: string; after: string; reason: string;
  evidence: { source: string; quote: string }[]; note?: string; disabled?: boolean; children?: React.ReactNode;
}) {
  return (
    <li className="py-3">
      <div className="flex gap-3">
        <Checkbox className="mt-0.5" checked={checked} disabled={disabled} onCheckedChange={(v) => onChange(v === true)} aria-label={title} />
        <div className="min-w-0 flex-1 space-y-1.5 text-sm">
          <p className="font-medium">{title}{meta && <span className="ml-2 font-normal text-muted-foreground">{meta}</span>}</p>
          {before === after ? <p>{after}</p> : <><p className="text-muted-foreground line-through decoration-destructive/50">{before}</p><p>{after}</p></>}
          <p className="text-xs"><span className="font-medium">Why:</span> {reason}</p>
          {before !== after && <div className="text-xs"><EvidenceList evidence={evidence} /></div>}
          {note && <p className="text-xs text-muted-foreground">{note}</p>}
          {children}
        </div>
      </div>
    </li>
  );
}

function PendingRow({ p, checked, onChange }: { p: PendingSuggestion; checked: boolean; onChange: (on: boolean) => void }) {
  const router = useRouter();
  const [gone, setGone] = useState(false);
  const [busy, start] = useTransition();
  if (gone) return null;
  const dismiss = () => start(async () => {
    const r = await dismissSuggestionAction(p.id);
    if (!r.ok) return void toast.error(r.error);
    onChange(false);
    setGone(true);
    router.refresh();
  });
  return (
    <SuggestionRow
      checked={checked} onChange={onChange} disabled={p.stale} title={`Reword ${p.where || "a line"}`} meta={p.by ? `from ${p.by}` : undefined}
      before={p.before} after={p.after.replace(/\*\*/g, "")} reason={p.reason} evidence={p.evidence}
      note={p.stale ? "The resume has changed since this was suggested, so it can't be used." : p.newWords.length ? `Words that are new here, so check they're true: ${p.newWords.join(", ")}` : undefined}
    >
      <Button size="sm" variant="ghost" className="-ml-2" disabled={busy} onClick={dismiss}>Dismiss</Button>
    </SuggestionRow>
  );
}

/** Pick suggestions, see exactly what they change, then save them as a new version. */
function Suggestions({ c, sent, onSaved }: { c: JobCheck; sent: Sent; onSaved: (id: string) => void }) {
  const router = useRouter();
  const [picks, setPicks] = useState<string[]>([]);
  const [pendingIds, setPending] = useState<string[]>([]);
  const [preview, setPreview] = useState<ResumeDiff | null>(null);
  const [asCopy, setAsCopy] = useState(false);
  const [company, setCompany] = useState("");
  const [busy, start] = useTransition();
  const toggle = (set: typeof setPicks, id: string) => (on: boolean) => set((l) => (on ? [...l.filter((x) => x !== id), id] : l.filter((x) => x !== id)));
  const input = { resumeId: c.resume.id, number: c.resume.number, jobText: sent.jobText, applicationId: sent.applicationId, picks, pendingIds };
  const n = picks.length + pendingIds.length;

  const show = () => start(async () => {
    const r = await previewEditsAction(input);
    if (r.ok) setPreview(r.data); else toast.error(r.error);
  });
  const save = () => start(async () => {
    const r = await saveEditsAction({ ...input, company: asCopy ? company : null });
    if (!r.ok) return void toast.error(r.error);
    toast.success(`Saved as ${r.data.name}, version ${r.data.number}`);
    setPreview(null);
    router.refresh();
    onSaved(r.data.id);
  });

  return (
    <section className={card}>
      <h2 className="font-semibold">Suggested changes</h2>
      <p className="text-sm text-muted-foreground">Each one uses only what your profile{c.baseName ? ` and ${c.baseName}` : " and first resumes"} already say.</p>
      {c.suggestions.length + c.pending.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">Nothing to reorder or add for this job.</p>
      ) : (
        <ul className="mt-2 divide-y divide-border">
          {c.pending.map((p) => <PendingRow key={p.id} p={p} checked={pendingIds.includes(p.id)} onChange={toggle(setPending, p.id)} />)}
          {c.suggestions.map((s) => (
            <SuggestionRow key={s.id} checked={picks.includes(s.id)} onChange={toggle(setPicks, s.id)} title={s.title} before={s.before} after={s.after} reason={s.reason} evidence={s.evidence} />
          ))}
        </ul>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-4">
        <Button onClick={show} disabled={!n || busy}>{busy && !preview && <Loader2 className="animate-spin" />} Preview {n ? many(n, "change") : "changes"}</Button>
        <AskClaude resume={c.resume.name} />
      </div>

      <Dialog open={!!preview} onOpenChange={(o) => !o && setPreview(null)}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>What will change</DialogTitle>
            <DialogDescription>Nothing is saved yet. Read it through: these are your words to stand behind.</DialogDescription>
          </DialogHeader>
          {preview && <DiffView diff={preview} />}
          <div className="space-y-3 border-t border-border pt-4">
            <label className="flex items-center gap-2 text-sm"><input type="radio" name="rl-target" checked={!asCopy} onChange={() => setAsCopy(false)} /> Save as version {c.resume.number + 1} of {c.resume.name}</label>
            <label className="flex items-center gap-2 text-sm"><input type="radio" name="rl-target" checked={asCopy} onChange={() => setAsCopy(true)} /> Save as a new resume for a company</label>
            {asCopy && <Input aria-label="Company" placeholder="Company name" maxLength={200} value={company} onChange={(e) => setCompany(e.target.value)} />}
            <p className="text-xs text-muted-foreground">This saves the LaTeX. To get the PDF, copy it into Overleaf from Versions, recompile, and upload the new PDF.</p>
            <Button onClick={save} disabled={busy || (asCopy && !company.trim())}>{busy && <Loader2 className="animate-spin" />} Save</Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}

async function copy(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(done);
  } catch {
    toast.error("Your browser blocked copying.");
  }
}

function AskClaude({ resume }: { resume: string }) {
  const prompt = `Use JobTracker to improve my resume ${resume} for the job below. Call match_resume_to_job first, then suggest_resume_edits with better wording for the lines that matter most. Use only facts it returns, quote them as evidence, and never add anything I haven't done. Ask me if a stronger line needs a fact that isn't there.\n\nJob description:\n`;
  return <Button variant="outline" onClick={() => copy(prompt, "Copied. Paste it into Claude with the job description.")}><Copy /> Copy a prompt for rewording</Button>;
}

// ---------------------------------------------------------------- versions

const SOURCES: Record<string, string> = { upload: "uploaded", agent: "saved by a connected AI", optimizer: "edited here", restore: "restored" };

function Versions({ lab, history }: { lab: ResumeLab; history: ResumeHistory }) {
  const router = useRouter();
  const { resume, versions } = history;
  const row = lab.resumes.find((r) => r.id === resume.id)!;
  const twins = lab.resumes.filter((r) => r.hash === row.hash && r.id !== row.id);
  const latest = versions[0].number;
  const base = lab.resumes.find((r) => /[\s_.-](base|master)$/i.test(r.name) && r.id !== resume.id);
  const [from, setFrom] = useState(latest > 1 ? `${resume.id}:${latest - 1}` : base ? `${base.id}:` : "");
  const [to, setTo] = useState(String(latest));
  const [diff, setDiff] = useState<VersionDiff | null>(null);
  const changes = useRef<HTMLElement>(null);
  // "See changes" sits in the list above, so bring the result into view once it is there.
  const jump = useRef(false);
  useEffect(() => {
    if (diff && jump.current) changes.current?.scrollIntoView();
    jump.current = false;
  }, [diff]);
  const [busy, start] = useTransition();

  const compare = (a = from, b = to) => start(async () => {
    const [id, n] = a.split(":");
    if (!id) return void toast.error("Choose what to compare with.");
    const r = await compareVersionsAction({ resumeId: id, number: n ? Number(n) : undefined }, { resumeId: resume.id, number: Number(b) });
    if (r.ok) setDiff(r.data); else toast.error(r.error);
  });
  const copyTex = (number: number) => start(async () => {
    const r = await versionSourceAction({ resumeId: resume.id, number });
    if (r.ok) await copy(r.data, `Copied the LaTeX of version ${number}`); else toast.error(r.error);
  });
  const restore = (number: number) => start(async () => {
    const r = await restoreVersionAction(resume.id, number);
    if (!r.ok) return void toast.error(r.error);
    toast.success(r.data.added ? `Version ${number} is back, as version ${r.data.number}` : "That's already the current text");
    router.refresh();
  });

  return (
    <div className="space-y-5">
      <section className={cn(card, "space-y-4")}>
        <div className="space-y-1.5">
          <Label htmlFor="rl-which">Resume</Label>
          <NativeSelect id="rl-which" value={resume.id} onChange={(e) => router.push(`/resumes?tab=versions&resume=${e.target.value}`)}>
            {lab.resumes.map((r) => <option key={r.id} value={r.id}>{r.name}{r.number > 1 ? `, ${r.number} versions` : ""}{r.pending ? `, ${many(r.pending, "suggestion")} waiting` : ""}</option>)}
          </NativeSelect>
        </div>
        {twins.length > 0 && <p className="text-sm text-muted-foreground">Same text as {many(twins.length, "other resume")}: {twins.slice(0, 5).map((t) => t.company ?? t.name).join(", ")}{twins.length > 5 ? " and more" : ""}.</p>}
        {row.hasPdf && row.pdfRevision !== null && row.pdfRevision < latest && (
          <p className="flex gap-2 text-sm"><CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" /><span>The saved PDF is still version {row.pdfRevision}. Copy version {latest} into Overleaf, recompile, and upload the new PDF before sending it.</span></p>
        )}
        <ol className="divide-y divide-border rounded-lg border border-border">
          {versions.map((v) => (
            <li key={v.id} className="flex flex-wrap items-center gap-3 px-3 py-3">
              <div className="min-w-0 flex-1 basis-64 text-sm">
                <p className="font-medium">Version {v.number}{v.number === latest && <span className="ml-2 font-normal text-muted-foreground">current</span>}</p>
                <p className="text-muted-foreground">{v.reason ?? "No reason was recorded."}</p>
                <p className="text-xs text-muted-foreground">
                  {[day(v.on), SOURCES[v.source], v.madeFor && !v.reason?.includes(v.madeFor) ? `for ${v.madeFor}` : "", v.sent ? `sent ${many(v.sent, "time")}, ${many(v.callbacks, "callback")}` : "not sent yet"].filter(Boolean).join(" · ")}
                </p>
              </div>
              <div className="-ml-2.5 flex flex-wrap gap-1 sm:ml-0">
                {v.number > 1 && <Button size="sm" variant="ghost" disabled={busy} onClick={() => { jump.current = true; setFrom(`${resume.id}:${v.number - 1}`); setTo(String(v.number)); compare(`${resume.id}:${v.number - 1}`, String(v.number)); }}>See changes</Button>}
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => copyTex(v.number)}><Copy /> LaTeX</Button>
                {v.number !== latest && <Button size="sm" variant="ghost" disabled={busy} onClick={() => restore(v.number)}><RotateCcw /> Restore</Button>}
              </div>
            </li>
          ))}
        </ol>
      </section>

      {history.pending.length > 0 && <WaitingEdits key={history.pending.map((p) => p.id).join()} resumeId={resume.id} name={resume.name} number={latest} pending={history.pending} />}

      <section ref={changes} className={cn(card, "scroll-mt-20 space-y-4")}>
        <h2 className="font-semibold">What changed</h2>
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-48 flex-1 space-y-1.5">
            <Label htmlFor="rl-from">From</Label>
            <NativeSelect id="rl-from" value={from} onChange={(e) => setFrom(e.target.value)}>
              <option value="">Choose a resume</option>
              {versions.filter((v) => String(v.number) !== to).map((v) => <option key={v.id} value={`${resume.id}:${v.number}`}>This resume, version {v.number}</option>)}
              {lab.resumes.filter((r) => r.id !== resume.id && r.hash !== row.hash).map((r) => <option key={r.id} value={`${r.id}:`}>{r.name}</option>)}
            </NativeSelect>
          </div>
          <div className="min-w-48 flex-1 space-y-1.5">
            <Label htmlFor="rl-to">To</Label>
            <NativeSelect id="rl-to" value={to} onChange={(e) => setTo(e.target.value)}>
              {versions.map((v) => <option key={v.id} value={v.number}>{resume.name}, version {v.number}</option>)}
            </NativeSelect>
          </div>
          <Button disabled={busy || !from} onClick={() => compare()}>{busy && <Loader2 className="animate-spin" />} Compare</Button>
        </div>
        {diff && (
          <div className="space-y-4 border-t border-border pt-4">
            <div>
              <h3 className="text-sm font-medium">{diff.from.name}, version {diff.from.number}, to {diff.to.name}, version {diff.to.number}</h3>
              {diff.reasons.map((r) => <p key={r.number} className="text-sm text-muted-foreground">Version {r.number}: {r.reason}</p>)}
            </div>
            <DiffView diff={diff} />
          </div>
        )}
      </section>
    </div>
  );
}

/** Rewording a connected AI proposed, ready to preview without pasting the job again. */
function WaitingEdits({ resumeId, name, number, pending }: { resumeId: string; name: string; number: number; pending: PendingSuggestion[] }) {
  const router = useRouter();
  const [ids, setIds] = useState<string[]>([]);
  const [preview, setPreview] = useState<ResumeDiff | null>(null);
  const [busy, start] = useTransition();
  const input = { resumeId, number, picks: [], pendingIds: ids };
  const show = () => start(async () => { const r = await previewEditsAction(input); if (r.ok) setPreview(r.data); else toast.error(r.error); });
  const save = () => start(async () => {
    const r = await saveEditsAction(input);
    if (!r.ok) return void toast.error(r.error);
    toast.success(`Saved as version ${r.data.number}`);
    setPreview(null);
    router.refresh();
  });
  return (
    <section className={card}>
      <h2 className="font-semibold">Waiting for your yes</h2>
      <p className="text-sm text-muted-foreground">Every number, skill and name here was checked against your profile and base resume. The wording is still yours to judge.</p>
      <ul className="mt-2 divide-y divide-border">
        {pending.map((p) => <PendingRow key={p.id} p={p} checked={ids.includes(p.id)} onChange={(on) => { setPreview(null); setIds((l) => (on ? [...l.filter((x) => x !== p.id), p.id] : l.filter((x) => x !== p.id))); }} />)}
      </ul>
      <div className="mt-3 space-y-4 border-t border-border pt-4">
        {preview && <DiffView diff={preview} />}
        {preview
          ? <Button disabled={busy} onClick={save}>{busy && <Loader2 className="animate-spin" />} Save as version {number + 1} of {name}</Button>
          : <Button disabled={busy || !ids.length} onClick={show}>{busy && <Loader2 className="animate-spin" />} Preview {ids.length ? many(ids.length, "change") : "changes"}</Button>}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- callbacks

function Callbacks({ lab }: { lab: ResumeLab }) {
  const { sent, unknown, unknownVersion } = lab.totals;
  const used = lab.texts.filter((t) => t.sent);
  return (
    <div className="space-y-5">
      <section className={card}>
        <h2 className="font-semibold">Which text got replies</h2>
        <p className="text-sm text-muted-foreground">
          {sent === 0 ? "No applications sent yet."
            : unknown + unknownVersion === 0 ? `All ${many(sent, "application")} have their resume recorded.`
              : `The exact text is known for ${sent - unknown - unknownVersion} of ${many(sent, "application")}.${unknownVersion ? ` ${unknownVersion} name a resume that had no text saved at the time.` : ""}`}
        </p>
        {used.length > 0 && (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-border text-left text-muted-foreground"><th className="py-2 pr-3 font-medium">Text</th><th className="px-3 py-2 text-right font-medium">Sent</th><th className="px-3 py-2 text-right font-medium">Callbacks</th><th className="py-2 pl-3 text-right font-medium">Interviews</th></tr></thead>
              <tbody className="divide-y divide-border">
                {used.map((t) => (
                  <tr key={t.hash}>
                    <td className="py-2 pr-3">{t.resumes[0]}{t.resumes.length > 1 && <span className="text-muted-foreground"> and {many(t.resumes.length - 1, "other")} with the same text</span>}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{t.sent}</td><td className="px-3 py-2 text-right tabular-nums">{t.callbacks}</td><td className="py-2 pl-3 text-right tabular-nums">{t.interviews}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-muted-foreground">Callbacks are rare, so a small difference between two texts can easily be luck.</p>
          </div>
        )}
      </section>
      <section className={card}>
        <h2 className="font-semibold">Your callbacks</h2>
        <p className="text-sm text-muted-foreground">{lab.callbacks.length ? "Record which resume you sent, if you remember. Leave it empty rather than guess." : "No callbacks yet. They show up here when an application moves to a recruiter reply, test or interview."}</p>
        <ul className="mt-2 divide-y divide-border">
          {lab.callbacks.map((c) => <CallbackRow key={c.id} c={c} resumes={lab.allResumes} />)}
        </ul>
      </section>
    </div>
  );
}

function CallbackRow({ c, resumes }: { c: ResumeLab["callbacks"][number]; resumes: ResumeLab["allResumes"] }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const set = (id: string) => start(async () => {
    const r = await recordResumeSentAction(c.id, id || null);
    if (!r.ok) return void toast.error(r.error);
    router.refresh();
  });
  return (
    <li className="flex flex-wrap items-center gap-3 py-3 text-sm">
      <div className="min-w-0 flex-1 basis-60">
        <p><Link href={`/applications?scope=all&open=${c.id}`} className="font-medium hover:underline">{c.title} at {c.company}</Link></p>
        <p className="text-xs text-muted-foreground">{c.reached}, {day(c.calledOn)}. Applied {day(c.applied)}.{c.number ? ` Sent version ${c.number}.` : c.resumeId ? " Its text on that day wasn't saved." : ""}</p>
      </div>
      <NativeSelect aria-label={`Resume sent to ${c.company}`} className="w-full sm:w-64" value={c.resumeId ?? ""} disabled={busy} onChange={(e) => set(e.target.value)}>
        <option value="">Not recorded</option>
        {resumes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
      </NativeSelect>
    </li>
  );
}
