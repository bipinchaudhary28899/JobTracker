"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { AlertTriangle, FileJson, Info, Loader2, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { BrandIcon } from "@/components/brand-icons";
import { ANDROID_APK_URL } from "@/lib/app-links";
import { Row, Section } from "@/components/settings-form";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { sendBackup, sendPdfs } from "@/lib/backup-client";
import { backupIssues, BackupSchema, backupSummary, type MissingPdf } from "@/lib/backup-schema";
import { saveReminderSettings } from "@/lib/inbox-actions";
import type { ReminderSettings } from "@/lib/reminder-settings";
import { cn } from "@/lib/utils";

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

type ChosenFile = {
  name: string;
  data: Record<string, unknown> & { resumePdfs?: Record<string, string> };
  summary: ReturnType<typeof backupSummary>;
};
const and = new Intl.ListFormat("en-GB");
const or = new Intl.ListFormat("en-GB", { type: "disjunction" });

export function DataSettingsCard({ email }: { email: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<ChosenFile | null>(null);
  const [problems, setProblems] = useState<string[] | null>(null);
  const [confirming, setConfirming] = useState(false);
  /** What's happening right now, while a restore runs. */
  const [busy, setBusy] = useState<string | null>(null);
  /** The data is back, but these resumes still wait for their PDF. */
  const [waiting, setWaiting] = useState<MissingPdf[]>([]);

  async function choose(f: File) {
    setProblems(null);
    setFile(null);
    setWaiting([]);
    if (f.size > 200 * 1024 * 1024) return setProblems(["The file is larger than 200 MB."]);
    let data: ChosenFile["data"];
    try { data = JSON.parse(await f.text()); } catch { return setProblems(["That file isn't valid JSON."]); }
    const parsed = BackupSchema.safeParse(data);
    if (!parsed.success) return setProblems(backupIssues(parsed.error));
    setFile({ name: f.name, data, summary: backupSummary(parsed.data, email) });
  }

  async function restore() {
    if (!file) return;
    setBusy("Restoring your data…");
    try {
      const answer = await sendBackup(file.data);
      if (answer.ok) return await sendFiles(file, answer.missingPdfs ?? []);
      toast.error(answer.error ?? "The restore failed, so nothing was changed.");
      if (answer.issues) setProblems(answer.issues);
    } catch {
      toast.error("Couldn't reach the server.", { description: "Check your connection. It's safe to try again." });
    } finally {
      setBusy(null);
    }
  }

  async function sendFiles(from: ChosenFile, missing: MissingPdf[]) {
    const tell = (done: number) => setBusy(`Sending resume PDFs: ${done} of ${missing.length}. Keep this page open.`);
    if (missing.length) tell(0);
    const left = await sendPdfs(missing, from.data.resumePdfs ?? {}, tell);
    setBusy(null);
    setWaiting(left);
    if (!left.length) {
      toast.success("Backup restored", from.summary.own ? { description: `Your data is back to how it was on ${dayOf(from.summary.exportedAt)}.` } : undefined);
      setFile(null);
    }
    router.refresh();
  }

  const canSend = waiting.some((m) => file?.data.resumePdfs?.[m.pdf]);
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
            One JSON file with everything you&apos;ve saved: applications, interviews, activities, portals, resumes with their PDFs
            and versions, contacts, referrals, job openings, daily tasks, salary notes, experiments, LinkedIn posts and drafts, your
            profile and settings. Saved passwords, refer links, shared cards and pictures of drafts aren&apos;t in it.
          </p>
          <Button variant="outline" size="sm" className="mt-3" asChild>
            <a href="/api/backup" download><BrandIcon name="download" dot={false} /> Download backup</a>
          </Button>
        </div>

        <div className="border-t border-border pt-5">
          <h3 className="text-sm font-medium">Restore from a backup</h3>
          <p className="text-xs text-muted-foreground">
            Puts this account back to how it was when the backup was made. Portals with a saved password keep it, with the address
            and login it belongs to.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => input.current?.click()} disabled={!!busy}>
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
          {file && (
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
                {file.summary.counts.map(({ label, n }) => (
                  <div key={label} className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="tabular-nums">{n}</dd>
                  </div>
                ))}
              </dl>
              {waiting.length ? (
                <>
                  <Note icon={AlertTriangle} warn>
                    Your data is restored, but {waiting.length} {waiting.length === 1 ? "resume doesn't have its" : "resumes don't have their"} PDF
                    from the backup{canSend ? " yet: sending didn't finish." : `: the file doesn't include ${waiting.length === 1 ? "it" : "them"}.`}
                  </Note>
                  <div className="mt-3 flex gap-2">
                    {canSend && (
                      <Button size="sm" onClick={() => void sendFiles(file, waiting)} disabled={!!busy}>
                        {busy && <Loader2 className="animate-spin" />}Send the PDFs again
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => { setFile(null); setWaiting([]); }} disabled={!!busy}>Close</Button>
                  </div>
                </>
              ) : (
                <>
                  {file.summary.kept.length > 0 && (
                    <Note icon={Info}>
                      This backup is from before JobTracker included everything. It has no {or.format(file.summary.kept)}, so those
                      stay as they are now.
                    </Note>
                  )}
                  <Note icon={AlertTriangle} warn>
                    {file.summary.own
                      ? `Restoring deletes what you've added since ${dayOf(file.summary.exportedAt)} and undoes your changes.`
                      : "This backup isn't from this account. Restoring deletes everything here that isn't in it, including portals and their saved passwords."}{" "}
                    <a href="/api/backup" download className="font-medium underline underline-offset-2">Download today&apos;s data</a>{" "}
                    first if you might want it back.
                  </Note>
                  <div className="mt-3 flex gap-2">
                    <Button size="sm" variant="destructive" onClick={() => setConfirming(true)} disabled={!!busy}>
                      {busy && <Loader2 className="animate-spin" />}Restore this backup
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setFile(null)} disabled={!!busy}>Cancel</Button>
                  </div>
                </>
              )}
              {busy && <p role="status" className="mt-2 text-xs text-muted-foreground tabular-nums">{busy}</p>}
            </div>
          )}
        </div>
      </div>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{file?.summary.own ? "Go back to this backup?" : "Replace this account's data?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {file?.summary.own
                ? `Your data goes back to how it was on ${dayOf(file.summary.exportedAt)}. Everything you've added since is deleted, including new portals and their saved passwords.`
                : "The backup isn't from this account. Everything here that isn't in it is deleted, including portals and their saved passwords."}
              {!!file?.summary.kept.length && ` Your ${and.format(file.summary.kept)} stay as they are now.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => void restore()}>
              Restore it
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Section>
  );
}

const dayOf = (iso: string) => new Date(iso).toLocaleDateString("en-US", { dateStyle: "medium" });

function Note({ icon: Icon, warn, children }: { icon: LucideIcon; warn?: boolean; children: React.ReactNode }) {
  return (
    <div className={cn("mt-3 flex items-start gap-2 rounded-md p-2.5 text-xs", warn ? "bg-amber-400/10 text-amber-700 dark:text-amber-400" : "bg-secondary text-muted-foreground")}>
      <Icon className="mt-0.5 size-3.5 shrink-0" />
      <p>{children}</p>
    </div>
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
