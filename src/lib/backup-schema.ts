// Backup file format (version 1). Client-safe: the restore dialog validates the
// file in the browser to show a summary, and the server validates it again.
import { z } from "zod";
import {
  ACTIVITY_KEYS, EMPLOYMENT_TYPES, JOB_LEVELS, OUTCOME_KEYS, PORTAL_CATEGORIES, STATUS_KEYS, WORK_MODES,
} from "./constants";
import { ReminderSettingsSchema } from "./reminder-settings";
import { CandidateProfileSchema } from "./candidate-profile";
import { QuestionLogSchema } from "./interview-questions";
import { TALK_KEYS } from "./salary";
import { TRACK_KEYS } from "./tracks";

export const BACKUP_VERSION = 1;

const id = z.uuid();
const date = z.iso.date();
const ts = z.iso.datetime({ offset: true });
const text = (max: number) => z.string().max(max);
const optText = (max: number) => z.string().max(max).nullable();

const Portal = z.object({
  id,
  name: z.string().trim().min(1).max(200),
  url: optText(2000),
  category: z.enum(PORTAL_CATEGORIES),
  firstExplored: date.nullable(),
  lastVisited: date.nullable(),
  visits: z.number().int().min(0).max(1_000_000),
  jobsDiscovered: z.number().int().min(0).max(10_000_000),
  isFavorite: z.boolean(),
  isPreset: z.boolean(),
  notes: optText(10_000),
  loginEmail: optText(500),
  loginUsername: optText(500),
  signInMethod: optText(200),
  createdAt: ts,
});

const ResumeVersion = z.object({ id, name: z.string().trim().min(1).max(200), focus: optText(500), createdAt: ts });

const Application = z.object({
  id,
  portalId: id.nullable(),
  resumeVersionId: id.nullable(),
  company: z.string().trim().min(1).max(500),
  title: z.string().trim().min(1).max(500),
  roleCategory: optText(200),
  jobLevel: z.enum(JOB_LEVELS).nullable(),
  description: optText(50_000),
  jobUrl: optText(2000),
  companyWebsite: optText(2000),
  location: optText(500),
  workMode: z.enum(WORK_MODES).nullable(),
  employmentType: z.enum(EMPLOYMENT_TYPES).nullable(),
  experienceMin: z.number().min(0).max(999).nullable(),
  experienceMax: z.number().min(0).max(999).nullable(),
  salaryMinLpa: z.number().min(0).max(9999).nullable(),
  salaryMaxLpa: z.number().min(0).max(9999).nullable(),
  techStack: z.array(text(100)).max(100),
  dateApplied: date.nullable(),
  status: z.enum(STATUS_KEYS),
  statusUpdatedAt: ts,
  recruiterName: optText(500),
  recruiterEmail: optText(500),
  recruiterLinkedin: optText(2000),
  notes: optText(50_000),
  nextFollowUp: date.nullable(),
  createdAt: ts,
  updatedAt: ts,
}).refine((a) => a.salaryMinLpa === null || a.salaryMaxLpa === null || a.salaryMaxLpa >= a.salaryMinLpa, {
  message: "Max salary is below the min.",
  path: ["salaryMaxLpa"],
});

const InterviewRound = z.object({
  id,
  applicationId: id,
  roundType: z.string().regex(/^[a-z_]{2,40}$/),
  title: optText(500),
  scheduledAt: ts.nullable(),
  outcome: z.enum(OUTCOME_KEYS),
  difficulty: z.number().int().min(1).max(5).nullable(),
  topics: z.array(text(200)).max(100),
  questions: optText(50_000),
  performanceNotes: optText(50_000),
  feedback: optText(50_000),
  nextSteps: optText(50_000),
  // Missing from backups made before these were added.
  interviewerName: optText(200).optional(),
  interviewerRole: optText(200).optional(),
  // Only web links: anything else in an edited file is dropped, not opened later.
  interviewerLinkedin: optText(2000).optional().transform((v) => (v && !/^https?:\/\//i.test(v) ? null : v)),
  interviewerNotes: optText(5000).optional(),
  questionLog: QuestionLogSchema.optional(),
  createdAt: ts,
});

const StatusEvent = z.object({
  applicationId: id,
  fromStatus: z.string().max(40).nullable(),
  toStatus: z.string().min(1).max(40),
  changedAt: ts,
});

const Activity = z.object({
  type: z.enum(ACTIVITY_KEYS),
  title: z.string().min(1).max(2000),
  quantity: z.number().int().min(1).max(500),
  durationMinutes: z.number().int().min(1).max(1440).nullable(),
  occurredAt: ts,
  applicationId: id.nullable(),
  portalId: id.nullable(),
  interviewRoundId: id.nullable(),
  isAuto: z.boolean(),
  createdAt: ts,
});

const NotificationState = z.object({
  key: z.string().min(1).max(200),
  readAt: ts.nullable(),
  dismissedAt: ts.nullable(),
  snoozedUntil: ts.nullable(),
});

const lpa = z.number().min(0).max(1000).nullable();
const SalaryTalk = z.object({
  applicationId: id, kind: z.enum(TALK_KEYS), day: date, ctc: lpa, fixed: lpa, joining: lpa, note: optText(2000), createdAt: ts,
});
const SalaryBenchmark = z.object({
  role: z.string().trim().min(1).max(120), company: optText(120), location: optText(120), experience: optText(40),
  low: lpa, typical: lpa, high: lpa, source: z.string().trim().min(1).max(120), sourceUrl: z.url({ protocol: /^https?$/ }).max(2000).nullable(),
  checkedOn: date, createdAt: ts,
});

const Experiment = z.object({
  name: z.string().trim().min(1).max(120),
  target: z.number().int().min(10).max(1000),
  status: z.enum(["running", "ended"]),
  startedOn: date,
  endedOn: date.nullable(),
  conclusion: optText(1000),
  createdAt: ts,
  groups: z.array(z.object({
    label: z.string().trim().min(1).max(80), details: optText(300), applicationIds: z.array(id).max(50_000),
  })).min(2).max(10),
});

/** A count from src/lib/visibility.ts, e.g. LinkedIn profile viewers on one day. The key isn't checked against today's list. */
const VisibilityCount = z.object({
  metric: z.string().regex(/^[a-z]+(_[a-z]+)+$/).max(60),
  day: date,
  value: z.number().int().min(0).max(100_000_000),
});

const Settings = z.object({
  timezone: z.string().min(1).max(64).refine((tz) => {
    try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true; } catch { return false; }
  }, "Unknown time zone."),
  track: z.enum(TRACK_KEYS),
  weeklyActivityGoal: z.number().int().min(1).max(1000),
  monthlyActivityGoal: z.number().int().min(1).max(5000),
  weeklyApplicationGoal: z.number().int().min(1).max(500),
  weeklyPortalGoal: z.number().int().min(1).max(100),
  weeklyRecruiterGoal: z.number().int().min(1).max(200),
  weeklyAssessmentGoal: z.number().int().min(1).max(50),
  weeklyPrepGoal: z.number().int().min(1).max(100),
  countedActivityTypes: z.array(z.enum(ACTIVITY_KEYS)),
  reminders: ReminderSettingsSchema.optional(),
});

export const BackupSchema = z
  .object({
    app: z.literal("jobtracker"),
    version: z.literal(BACKUP_VERSION),
    exportedAt: ts,
    account: z.object({ email: z.string().max(320), name: z.string().max(200) }).optional(),
    settings: Settings,
    portals: z.array(Portal).max(5_000),
    resumeVersions: z.array(ResumeVersion).max(1_000),
    applications: z.array(Application).max(50_000),
    interviewRounds: z.array(InterviewRound).max(100_000),
    statusEvents: z.array(StatusEvent).max(500_000),
    activities: z.array(Activity).max(500_000),
    notificationStates: z.array(NotificationState).max(100_000),
    // Added after version 1 shipped: older backups simply don't have these.
    candidateProfile: CandidateProfileSchema.nullable().optional(),
    salaryTalks: z.array(SalaryTalk).max(50_000).optional(),
    salaryBenchmarks: z.array(SalaryBenchmark).max(5_000).optional(),
    experiments: z.array(Experiment).max(1_000).optional(),
    visibilityCounts: z.array(VisibilityCount).max(50_000).optional(),
  })
  .superRefine((b, ctx) => {
    const ids = (rows: { id: string }[]) => new Set(rows.map((r) => r.id));
    const portals = ids(b.portals);
    const resumes = ids(b.resumeVersions);
    const apps = ids(b.applications);
    const rounds = ids(b.interviewRounds);
    const issue = (path: (string | number)[], message: string) => ctx.addIssue({ code: "custom", path, message });
    const unique = (rows: { name: string }[], what: string) => {
      const seen = new Set<string>();
      rows.forEach((r, i) => { if (seen.has(r.name)) issue([what, i, "name"], `Duplicate name "${r.name}".`); seen.add(r.name); });
    };
    unique(b.portals, "portals");
    unique(b.resumeVersions, "resumeVersions");
    if (portals.size !== b.portals.length || resumes.size !== b.resumeVersions.length || apps.size !== b.applications.length || rounds.size !== b.interviewRounds.length)
      issue([], "The file repeats an id.");
    b.applications.forEach((a, i) => {
      if (a.portalId && !portals.has(a.portalId)) issue(["applications", i, "portalId"], "Unknown portal.");
      if (a.resumeVersionId && !resumes.has(a.resumeVersionId)) issue(["applications", i, "resumeVersionId"], "Unknown resume version.");
    });
    b.interviewRounds.forEach((r, i) => { if (!apps.has(r.applicationId)) issue(["interviewRounds", i, "applicationId"], "Unknown application."); });
    b.salaryTalks?.forEach((t, i) => { if (!apps.has(t.applicationId)) issue(["salaryTalks", i, "applicationId"], "Unknown application."); });
    b.statusEvents.forEach((e, i) => { if (!apps.has(e.applicationId)) issue(["statusEvents", i, "applicationId"], "Unknown application."); });
    const grouped = new Set<string>();
    (b.experiments ?? []).forEach((e, i) => e.groups.forEach((g) => g.applicationIds.forEach((a) => {
      if (!apps.has(a)) issue(["experiments", i, "groups"], "Unknown application.");
      if (grouped.has(a)) issue(["experiments", i, "groups"], "An application is in two groups.");
      grouped.add(a);
    })));
    b.activities.forEach((a, i) => {
      if (a.applicationId && !apps.has(a.applicationId)) issue(["activities", i, "applicationId"], "Unknown application.");
      if (a.portalId && !portals.has(a.portalId)) issue(["activities", i, "portalId"], "Unknown portal.");
      if (a.interviewRoundId && !rounds.has(a.interviewRoundId)) issue(["activities", i, "interviewRoundId"], "Unknown interview round.");
    });
  });

export type Backup = z.infer<typeof BackupSchema>;

/** Counts shown before a restore. */
export function backupSummary(b: Backup) {
  return {
    exportedAt: b.exportedAt,
    account: b.account?.email ?? null,
    counts: {
      applications: b.applications.length,
      interviewRounds: b.interviewRounds.length,
      activities: b.activities.length,
      portals: b.portals.length,
      resumeVersions: b.resumeVersions.length,
      statusEvents: b.statusEvents.length,
      notificationStates: b.notificationStates.length,
    },
    portalLogins: b.portals.filter((p) => p.loginEmail || p.loginUsername).length,
  };
}

/** First few validation problems as readable lines. */
export function backupIssues(err: z.ZodError, max = 5) {
  return err.issues.slice(0, max).map((i) => `${i.path.length ? i.path.join(".") + ": " : ""}${i.message}`);
}
