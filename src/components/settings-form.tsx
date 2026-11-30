"use client";

import { useState, useTransition } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addResumeVersion, deleteResumeVersion, saveSettings } from "@/lib/actions";
import { ACTIVITY_TYPES } from "@/lib/constants";

type Profile = {
  name: string; email: string; timezone: string; weeklyActivityGoal: number; monthlyActivityGoal: number;
  weeklyApplicationGoal: number; counted: string[];
};

export function SettingsForm({ profile, resumes }: { profile: Profile; resumes: { id: string; name: string; focus: string | null }[] }) {
  const [pending, start] = useTransition();
  const [counted, setCounted] = useState(new Set(profile.counted));
  const zones = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [profile.timezone];

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">Goals, streak rules and resume versions. Only you can see these.</p>
      </div>

      <form
        action={(fd) => {
          for (const c of counted) fd.append("counted", c);
          start(async () => {
            const r = await saveSettings(fd);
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
                onClick={() => start(async () => { const x = await deleteResumeVersion(r.id); if (!x.ok) toast.error(x.error); })}
              >
                <Trash2 className="size-3.5" />
              </Button>
            </li>
          ))}
          {!resumes.length && <li className="px-3 py-4 text-sm text-muted-foreground">No resume versions yet.</li>}
        </ul>
        <form
          action={(fd) => start(async () => {
            const r = await addResumeVersion(fd);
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
    </div>
  );
}

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="surface rounded-xl border border-border p-5">
      <h2 className="font-semibold">{title}</h2>
      {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}
