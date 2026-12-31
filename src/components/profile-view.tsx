"use client";

import { type ReactNode, useState, useTransition } from "react";
import { Check, Copy, ExternalLink, Loader2, Pencil, Plus, Share2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ApplicationQuestionsCard } from "@/components/application-questions";
import { BrandIcon, type BrandIconName } from "@/components/brand-icons";
import { NativeSelect } from "@/components/native-select";
import { PremiumBadge } from "@/components/premium-badge";
import { ShareDialog } from "@/components/share-dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { saveCandidateProfile } from "@/lib/actions";
import { questionChecklist } from "@/lib/application-questions";
import {
  COMMON_QUESTIONS, MAX_ANSWERS, PROFILE_WORK_MODES, SEARCH_STATUSES, completeness, kitFacts, searchStatusLabel,
  type CandidateProfile, type ProfileAnswer,
} from "@/lib/candidate-profile";
import type { ProfileOverview } from "@/lib/profile";
import { cn } from "@/lib/utils";

type FieldErrors = Record<string, string[] | undefined>;

const STATUS_DOT: Record<string, string> = { active: "var(--signal)", open: "#FFB020", not_looking: "var(--muted-foreground)" };

const fmtDate = (iso: string | null, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }) =>
  iso ? new Date(iso + "T00:00:00Z").toLocaleDateString("en-IN", { ...opts, timeZone: "UTC" }) : null;

const yearsLabel = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)} yrs experience`;
const noticeLabel = (d: number) => (d === 0 ? "Immediate joiner" : `${d}-day notice`);

// Older browsers, plain-http LAN addresses and some in-app webviews refuse the
// Clipboard API; a selected off-screen textarea + execCommand still works there.
function legacyCopy(value: string) {
  const el = document.createElement("textarea");
  el.value = value;
  el.setAttribute("readonly", "");
  el.style.cssText = "position:fixed;top:-1000px;opacity:0";
  document.body.appendChild(el);
  el.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    el.remove();
  }
}

async function copy(value: string, label: string) {
  let ok = false;
  try {
    await navigator.clipboard.writeText(value);
    ok = true;
  } catch {
    ok = legacyCopy(value);
  }
  if (ok) toast.success(`${label} copied`);
  else toast.error("Couldn't copy here. Select the text instead.");
  return ok;
}

function CopyButton({ value, label, className }: { value: string; label: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      type="button" variant="ghost" size="icon" aria-label={`Copy ${label}`}
      className={cn("size-7 shrink-0 text-muted-foreground hover:text-foreground", className)}
      onClick={async () => {
        if (await copy(value, label)) {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        }
      }}
    >
      {done ? <Check className="size-3.5 text-emerald-400" /> : <Copy className="size-3.5" />}
    </Button>
  );
}

function Card({ title, action, description, children, className }: {
  title: string; action?: React.ReactNode; description?: string; children: React.ReactNode; className?: string;
}) {
  return (
    <section className={cn("surface rounded-xl border border-border p-5", className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-semibold">{title}</h2>
          {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
        </div>
        {action}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Empty({ children, onClick, cta }: { children: React.ReactNode; onClick: () => void; cta: string }) {
  return (
    <div className="rounded-lg border border-dashed border-border px-4 py-5 text-center">
      <p className="text-sm text-muted-foreground">{children}</p>
      <Button variant="link" size="sm" className="mt-1 h-auto p-0" onClick={onClick}>{cta}</Button>
    </div>
  );
}

export type ProfileSection = "overview" | "resumes" | "answers";
const SECTIONS: { key: ProfileSection; label: string; href: string }[] = [
  { key: "overview", label: "Overview", href: "/profile" },
  { key: "resumes", label: "Resumes", href: "/profile?tab=resumes" },
  { key: "answers", label: "Saved answers", href: "/profile?tab=answers" },
];

export function ProfileView({ overview, trackLabel, section: initialSection = "overview", resumes, resumeCount, badges }: {
  overview: ProfileOverview; trackLabel: string; section?: ProfileSection;
  /** The Resumes section (rendered by the page). */
  resumes: ReactNode; resumeCount: number;
  /** The Top badges strip, streamed in by the page (it shows a loader until the badges are ready). */
  badges: ReactNode;
}) {
  // All three sections are on the page already: switching tabs is instant, and the URL follows
  // (replaceState) so a section can still be linked to and survives a reload.
  const [section, setSection] = useState<ProfileSection>(initialSection);
  const { user, profile: p, stats, platforms } = overview;
  const [editing, setEditing] = useState(false);
  const [sharing, setSharing] = useState(false);
  const initials = user.name.split(" ").map((s) => s[0]).slice(0, 2).join("").toUpperCase();
  const headline = p.headline || [p.currentTitle, p.currentCompany].filter(Boolean).join(" at ");
  const done = completeness(p);
  const facts = kitFacts(p);
  const links: { label: string; href: string | null }[] = [
    { label: "LinkedIn", href: p.linkedinUrl },
    { label: "GitHub", href: p.githubUrl },
    { label: "Portfolio", href: p.portfolioUrl },
    { label: "Resume", href: p.resumeUrl },
  ];
  const meta: { icon: BrandIconName; text: string }[] = [
    ...(p.location ? [{ icon: "location" as const, text: p.location }] : []),
    ...(p.experienceYears !== null ? [{ icon: "stats" as const, text: yearsLabel(p.experienceYears) }] : []),
    ...(p.noticeDays !== null ? [{ icon: "hourglass" as const, text: noticeLabel(p.noticeDays) }] : []),
    { icon: "target", text: trackLabel },
  ];
  const tiles = [
    { label: "Applications", value: stats.applications, hint: stats.firstApplied ? `since ${fmtDate(stats.firstApplied)}` : "none yet" },
    { label: "Companies", value: stats.companies, hint: "applied to" },
    { label: "Response rate", value: `${stats.responseRate}%`, hint: `${stats.responded} heard back` },
    { label: "Interviews", value: stats.interviews, hint: "reached a round" },
    { label: "Offers", value: stats.offers, hint: stats.offers ? "congrats!" : "keep going" },
    { label: "Streak", value: `${stats.currentStreak}d`, hint: `best ${stats.longestStreak} days`, accent: true },
  ];
  const topPlatform = platforms[0]?.n ?? 0;

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <section className="surface relative overflow-hidden rounded-xl border border-border p-5 sm:p-6">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-24 opacity-60"
          style={{ background: "radial-gradient(60% 100% at 0% 0%, color-mix(in oklab, var(--signal) 14%, transparent), transparent)" }}
        />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-start">
          <Avatar className="size-16 ring-1 ring-border sm:size-20">
            {user.avatarUrl && <AvatarImage src={user.avatarUrl} alt="" />}
            <AvatarFallback className="bg-primary/15 text-lg text-primary">{initials}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">{user.name}</h1>
              {user.plan === "premium" && <PremiumBadge />}
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-0.5 text-xs">
                <span className="size-1.5 rounded-full" style={{ background: STATUS_DOT[p.searchStatus] }} />
                {searchStatusLabel(p.searchStatus)}
              </span>
            </div>
            <p className={cn("mt-1 text-sm", headline ? "text-foreground/85" : "text-muted-foreground")}>
              {headline || "Add a headline so recruiters see what you do at a glance."}
            </p>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
              {meta.map((m) => (
                <span key={m.text} className="inline-flex items-center gap-1.5">
                  <BrandIcon name={m.icon} className="size-3.5" dot={false} />{m.text}
                </span>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {links.filter((l) => l.href).map((l) => (
                <Button key={l.label} asChild variant="outline" size="sm" className="h-7 gap-1.5 text-xs">
                  <a href={l.href!} target="_blank" rel="noopener noreferrer">{l.label}<ExternalLink className="size-3" /></a>
                </Button>
              ))}
              {!links.some((l) => l.href) && (
                <span className="text-xs text-muted-foreground">No links yet: add LinkedIn, GitHub, a portfolio or your resume.</span>
              )}
            </div>
          </div>
          <div className="flex gap-2 self-start">
            <Button onClick={() => setSharing(true)}><Share2 /> Share my journey</Button>
            <Button variant="outline" onClick={() => setEditing(true)}><Pencil /> Edit profile</Button>
          </div>
        </div>
        {done.percent < 100 && (
          <div className="relative mt-5 flex flex-col gap-2 border-t border-border pt-4 sm:flex-row sm:items-center sm:gap-4">
            <Progress value={done.percent} className="h-1.5 sm:max-w-xs" />
            <p className="text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{done.percent}% complete</span>
              {done.next && <> · Next: <button className="text-primary hover:underline" onClick={() => setEditing(true)}>{done.next.toLowerCase()}</button></>}
            </p>
          </div>
        )}
      </section>

      <nav aria-label="Profile sections" role="tablist" className="flex gap-1 overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_var(--border)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {SECTIONS.map((t) => {
          const count = t.key === "resumes" ? resumeCount : t.key === "answers" ? p.answers.length : null;
          return (
            <a
              key={t.key}
              href={t.href}
              role="tab"
              aria-selected={section === t.key}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; // let "open in new tab" work
                e.preventDefault();
                setSection(t.key);
                window.history.replaceState(window.history.state, "", t.href);
              }}
              className={cn(
                "flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium transition-colors",
                section === t.key ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {t.label}
              {count !== null && <span className="rounded-full bg-accent px-1.5 text-[11px] tabular-nums text-muted-foreground">{count}</span>}
            </a>
          );
        })}
      </nav>

      <div role="tabpanel" hidden={section !== "resumes"}>{resumes}</div>
      <div role="tabpanel" hidden={section !== "answers"}><AnswersSection profile={p} /></div>

      <div role="tabpanel" hidden={section !== "overview"} className="space-y-4">
      {badges}

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6 [&>*]:min-w-0">
        {tiles.map((t) => (
          <div key={t.label} className="surface rounded-xl border border-border p-4">
            <p className="text-xs font-medium text-muted-foreground">{t.label}</p>
            <p className={cn("mt-1.5 text-2xl font-semibold tracking-tight tabular-nums", t.accent && "text-[#FFB020]")}>{t.value}</p>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">{t.hint}</p>
          </div>
        ))}
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px] [&>*]:min-w-0">
        <div className="space-y-4">
          <Card title="About">
            {p.about ? (
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/85">{p.about}</p>
            ) : (
              <Empty onClick={() => setEditing(true)} cta="Write a summary">
                A few lines on what you build and what you want next. Reuse it as your &ldquo;Tell us about yourself&rdquo;.
              </Empty>
            )}
          </Card>

          <Card
            title="Skills"
            action={p.skills.length > 0 && <CopyButton value={p.skills.join(", ")} label="Skills" />}
          >
            {p.skills.length ? (
              <div className="flex flex-wrap gap-1.5">
                {p.skills.map((s) => (
                  <span key={s} className="rounded-md border border-border bg-accent/40 px-2 py-1 text-xs">{s}</span>
                ))}
              </div>
            ) : (
              <Empty onClick={() => setEditing(true)} cta="Add skills">List the skills you want to be hired for.</Empty>
            )}
          </Card>

        </div>

        <div className="space-y-4">
          <Card
            title="Application kit"
            description="What application forms ask for, one tap to copy."
            action={facts.length > 0 && (
              <Button
                variant="ghost" size="sm" className="h-7 text-xs"
                onClick={() => copy(facts.map((f) => `${f.label}: ${f.value}`).join("\n"), "Application kit")}
              >
                <Copy className="size-3.5" /> Copy all
              </Button>
            )}
          >
            {facts.length ? (
              <dl className="divide-y divide-border">
                {facts.map((f) => (
                  <div key={f.key} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1">
                      <dt className="text-[11px] text-muted-foreground">{f.label}</dt>
                      <dd className="truncate text-sm" title={f.value}>{f.value}</dd>
                    </div>
                    <CopyButton value={f.value} label={f.label} />
                  </div>
                ))}
              </dl>
            ) : (
              <Empty onClick={() => setEditing(true)} cta="Fill in your details">
                Add your experience, CTC, notice period and links once.
              </Empty>
            )}
          </Card>

          <Card title="Looking for">
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-[11px] text-muted-foreground">Work mode</dt>
                <dd className="mt-1 flex flex-wrap gap-1.5">
                  {p.workModes.length
                    ? p.workModes.map((m) => <span key={m} className="rounded-md border border-border px-2 py-0.5 text-xs">{m}</span>)
                    : <span className="text-muted-foreground">Any</span>}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-muted-foreground">Preferred locations</dt>
                <dd className="mt-1">{p.preferredLocations.join(", ") || <span className="text-muted-foreground">Anywhere</span>}</dd>
              </div>
              {p.expectedCtcLpa !== null && (
                <div>
                  <dt className="text-[11px] text-muted-foreground">Expected CTC</dt>
                  <dd className="mt-1">{p.expectedCtcLpa} LPA</dd>
                </div>
              )}
            </dl>
          </Card>

          {platforms.length > 0 && (
            <Card title="Where you apply">
              <ul className="space-y-2.5">
                {platforms.map((pl) => (
                  <li key={pl.name} className="text-sm">
                    <div className="flex justify-between gap-2">
                      <span className="truncate">{pl.name}</span>
                      <span className="tabular-nums text-muted-foreground">{pl.n}</span>
                    </div>
                    <div className="mt-1 h-1 rounded-full bg-accent">
                      <div className="h-1 rounded-full bg-primary" style={{ width: `${Math.max(4, (pl.n / topPlatform) * 100)}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <p className="px-1 text-xs text-muted-foreground">
            Only you can see this page. Member since {fmtDate(user.memberSince, { month: "long", year: "numeric" })}
            {overview.updatedAt && <> · updated {fmtDate(overview.updatedAt)}</>}.
          </p>
        </div>
      </div>
      </div>

      <ShareDialog open={sharing} onOpenChange={setSharing} />
      <EditProfileDialog open={editing} onOpenChange={setEditing} name={user.name} profile={p} />
    </div>
  );
}

// ---------------------------------------------------------------- saved answers

/** The standard application questions, then the student's own saved answers, sharing one copy of the profile. */
function AnswersSection({ profile }: { profile: CandidateProfile }) {
  const [p, setP] = useState(profile);
  // A server refresh brings a new profile: take it (React's "adjust state when a prop changes").
  const [seen, setSeen] = useState(profile);
  if (seen !== profile) {
    setSeen(profile);
    setP(profile);
  }
  const used = questionChecklist(p).usedAnswers;
  return (
    <div className="space-y-4">
      <ApplicationQuestionsCard profile={p} onSaved={(patch) => setP((prev) => ({ ...prev, ...patch }) as CandidateProfile)} />
      <AnswersCard answers={p.answers} hidden={used} onChange={(answers) => setP((prev) => ({ ...prev, answers }))} />
    </div>
  );
}

function AnswersCard({ answers, hidden, onChange }: {
  answers: ProfileAnswer[];
  /** Answers shown in Application questions instead (indexes into answers). */
  hidden: Set<number>;
  onChange: (answers: ProfileAnswer[]) => void;
}) {
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [draft, setDraft] = useState<ProfileAnswer>({ q: "", a: "" });
  const [pending, start] = useTransition();
  // Starters the Application questions list doesn't already cover (notice, CTC, experience, relocation, why change).
  const unused = COMMON_QUESTIONS.filter((q) =>
    !/notice|ctc|experience|relocat|looking for a change/i.test(q) && !answers.some((a) => a.q.toLowerCase() === q.toLowerCase()));

  const persist = (next: ProfileAnswer[], message: string) =>
    start(async () => {
      const r = await saveCandidateProfile({ answers: next });
      if (r.ok) {
        onChange(next);
        setEditing(null);
        toast.success(message);
      } else toast.error(r.fieldErrors?.answers?.[0] ?? r.error);
    });

  const open = (i: number | "new", value: ProfileAnswer = { q: "", a: "" }) => {
    setDraft(value);
    setEditing(i);
  };

  const form = (
    <form
      className="space-y-2 rounded-lg border border-border bg-accent/20 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        const item: ProfileAnswer = { ...(draft.key ? { key: draft.key } : {}), q: draft.q.trim(), a: draft.a.trim() };
        if (!item.q) return toast.error("Add the question.");
        const next = editing === "new" ? [...answers, item] : answers.map((x, i) => (i === editing ? item : x));
        persist(next, editing === "new" ? "Answer saved" : "Answer updated");
      }}
    >
      <Input
        value={draft.q} onChange={(e) => setDraft({ ...draft, q: e.target.value })}
        placeholder="Question, e.g. Why are you looking for a change?" maxLength={300} autoFocus={!draft.q}
      />
      <Textarea
        value={draft.a} onChange={(e) => setDraft({ ...draft, a: e.target.value })}
        placeholder="Your answer" rows={4} maxLength={2000} autoFocus={Boolean(draft.q)}
      />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(null)}>Cancel</Button>
        <Button type="submit" size="sm" disabled={pending}>{pending && <Loader2 className="animate-spin" />}Save</Button>
      </div>
    </form>
  );

  return (
    <Card
      title="Your own answers"
      description="Anything else you keep retyping (why this company, a project you're proud of), ready to copy into any application."
      action={editing === null && answers.length < MAX_ANSWERS && (
        <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => open("new")}><Plus className="size-3.5" /> Add</Button>
      )}
    >
      <div className="space-y-3">
        {answers.some((_, i) => !hidden.has(i)) && (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {answers.map((a, i) =>
              hidden.has(i) ? null : editing === i ? (
                <li key={i} className="p-2">{form}</li>
              ) : (
                <li key={i} className="group flex gap-3 px-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{a.q}</p>
                    <p className={cn("mt-1 line-clamp-4 whitespace-pre-wrap text-sm", a.a ? "text-foreground/80" : "italic text-muted-foreground")}>
                      {a.a || "No answer yet"}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-start gap-0.5">
                    {a.a && <CopyButton value={a.a} label="Answer" />}
                    <Button variant="ghost" size="icon" className="size-7 text-muted-foreground" aria-label={`Edit "${a.q}"`} onClick={() => open(i, a)}>
                      <Pencil className="size-3.5" />
                    </Button>
                    <Button
                      variant="ghost" size="icon" className="size-7 text-muted-foreground hover:text-rose-400" aria-label={`Delete "${a.q}"`}
                      disabled={pending} onClick={() => persist(answers.filter((_, j) => j !== i), "Answer deleted")}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </li>
              ),
            )}
          </ul>
        )}
        {editing === "new" && form}
        {editing === null && unused.length > 0 && (
          <div>
            <p className="mb-2 text-[11px] text-muted-foreground">{answers.length ? "Add another:" : "Start with one forms often ask:"}</p>
            <div className="flex flex-wrap gap-1.5">
              {unused.slice(0, 6).map((q) => (
                <button
                  key={q} type="button" onClick={() => open("new", { q, a: "" })}
                  className="rounded-full border border-dashed border-border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
                >
                  + {q}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- edit dialog

function Field({ label, name, errors, hint, children, className }: {
  label: string; name: string; errors: FieldErrors; hint?: string; children: React.ReactNode; className?: string;
}) {
  const err = errors[name]?.[0];
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={name} className="text-xs text-muted-foreground">{label}</Label>
      {children}
      {err ? <p className="text-[11px] text-rose-400">{err}</p> : hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

function EditProfileDialog({ open, onOpenChange, name, profile: p }: {
  open: boolean; onOpenChange: (v: boolean) => void; name: string; profile: CandidateProfile;
}) {
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<FieldErrors>({});
  const [modes, setModes] = useState<Set<string>>(new Set(p.workModes));
  const num = (v: number | null) => (v === null ? "" : String(v));

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (v) { setErrors({}); setModes(new Set(p.workModes)); }
        onOpenChange(v);
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Edit profile</DialogTitle>
          <DialogDescription>Only you can see this. Fill in what forms keep asking, then copy it from your profile.</DialogDescription>
        </DialogHeader>
        <form
          id="profile-form"
          className="space-y-6"
          // onSubmit, not action: a form action resets the fields afterwards, which would
          // wipe what the student typed whenever a field needs fixing.
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            const get = (k: string) => String(fd.get(k) ?? "");
            const input = {
              name: get("name"), headline: get("headline"), currentTitle: get("currentTitle"), currentCompany: get("currentCompany"),
              experienceYears: get("experienceYears"), currentCtcLpa: get("currentCtcLpa"), expectedCtcLpa: get("expectedCtcLpa"),
              noticeDays: get("noticeDays"), location: get("location"), preferredLocations: get("preferredLocations"),
              workModes: PROFILE_WORK_MODES.filter((m) => modes.has(m)), searchStatus: get("searchStatus"), skills: get("skills"),
              about: get("about"), linkedinUrl: get("linkedinUrl"), githubUrl: get("githubUrl"), portfolioUrl: get("portfolioUrl"),
              resumeUrl: get("resumeUrl"),
            };
            start(async () => {
              const r = await saveCandidateProfile(input);
              if (r.ok) {
                toast.success("Profile saved");
                onOpenChange(false);
              } else {
                setErrors(r.fieldErrors ?? {});
                toast.error(r.error);
              }
            });
          }}
        >
          <fieldset className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" name="name" errors={errors}><Input id="name" name="name" defaultValue={name} required maxLength={100} /></Field>
            <Field label="Job search" name="searchStatus" errors={errors}>
              <NativeSelect id="searchStatus" name="searchStatus" defaultValue={p.searchStatus}>
                {SEARCH_STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
              </NativeSelect>
            </Field>
            <Field label="Headline" name="headline" errors={errors} className="sm:col-span-2" hint="e.g. Senior Full-Stack Engineer · React, Node.js, AWS">
              <Input id="headline" name="headline" defaultValue={p.headline ?? ""} maxLength={160} />
            </Field>
            <Field label="Current title" name="currentTitle" errors={errors}>
              <Input id="currentTitle" name="currentTitle" defaultValue={p.currentTitle ?? ""} maxLength={120} />
            </Field>
            <Field label="Current company" name="currentCompany" errors={errors}>
              <Input id="currentCompany" name="currentCompany" defaultValue={p.currentCompany ?? ""} maxLength={120} />
            </Field>
          </fieldset>

          <fieldset className="grid gap-4 sm:grid-cols-4">
            <Field label="Experience (years)" name="experienceYears" errors={errors}>
              <Input id="experienceYears" name="experienceYears" type="number" min={0} max={60} step={0.5} defaultValue={num(p.experienceYears)} />
            </Field>
            <Field label="Current CTC (LPA)" name="currentCtcLpa" errors={errors}>
              <Input id="currentCtcLpa" name="currentCtcLpa" type="number" min={0} max={1000} step={0.1} defaultValue={num(p.currentCtcLpa)} />
            </Field>
            <Field label="Expected CTC (LPA)" name="expectedCtcLpa" errors={errors}>
              <Input id="expectedCtcLpa" name="expectedCtcLpa" type="number" min={0} max={1000} step={0.1} defaultValue={num(p.expectedCtcLpa)} />
            </Field>
            <Field label="Notice (days)" name="noticeDays" errors={errors} hint="0 = immediate">
              <Input id="noticeDays" name="noticeDays" type="number" min={0} max={365} step={1} defaultValue={num(p.noticeDays)} />
            </Field>
          </fieldset>

          <fieldset className="grid gap-4 sm:grid-cols-2">
            <Field label="Current location" name="location" errors={errors}>
              <Input id="location" name="location" defaultValue={p.location ?? ""} maxLength={120} />
            </Field>
            <Field label="Preferred locations" name="preferredLocations" errors={errors} hint="Separate with commas">
              <Input id="preferredLocations" name="preferredLocations" defaultValue={p.preferredLocations.join(", ")} />
            </Field>
            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-xs text-muted-foreground">Work mode</Label>
              <div className="flex flex-wrap gap-2">
                {PROFILE_WORK_MODES.map((m) => (
                  <label key={m} className="flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-1.5 text-sm hover:bg-accent/40">
                    <Checkbox
                      checked={modes.has(m)}
                      onCheckedChange={(v) => {
                        const next = new Set(modes);
                        if (v) next.add(m); else next.delete(m);
                        setModes(next);
                      }}
                    />
                    {m}
                  </label>
                ))}
              </div>
            </div>
            <Field label="Skills" name="skills" errors={errors} className="sm:col-span-2" hint="Separate with commas, most important first">
              <Textarea id="skills" name="skills" rows={2} defaultValue={p.skills.join(", ")} />
            </Field>
            <Field label="About" name="about" errors={errors} className="sm:col-span-2">
              <Textarea id="about" name="about" rows={4} maxLength={3000} defaultValue={p.about ?? ""} />
            </Field>
          </fieldset>

          <fieldset className="grid gap-4 sm:grid-cols-2">
            <Field label="LinkedIn" name="linkedinUrl" errors={errors}>
              <Input id="linkedinUrl" name="linkedinUrl" inputMode="url" placeholder="linkedin.com/in/you" defaultValue={p.linkedinUrl ?? ""} />
            </Field>
            <Field label="GitHub" name="githubUrl" errors={errors}>
              <Input id="githubUrl" name="githubUrl" inputMode="url" placeholder="github.com/you" defaultValue={p.githubUrl ?? ""} />
            </Field>
            <Field label="Portfolio" name="portfolioUrl" errors={errors}>
              <Input id="portfolioUrl" name="portfolioUrl" inputMode="url" defaultValue={p.portfolioUrl ?? ""} />
            </Field>
            <Field label="Resume link" name="resumeUrl" errors={errors} hint="A shareable Drive / Dropbox link">
              <Input id="resumeUrl" name="resumeUrl" inputMode="url" defaultValue={p.resumeUrl ?? ""} />
            </Field>
          </fieldset>
        </form>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" form="profile-form" disabled={pending}>{pending && <Loader2 className="animate-spin" />}Save profile</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
