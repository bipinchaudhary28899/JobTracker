"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { AlertTriangle, FileJson, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { BrandIcon } from "@/components/brand-icons";
import { Row, Section } from "@/components/settings-form";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { backupIssues, BackupSchema, backupSummary } from "@/lib/backup-schema";
import { saveReminderSettings } from "@/lib/inbox-actions";
import type { ReminderSettings } from "@/lib/reminder-settings";

// ---------------------------------------------------------------- reminders

export function ReminderSettingsCard({ settings }: { settings: ReminderSettings }) {
  const [s, setS] = useState(settings);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [pending, start] = useTransition();
  const set = <K extends keyof ReminderSettings>(k: K, v: ReminderSettings[K]) => setS((x) => ({ ...x, [k]: v }));

  const submit = (fd: FormData) => {
    // Controlled state is the source of truth (disabled inputs are left out of FormData).
    for (const [k, v] of Object.entries(s)) fd.set(k, String(v));
    start(async () => {
      const r = await saveReminderSettings(fd);
      setErrors(r.ok ? {} : r.fieldErrors ?? {});
      if (r.ok) toast.success("Reminder settings saved");
      else toast.error(r.error);
    });
  };

  return (
    <Section
      id="reminders"
      title="Reminders"
      description="What shows up under the bell and in your inbox. Reminders are worked out from your data each time you open the app; nothing is emailed."
    >
      <form action={submit} className="space-y-1">
        <Toggle
          label="Follow-ups due"
          hint="When an application's follow-up date is tomorrow, today or has passed."
          checked={s.followUps}
          onChange={(v) => set("followUps", v)}
        />
        <Toggle
          label="Upcoming interviews"
          hint="Interview rounds in the next 48 hours, and recent ones whose outcome you haven't recorded."
          checked={s.interviews}
          onChange={(v) => set("interviews", v)}
        />
        <Toggle
          label="Pending assessments"
          hint="Online tests and take-home tasks still to do, and applications sitting in Online Assessment."
          checked={s.assessments}
          onChange={(v) => set("assessments", v)}
        />
        <Toggle label="No response" checked={s.noResponse} onChange={(v) => set("noResponse", v)}
          hint={<>Applied or resume viewed, with no status change for{" "}
            <NumberInline name="noResponseDays" value={s.noResponseDays} min={1} max={180} onChange={(v) => set("noResponseDays", v)} disabled={!s.noResponse} /> days.</>}
          error={errors.noResponseDays?.[0]}
        />
        <Toggle label="Daily goal" checked={s.dailyGoal} onChange={(v) => set("dailyGoal", v)}
          hint={<>When fewer than{" "}
            <NumberInline name="dailyGoalCount" value={s.dailyGoalCount} min={1} max={100} onChange={(v) => set("dailyGoalCount", v)} disabled={!s.dailyGoal} />{" "}
            steps that count toward your streak are logged today.</>}
          error={errors.dailyGoalCount?.[0]}
        />

        <div className="grid gap-4 pt-4 sm:grid-cols-2">
          <Row label="Reminder time" hint="When date-based reminders are due, and when the mobile app nudges you about your daily goal.">
            <Input name="dailyReminderTime" type="time" value={s.dailyReminderTime} onChange={(e) => set("dailyReminderTime", e.target.value)} required className="w-32" />
            {errors.dailyReminderTime?.[0] && <p className="text-xs text-destructive">{errors.dailyReminderTime[0]}</p>}
          </Row>
          <Row label="Default follow-up (days)" hint="When an application becomes Applied without a follow-up date, follow up this many days after applying. 0 turns it off.">
            <Input name="defaultFollowUpDays" type="number" min={0} max={90} value={s.defaultFollowUpDays}
              onChange={(e) => set("defaultFollowUpDays", Number(e.target.value))} className="w-32" />
            {errors.defaultFollowUpDays?.[0] && <p className="text-xs text-destructive">{errors.defaultFollowUpDays[0]}</p>}
          </Row>
        </div>
        <div className="pt-4">
          <Button type="submit" disabled={pending}>{pending && <Loader2 className="animate-spin" />}Save reminders</Button>
        </div>
      </form>
    </Section>
  );
}

function Toggle({ label, hint, checked, onChange, error }: {
  label: string; hint: React.ReactNode; checked: boolean; onChange: (v: boolean) => void; error?: string;
}) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-border/60 py-3 last:border-0">
      <div className="min-w-0 text-sm">
        <p className="font-medium">{label}</p>
        <div className="text-muted-foreground">{hint}</div>
        {error && <p className="text-xs text-destructive">{error}</p>}
      </div>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={label} className="mt-1" />
    </div>
  );
}

function NumberInline({ name, value, min, max, onChange, disabled }: {
  name: string; value: number; min: number; max: number; onChange: (v: number) => void; disabled?: boolean;
}) {
  return (
    <input
      name={name}
      type="number"
      min={min}
      max={max}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(Number(e.target.value))}
      className="mx-0.5 inline-block h-7 w-14 rounded-md border border-input bg-transparent px-1.5 text-center text-sm text-foreground tabular-nums outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50"
      aria-label={name === "noResponseDays" ? "Days without a response" : "Daily goal"}
    />
  );
}

// ---------------------------------------------------------------- data: export, backup, restore

type Summary = ReturnType<typeof backupSummary>;

export function DataSettingsCard() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ name: string; text: string; summary: Summary } | null>(null);
  const [problems, setProblems] = useState<string[] | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();

  async function choose(f: File) {
    setProblems(null);
    setFile(null);
    if (f.size > 25 * 1024 * 1024) return setProblems(["The file is larger than 25 MB."]);
    const text = await f.text();
    let data: unknown;
    try { data = JSON.parse(text); } catch { return setProblems(["That file isn't valid JSON."]); }
    const parsed = BackupSchema.safeParse(data);
    if (!parsed.success) return setProblems(backupIssues(parsed.error));
    setFile({ name: f.name, text, summary: backupSummary(parsed.data) });
  }

  const restore = () =>
    start(async () => {
      if (!file) return;
      try {
        const res = await fetch("/api/backup", { method: "POST", headers: { "Content-Type": "application/json" }, body: file.text });
        const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; issues?: string[] };
        if (!res.ok || !body.ok) {
          toast.error(body.error ?? "The restore failed, so nothing was changed.");
          if (body.issues) setProblems(body.issues);
          return;
        }
        toast.success("Backup restored", { description: "Your data now matches the backup." });
        setFile(null);
        router.refresh();
      } catch {
        toast.error("Couldn't reach the server. Nothing was changed.");
      }
    });

  const c = file?.summary.counts;
  return (
    <Section id="data" title="Data" description="Take your data anywhere. Saved portal passwords are never included in exports or backups.">
      <div className="space-y-6">
        <div>
          <h3 className="text-sm font-medium">Export as CSV</h3>
          <p className="text-xs text-muted-foreground">Opens in Excel, Numbers or Google Sheets. To export a filtered list, use Export on the Applications page.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <DownloadLink href="/api/export/applications?scope=all">Applications</DownloadLink>
            <DownloadLink href="/api/export/activities">Activity log</DownloadLink>
            <DownloadLink href="/api/export/portals">Career portals</DownloadLink>
            <DownloadLink href="/api/export/calendar">Calendar (.ics)</DownloadLink>
          </div>
        </div>

        <div className="border-t border-border pt-5">
          <h3 className="text-sm font-medium">Backup</h3>
          <p className="text-xs text-muted-foreground">
            One JSON file with your applications, interview rounds, status history, activities, portals (with login emails
            and usernames), resume versions, reminder state and settings.
          </p>
          <Button variant="outline" size="sm" className="mt-3" asChild>
            <a href="/api/backup" download><BrandIcon name="download" dot={false} /> Download backup</a>
          </Button>
        </div>

        <div className="border-t border-border pt-5">
          <h3 className="text-sm font-medium">Restore from a backup</h3>
          <p className="text-xs text-muted-foreground">
            Replaces everything in this account with the backup, in one step: if anything fails, nothing changes.
            Saved portal passwords can&apos;t be restored, so you&apos;ll need to add them again.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => input.current?.click()} disabled={pending}>
              <BrandIcon name="upload" dot={false} /> Choose backup file
            </Button>
            <input
              ref={input}
              type="file"
              accept=".json,application/json"
              className="hidden"
              aria-label="Backup file"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) void choose(f); e.target.value = ""; }}
            />
          </div>
          {problems && (
            <div className="mt-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
              <p className="font-medium">That isn&apos;t a backup this app can restore:</p>
              <ul className="mt-1 list-disc pl-4">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
            </div>
          )}
          {file && c && (
            <div className="mt-3 rounded-lg border border-border p-4">
              <div className="flex items-start gap-3">
                <FileJson className="mt-0.5 size-5 text-muted-foreground" />
                <div className="min-w-0 flex-1 text-sm">
                  <p className="truncate font-medium">{file.name}</p>
                  <p className="text-xs text-muted-foreground">
                    Exported {new Date(file.summary.exportedAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}
                    {file.summary.account ? ` from ${file.summary.account}` : ""}
                  </p>
                </div>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-3">
                {([
                  ["Applications", c.applications], ["Interview rounds", c.interviewRounds], ["Activities", c.activities],
                  ["Portals", c.portals], ["Resume versions", c.resumeVersions], ["Status changes", c.statusEvents],
                ] as const).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd className="tabular-nums">{v}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-3 flex items-start gap-2 rounded-md bg-amber-400/10 p-2.5 text-xs text-amber-300">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                <p>
                  Restoring deletes the applications, activities and portals in this account now and replaces them with the
                  file&apos;s. Portal passwords aren&apos;t in backups{file.summary.portalLogins ? ` (${file.summary.portalLogins} portals have login details you'll need to re-enter passwords for)` : ""}.
                </p>
              </div>
              <div className="mt-3 flex gap-2">
                <Button size="sm" variant="destructive" onClick={() => setConfirming(true)} disabled={pending}>
                  {pending && <Loader2 className="animate-spin" />}Restore and replace my data
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setFile(null)} disabled={pending}>Cancel</Button>
              </div>
            </div>
          )}
        </div>
      </div>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Replace all your data with this backup?</AlertDialogTitle>
            <AlertDialogDescription>
              Everything currently in this account (applications, rounds, activities, portals, resume versions and reminder state) is
              deleted and replaced with the {c?.applications ?? 0} applications and {c?.activities ?? 0} activities in the file.
              Saved portal passwords are lost. Download a backup first if you might want today&apos;s data back.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={restore}>
              Replace my data
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Section>
  );
}

function DownloadLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Button variant="outline" size="sm" asChild>
      <a href={href} download><BrandIcon name="download" dot={false} /> {children}</a>
    </Button>
  );
}

// ---------------------------------------------------------------- browser extension

const code = "rounded bg-secondary px-1 py-0.5 text-xs text-foreground";

export function ExtensionCard() {
  return (
    <Section id="extension" title="Browser extension (optional)">
      <div className="space-y-3 text-sm text-muted-foreground">
        <p>
          Save the job you&apos;re looking at to JobTracker in one click, from LinkedIn, Naukri, Greenhouse, Lever, Workday and
          most career pages. You don&apos;t need it to use the app.
        </p>
        <Button asChild variant="outline" size="sm">
          <a href="/downloads/jobtracker-extension.zip" download>
            <BrandIcon name="download" dot={false} /> Download for Chrome (.zip)
          </a>
        </Button>
        <ol className="list-decimal space-y-1 pl-5">
          <li>Unzip it, then open <code className={code}>chrome://extensions</code> and turn on <span className="text-foreground">Developer mode</span>.</li>
          <li>Click <span className="text-foreground">Load unpacked</span> and pick the unzipped folder (or the repo&apos;s <code className={code}>extension/</code> folder).</li>
          <li>Click the JobTracker icon and sign in with this account.</li>
        </ol>
        <p>
          It only reads the current tab when you click its button. Automatic portal detection is off unless you turn it on
          in the extension, and nothing about your browsing is tracked otherwise.
        </p>
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------- android app

/** The signed APK is published as a GitHub release asset named jobtracker.apk. */
const ANDROID_APK_URL = "https://github.com/bipinchaudhary28899/JobTracker/releases/latest/download/jobtracker.apk";

export function AndroidCard() {
  return (
    <Section id="android" title="Android app">
      <div className="space-y-3 text-sm text-muted-foreground">
        <p>
          Your heatmap, applications, interview rounds, inbox, calendar and phone reminders, in your pocket. It uses this same
          account.
        </p>
        <Button asChild variant="outline" size="sm">
          {/* Served from the GitHub release (the APK is too big for the site bundle); "latest" always gets the newest version. */}
          <a href={ANDROID_APK_URL} target="_blank" rel="noopener noreferrer">
            <BrandIcon name="download" dot={false} /> Download APK
          </a>
        </Button>
        <ol className="list-decimal space-y-1 pl-5">
          <li>Open the downloaded file on your phone and allow installing from your browser when Android asks.</li>
          <li>Sign in with this same account. The app connects to this site by default.</li>
          <li>
            Running your own server instead? On the sign-in screen, tap <span className="text-foreground">Server settings</span> and enter
            its address as your phone sees it (for a laptop server, its Wi-Fi address, e.g. <code className={code}>http://192.168.1.20:3100</code>).
          </li>
          <li>Turn on phone notifications under Profile → Reminders if you want them.</li>
        </ol>
      </div>
    </Section>
  );
}
