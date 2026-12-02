"use client";

import { useState, useTransition } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/native-select";
import { addResumeVersion, addTrackPortals, deleteResumeVersion, saveSettings } from "@/lib/actions";
import { TRACKS } from "@/lib/tracks";
import { ACTIVITY_TYPES } from "@/lib/constants";
import { safe } from "@/lib/safe-call";

type Profile = {
  name: string; email: string; timezone: string; weeklyActivityGoal: number; monthlyActivityGoal: number;
  weeklyApplicationGoal: number; weeklyPortalGoal: number; weeklyRecruiterGoal: number;
  weeklyAssessmentGoal: number; weeklyPrepGoal: number; counted: string[]; track: string;
};

export function SettingsForm({ profile, resumes, children }: {
  profile: Profile; resumes: { id: string; name: string; focus: string | null }[]; children?: React.ReactNode;
}) {
  const [pending, start] = useTransition();
  const [counted, setCounted] = useState(new Set(profile.counted));
  const zones = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [profile.timezone];

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">Goals, streak rules, reminders, resume versions and your data. Only you can see these.</p>
      </div>

      <form
        action={(fd) => {
          for (const c of counted) fd.append("counted", c);
          start(async () => {
            const r = await safe(saveSettings(fd));
            if (r.ok) toast.success("Settings saved");
            else toast.error(r.error);
          });
        }}
        className="space-y-8"
      >
        <Section title="Profile">
          <div className="grid gap-4 sm:grid-cols-2">
            <Row label="Name"><Input name="name" defaultValue={profile.name} required /></Row>
            <Row label="Email"><Input value={profile.email} disabled /></Row>
            <Row label="Career track" hint="Drives suggested roles, skills, interview rounds and portals.">
              <NativeSelect name="track" defaultValue={profile.track}>
                {TRACKS.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
              </NativeSelect>
              <button
                type="button"
                className="text-xs text-primary hover:underline"
                onClick={() => start(async () => {
                  const r = await safe(addTrackPortals());
                  if (r.ok) toast.success("Suggested portals added", { description: "Save first if you just changed your track." });
                  else toast.error(r.error);
                })}
              >
                Add suggested portals for my track
              </button>
            </Row>
            <Row label="Time zone" hint="Decides which day an activity counts toward.">
              <Input name="timezone" defaultValue={profile.timezone} list="tz-list" required />
              <datalist id="tz-list">{zones.map((z) => <option key={z} value={z} />)}</datalist>
            </Row>
          </div>
        </Section>

        <Section title="Goals">
          <div className="grid gap-4 sm:grid-cols-3">
            <Row label="Weekly activity goal" hint="Contributions per week">
              <Input name="weeklyActivityGoal" type="number" min={1} max={1000} defaultValue={profile.weeklyActivityGoal} />
            </Row>
            <Row label="Monthly activity goal" hint="Contributions per month">
              <Input name="monthlyActivityGoal" type="number" min={1} max={5000} defaultValue={profile.monthlyActivityGoal} />
            </Row>
            <Row label="Weekly applications" hint="Quality applications per week">
              <Input name="weeklyApplicationGoal" type="number" min={1} max={500} defaultValue={profile.weeklyApplicationGoal} />
            </Row>
            <Row label="Portals to explore" hint="Recruitment platforms per week">
              <Input name="weeklyPortalGoal" type="number" min={1} max={100} defaultValue={profile.weeklyPortalGoal} />
            </Row>
            <Row label="Recruiter interactions" hint="Outreach + follow-ups per week">
              <Input name="weeklyRecruiterGoal" type="number" min={1} max={200} defaultValue={profile.weeklyRecruiterGoal} />
            </Row>
            <Row label="Assessments" hint="Tests / assignments completed per week">
              <Input name="weeklyAssessmentGoal" type="number" min={1} max={50} defaultValue={profile.weeklyAssessmentGoal} />
            </Row>
            <Row label="Interview prep" hint="Prep sessions (DSA, LLD, system design)">
              <Input name="weeklyPrepGoal" type="number" min={1} max={100} defaultValue={profile.weeklyPrepGoal} />
            </Row>
          </div>
        </Section>

        <Section
          title="What counts toward your streak"
          description="Untick activity types you don't want on the heatmap. Each logged activity counts once; applications and saved jobs count per job."
        >
          <div className="grid gap-2 sm:grid-cols-2">
            {ACTIVITY_TYPES.map((a) => (
              <label key={a.key} className="flex cursor-pointer items-center gap-3 rounded-lg border border-border px-3 py-2.5 hover:bg-accent/40">
                <Checkbox
                  checked={counted.has(a.key)}
                  onCheckedChange={(v) => {
                    const next = new Set(counted);
                    if (v) next.add(a.key); else next.delete(a.key);
                    setCounted(next);
                  }}
                />
                <span className="size-2 rounded-full" style={{ background: a.color }} />
                <span className="text-sm">{a.label}</span>
              </label>
            ))}
          </div>
        </Section>

        <Button type="submit" disabled={pending}>{pending && <Loader2 className="animate-spin" />}Save settings</Button>
      </form>

      <Section title="Resume versions" description="Pick which one you sent when you add an application.">
        <ul className="divide-y divide-border rounded-lg border border-border">
          {resumes.map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-3 py-2.5">
              <div className="flex-1">
                <p className="text-sm">{r.name}</p>
                {r.focus && <p className="text-xs text-muted-foreground">{r.focus}</p>}
              </div>
              <Button
                variant="ghost" size="icon" className="size-7" aria-label={`Delete ${r.name}`}
                onClick={() => start(async () => { const x = await safe(deleteResumeVersion(r.id)); if (!x.ok) toast.error(x.error); })}
              >
                <Trash2 className="size-3.5" />
              </Button>
            </li>
          ))}
          {!resumes.length && <li className="px-3 py-4 text-sm text-muted-foreground">No resume versions yet.</li>}
        </ul>
        <form
          action={(fd) => start(async () => {
            const r = await safe(addResumeVersion(fd));
            if (r.ok) toast.success("Resume version added");
            else toast.error(r.error);
          })}
          className="mt-3 flex flex-wrap gap-2"
        >
          <Input name="name" placeholder="e.g. AI/ML-focused resume" className="min-w-48 flex-1" required />
          <Input name="focus" placeholder="Focus (optional)" className="w-48" />
          <Button type="submit" variant="outline"><Plus /> Add</Button>
        </form>
      </Section>
      {children}
    </div>
  );
}

export function Section({ id, title, description, children }: { id?: string; title: string; description?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="surface scroll-mt-20 rounded-xl border border-border p-5">
      <h2 className="font-semibold">{title}</h2>
      {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}
