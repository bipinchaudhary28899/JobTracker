"use client";

import { createContext, useContext, useEffect, useState, useTransition } from "react";
import { ChevronDown, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/native-select";
import { Textarea } from "@/components/ui/textarea";
import { logActivity, saveApplication } from "@/lib/actions";
import {
  ACTIVITY_TYPES, EMPLOYMENT_TYPES, JOB_LEVELS, STATUSES, WORK_MODES,
} from "@/lib/constants";
import { getTrack } from "@/lib/tracks";
import { cn } from "@/lib/utils";
import type { Application } from "@/db/schema";
import type { GroupOption } from "@/lib/experiments-server";
import { NETWORK_ERROR, safe } from "@/lib/safe-call";

type Options = { portals: { id: string; name: string }[]; resumes: { id: string; name: string }[]; groups: GroupOption[] };
/** The experiment group comes with the list, not from the applications table. */
type Editable = Application & { experimentGroupId?: string | null };
type Ctx = {
  openApplication: (app?: Editable) => void;
  openActivity: (preset?: { type?: string; portalId?: string; day?: string }) => void;
  options: Options;
  today: string;
  track: ReturnType<typeof getTrack>;
};

const QuickActionsContext = createContext<Ctx | null>(null);
export const useQuickActions = () => {
  const ctx = useContext(QuickActionsContext);
  if (!ctx) throw new Error("useQuickActions outside provider");
  return ctx;
};

export function QuickActionsProvider({ options, today, track: trackKey, children }: {
  options: Options; today: string; track: string; children: React.ReactNode;
}) {
  const track = getTrack(trackKey);
  const [app, setApp] = useState<{ open: boolean; data?: Editable; key: number }>({ open: false, key: 0 });
  const [act, setAct] = useState<{ open: boolean; preset?: { type?: string; portalId?: string; day?: string }; key: number }>({ open: false, key: 0 });
  return (
    <QuickActionsContext.Provider
      value={{
        options,
        today,
        track,
        openApplication: (data) => setApp((s) => ({ open: true, data, key: s.key + 1 })),
        openActivity: (preset) => setAct((s) => ({ open: true, preset, key: s.key + 1 })),
      }}
    >
      {children}
      <ApplicationDialog
        key={`a${app.key}`}
        open={app.open}
        onOpenChange={(open) => setApp((s) => ({ ...s, open }))}
        initial={app.data}
        options={options}
        today={today}
        track={track}
      />
      <ActivityDialog
        key={`b${act.key}`}
        open={act.open}
        onOpenChange={(open) => setAct((s) => ({ ...s, open }))}
        preset={act.preset}
        options={options}
        today={today}
        track={track}
      />
    </QuickActionsContext.Provider>
  );
}

function Field({ label, name, error, className, children }: {
  label: string; name: string; error?: string[]; className?: string; children: React.ReactNode;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={name} className="text-xs text-muted-foreground">{label}</Label>
      {children}
      {error?.[0] && <p className="text-xs text-destructive">{error[0]}</p>}
    </div>
  );
}

/** Which experiment group an application is in. Hidden until an experiment is running. */
function GroupField({ groups, current }: { groups: GroupOption[]; current: string }) {
  const open = groups.filter((g) => g.running || g.id === current);
  if (!open.length) return null;
  const experiments = [...new Set(open.map((g) => g.experiment))];
  return (
    <Field label="Experiment group" name="experimentGroupId">
      <NativeSelect id="experimentGroupId" name="experimentGroupId" defaultValue={current}>
        <option value="">Not in an experiment</option>
        {experiments.map((x) => (
          <optgroup key={x} label={x}>
            {open.filter((g) => g.experiment === x).map((g) => <option key={g.id} value={g.id}>{g.label} ({g.assigned} so far)</option>)}
          </optgroup>
        ))}
      </NativeSelect>
    </Field>
  );
}

/** Submits without React's automatic form reset, so a failed save keeps what was typed. */
const keepTyped = (submit: (fd: FormData) => void) => (e: React.FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  submit(new FormData(e.currentTarget));
};

/** True once `pending` has lasted 5 seconds. */
function useSlow(pending: boolean) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!pending) return;
    const t = setTimeout(() => setSlow(true), 5000);
    return () => {
      clearTimeout(t);
      setSlow(false);
    };
  }, [pending]);
  return slow;
}

function ApplicationDialog({ open, onOpenChange, initial, options, today, track }: {
  open: boolean; onOpenChange: (o: boolean) => void; initial?: Editable; options: Options; today: string;
  track: ReturnType<typeof getTrack>;
}) {
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [more, setMore] = useState(Boolean(initial));
  const [tech, setTech] = useState<string[]>(initial?.techStack ?? []);
  const [techDraft, setTechDraft] = useState("");
  // One id per opened Add form, so trying again after a dropped connection can't add it twice.
  const [newId] = useState(() => crypto.randomUUID());
  const slow = useSlow(pending);
  const v = (k: keyof Application) => (initial?.[k] ?? "") as string;

  function submit(fd: FormData) {
    fd.set("techStack", tech.join(","));
    if (!initial) fd.set("newId", newId);
    start(async () => {
      const res = await safe(saveApplication(initial?.id ?? null, fd));
      if (res.ok) {
        toast.success(initial ? "Application updated" : "Application added", {
          description: initial ? undefined : "Your heatmap and stats are updated.",
        });
        onOpenChange(false);
      } else {
        setErrors(res.fieldErrors ?? {});
        if (res.fieldErrors && Object.keys(res.fieldErrors).some((k) => !["company", "title", "status", "dateApplied"].includes(k))) setMore(true);
        if (res.error === NETWORK_ERROR)
          toast.error("The connection dropped before the server replied.", {
            description: `It may already be saved. Press ${initial ? "Save changes" : "Add application"} again; it won't be added twice.`,
          });
        else toast.error(res.error);
      }
    });
  }

  const addTech = (t: string) => {
    const x = t.trim().replace(/,$/, "");
    if (x && !tech.includes(x)) setTech([...tech, x]);
    setTechDraft("");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{initial ? "Edit application" : "Add application"}</DialogTitle>
          <DialogDescription>
            {initial ? `${initial.company} · ${initial.title}` : "Company and title are all you need. Everything else is optional."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={keepTyped(submit)} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Company *" name="company" error={errors.company}>
              <Input id="company" name="company" defaultValue={v("company")} placeholder="e.g. Acme Corp" autoFocus required />
            </Field>
            <Field label="Job title *" name="title" error={errors.title}>
              <Input id="title" name="title" defaultValue={v("title")} placeholder={`e.g. ${track.roles[1] ?? track.roles[0]}`} list="role-titles" required />
              <datalist id="role-titles">{track.roles.map((r) => <option key={r} value={r} />)}</datalist>
            </Field>
            <Field label="Status" name="status">
              <NativeSelect id="status" name="status" defaultValue={v("status") || "applied"}>
                {STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
              </NativeSelect>
            </Field>
            <Field label="Date applied" name="dateApplied" error={errors.dateApplied}>
              <Input id="dateApplied" name="dateApplied" type="date" max={today} defaultValue={v("dateApplied") || today} />
            </Field>
            <Field label="Source / platform" name="portalId">
              <NativeSelect id="portalId" name="portalId" defaultValue={v("portalId")}>
                <option value="">—</option>
                {options.portals.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </NativeSelect>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Location" name="location">
                <Input id="location" name="location" defaultValue={v("location")} placeholder="Bengaluru" />
              </Field>
              <Field label="Work mode" name="workMode">
                <NativeSelect id="workMode" name="workMode" defaultValue={v("workMode")}>
                  <option value="">—</option>
                  {WORK_MODES.map((m) => <option key={m}>{m}</option>)}
                </NativeSelect>
              </Field>
            </div>
          </div>

          <GroupField groups={options.groups} current={initial?.experimentGroupId ?? ""} />

          <button
            type="button"
            onClick={() => setMore(!more)}
            className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <ChevronDown className={cn("size-4 transition-transform", more && "rotate-180")} />
            {more ? "Hide details" : "More details (role, salary, skills, recruiter, follow-up)"}
          </button>

          <div className={cn("grid gap-3 sm:grid-cols-2", !more && "hidden")}>
            <Field label="Role category" name="roleCategory">
              <NativeSelect id="roleCategory" name="roleCategory" defaultValue={v("roleCategory")}>
                <option value="">—</option>
                {[...track.roles, ...(v("roleCategory") && !track.roles.includes(v("roleCategory")) ? [v("roleCategory")] : [])].map((r) => <option key={r}>{r}</option>)}
              </NativeSelect>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Level" name="jobLevel">
                <NativeSelect id="jobLevel" name="jobLevel" defaultValue={v("jobLevel")}>
                  <option value="">—</option>
                  {JOB_LEVELS.map((l) => <option key={l}>{l}</option>)}
                </NativeSelect>
              </Field>
              <Field label="Type" name="employmentType">
                <NativeSelect id="employmentType" name="employmentType" defaultValue={v("employmentType") || "Full-time"}>
                  {EMPLOYMENT_TYPES.map((l) => <option key={l}>{l}</option>)}
                </NativeSelect>
              </Field>
            </div>
            <Field label="Job URL" name="jobUrl" error={errors.jobUrl}>
              <Input id="jobUrl" name="jobUrl" type="url" defaultValue={v("jobUrl")} placeholder="https://" />
            </Field>
            <Field label="Company website" name="companyWebsite" error={errors.companyWebsite}>
              <Input id="companyWebsite" name="companyWebsite" type="url" defaultValue={v("companyWebsite")} placeholder="https://" />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Salary min (LPA)" name="salaryMinLpa" error={errors.salaryMinLpa}>
                <Input id="salaryMinLpa" name="salaryMinLpa" type="number" step="0.5" min="0" defaultValue={v("salaryMinLpa")} />
              </Field>
              <Field label="Salary max (LPA)" name="salaryMaxLpa" error={errors.salaryMaxLpa}>
                <Input id="salaryMaxLpa" name="salaryMaxLpa" type="number" step="0.5" min="0" defaultValue={v("salaryMaxLpa")} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Experience min (yrs)" name="experienceMin">
                <Input id="experienceMin" name="experienceMin" type="number" step="0.5" min="0" defaultValue={v("experienceMin")} />
              </Field>
              <Field label="Experience max (yrs)" name="experienceMax">
                <Input id="experienceMax" name="experienceMax" type="number" step="0.5" min="0" defaultValue={v("experienceMax")} />
              </Field>
            </div>
            <Field label={track.skillLabel} name="techDraft" className="sm:col-span-2">
              <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-input bg-transparent px-2 py-1.5 focus-within:ring-2 focus-within:ring-ring/50">
                {tech.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTech(tech.filter((x) => x !== t))}
                    className="rounded bg-secondary px-1.5 py-0.5 text-xs hover:bg-destructive/20"
                    title="Remove"
                  >
                    {t} ×
                  </button>
                ))}
                <input
                  id="techDraft"
                  value={techDraft}
                  list="tech-suggestions"
                  onChange={(e) => (e.target.value.endsWith(",") ? addTech(e.target.value) : setTechDraft(e.target.value))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") { e.preventDefault(); addTech(techDraft); }
                    if (e.key === "Backspace" && !techDraft) setTech(tech.slice(0, -1));
                  }}
                  onBlur={() => techDraft && addTech(techDraft)}
                  placeholder={tech.length ? "" : `${track.skills.slice(0, 3).join(", ")}…`}
                  className="min-w-28 flex-1 bg-transparent text-sm outline-none"
                />
                <datalist id="tech-suggestions">{track.skills.map((t) => <option key={t} value={t} />)}</datalist>
              </div>
            </Field>
            <Field label="Resume version" name="resumeVersionId">
              <NativeSelect id="resumeVersionId" name="resumeVersionId" defaultValue={v("resumeVersionId")}>
                <option value="">—</option>
                {options.resumes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </NativeSelect>
            </Field>
            <Field label="Next follow-up" name="nextFollowUp">
              <Input id="nextFollowUp" name="nextFollowUp" type="date" defaultValue={v("nextFollowUp")} />
            </Field>
            <Field label="Recruiter name" name="recruiterName">
              <Input id="recruiterName" name="recruiterName" defaultValue={v("recruiterName")} />
            </Field>
            <Field label="Recruiter email" name="recruiterEmail" error={errors.recruiterEmail}>
              <Input id="recruiterEmail" name="recruiterEmail" type="email" defaultValue={v("recruiterEmail")} />
            </Field>
            <Field label="Recruiter LinkedIn" name="recruiterLinkedin" error={errors.recruiterLinkedin} className="sm:col-span-2">
              <Input id="recruiterLinkedin" name="recruiterLinkedin" type="url" defaultValue={v("recruiterLinkedin")} placeholder="https://www.linkedin.com/in/…" />
            </Field>
            <Field label="Notes" name="notes" className="sm:col-span-2">
              <Textarea id="notes" name="notes" rows={2} defaultValue={v("notes")} />
            </Field>
            <Field label="Job description" name="description" className="sm:col-span-2">
              <Textarea id="description" name="description" rows={3} defaultValue={v("description")} placeholder="Paste the key requirements" />
            </Field>
          </div>

          {slow && (
            <p role="status" className="text-xs text-muted-foreground">
              Still saving. Your connection looks slow, so keep this open; it closes by itself once saved.
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />}
              {initial ? "Save changes" : "Add application"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const QTY_TYPES = new Set(["applied", "saved_job", "searched_jobs"]);
const PORTAL_TYPES = new Set(["explored_portal", "searched_jobs", "applied", "saved_job"]);
const PLACEHOLDERS: Record<string, string> = {
  explored_portal: "Explored LinkedIn for new openings",
  searched_jobs: "Found relevant openings on Naukri",
  saved_job: "Saved openings to apply this weekend",
  applied: "Applied to companies via referrals",
  followed_up: "Followed up with the recruiter",
  recruiter_outreach: "Messaged 3 people for referrals",
  assessment: "Completed the online assessment",
  interview: "Second-round interview",
  interview_prep: "Practised for interviews",
  resume_update: "Tailored my resume for this role",
  profile_update: "Refreshed LinkedIn headline and skills",
};

function ActivityDialog({ open, onOpenChange, preset, options, today, track }: {
  open: boolean; onOpenChange: (o: boolean) => void; preset?: { type?: string; portalId?: string; day?: string };
  options: Options; today: string; track: ReturnType<typeof getTrack>;
}) {
  const [pending, start] = useTransition();
  const [type, setType] = useState(preset?.type ?? "explored_portal");
  const [error, setError] = useState<string | null>(null);

  function submit(fd: FormData) {
    fd.set("type", type);
    start(async () => {
      const res = await safe(logActivity(fd));
      if (res.ok) {
        toast.success("Activity logged", { description: "Counted toward today's square." });
        onOpenChange(false);
      } else {
        setError(res.fieldErrors?.title?.[0] ?? res.error);
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Log activity</DialogTitle>
          <DialogDescription>Meaningful job-search work counts toward your streak.</DialogDescription>
        </DialogHeader>
        <form onSubmit={keepTyped(submit)} className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {ACTIVITY_TYPES.map((a) => (
              <button
                key={a.key}
                type="button"
                onClick={() => setType(a.key)}
                className={cn(
                  "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors",
                  type === a.key ? "border-transparent bg-foreground text-background" : "border-border text-muted-foreground hover:text-foreground",
                )}
              >
                <span className="size-1.5 rounded-full" style={{ background: a.color }} />
                {a.short}
              </button>
            ))}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="title" className="text-xs text-muted-foreground">What did you do?</Label>
            <Input id="title" name="title" placeholder={type === "interview_prep" ? track.prepPlaceholder : PLACEHOLDERS[type]} required autoFocus />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="day" className="text-xs text-muted-foreground">Date</Label>
              <Input id="day" name="day" type="date" max={today} defaultValue={preset?.day ?? today} />
            </div>
            {QTY_TYPES.has(type) && (
              <div className="space-y-1.5">
                <Label htmlFor="quantity" className="text-xs text-muted-foreground">
                  {type === "searched_jobs" ? "Jobs found" : "How many"}
                </Label>
                <Input id="quantity" name="quantity" type="number" min={1} max={500} defaultValue={1} />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="durationMinutes" className="text-xs text-muted-foreground">Minutes</Label>
              <Input id="durationMinutes" name="durationMinutes" type="number" min={1} max={1440} placeholder="30" />
            </div>
          </div>
          {PORTAL_TYPES.has(type) && (
            <div className="space-y-1.5">
              <Label htmlFor="portalId" className="text-xs text-muted-foreground">Portal (optional)</Label>
              <NativeSelect id="portalId" name="portalId" defaultValue={preset?.portalId ?? ""}>
                <option value="">—</option>
                {options.portals.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </NativeSelect>
            </div>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={pending}>{pending && <Loader2 className="animate-spin" />}Log activity</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
