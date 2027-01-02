// Backup file format (version 1). Client-safe: the restore dialog validates the
// file in the browser to show a summary, and the server validates it again.
import { z } from "zod";
import {
  ACTIVITY_KEYS, EMPLOYMENT_TYPES, JOB_LEVELS, OUTCOME_KEYS, PORTAL_CATEGORIES, STATUS_KEYS, WORK_MODES,
} from "./constants";
import { DISMISS_REASONS, type DismissReason } from "./job-advice";
import { ReminderSettingsSchema } from "./reminder-settings";
import { CandidateProfileSchema } from "./candidate-profile";
import { AskedQuestionSchema } from "./interview-questions";
import { TALK_KEYS } from "./salary";
import { TRACK_KEYS } from "./tracks";

export const BACKUP_VERSION = 1;

/** In lower case, like the database's own: "A1…" and "a1…" are the same row there, so they must be the same here. */
const id = z.uuid().toLowerCase();
const date = z.iso.date();
const ts = z.iso.datetime({ offset: true });
// The limit only stops nonsense. The database has the last word on lengths, and many of its texts have no limit: a file
// must never be refused for something JobTracker itself saved.
const text = z.string().max(1_000_000);
const optText = text.nullable();
const count = z.number().int().min(0).max(2_147_483_647);
/** In an edited file, a link could run code or open another app, for a payment say: those are dropped. Anything else stays as it was typed, also a referral code, which isn't a link. */
const RUNS_SOMETHING = /^(?!https?:)([a-z][a-z0-9+.-]*:\/\/|(javascript|data|vbscript|blob|file|tel|sms|smsto|mmsto|geo|intent|market|upi|whatsapp):)/i;
const link = optText.transform((v) => (v && RUNS_SOMETHING.test(v.replace(/[\0- \s]/g, "")) ? null : v));
/**
 * Which job board to read, e.g. "acme" or "acme|wd5|careers". The server asks this address, so a file can't name any site
 * it likes: the ones that are a site of their own, not a name on somebody else's, are listed here.
 */
const SITES = [
  "explore.jobs.netflix.net", "apply.careers.microsoft.com", "careers.qualcomm.com", "jobs.intuit.com", "jobs.paloaltonetworks.com", "sharechat.mynexthire.com",
  "enterpriseplatform.dell.com", "eeho.fa.us2.oraclecloud.com", "fa-extu-saasfaprod1.fa.ocs.oraclecloud.com",
  "apply.hp.com", "jobs.ericsson.com", "careers.appliedmaterials.com", "ibqbjb.fa.ocs.oraclecloud.com", "fa-evmr-saasfaprod1.fa.ocs.oraclecloud.com", "careers.avalara.com",
];
const board = z.string().refine((v) => {
  const [site, ...rest] = v.toLowerCase().split("|");
  return (SITES.includes(site) || /^(?!localhost$)[\w-]+(\.eightfold\.ai)?$/.test(site)) && rest.every((r) => /^[\w.-]+$/.test(r));
}).nullable().catch(null);
/** A status or kind. The database knows which ones exist. */
const word = z.string().regex(/^[a-z_]{1,40}$/);

const Portal = z.object({
  id,
  name: text.min(1),
  url: link,
  category: z.enum(PORTAL_CATEGORIES),
  firstExplored: date.nullable(),
  lastVisited: date.nullable(),
  visits: count,
  jobsDiscovered: count,
  isFavorite: z.boolean(),
  isPreset: z.boolean(),
  notes: optText,
  loginEmail: optText,
  loginUsername: optText,
  signInMethod: optText,
  createdAt: ts,
  // Missing from backups made before these were added.
  ats: word.nullable().optional(),
  atsSlug: board.optional(),
  isProduct: z.boolean().optional(),
  priority: z.number().int().min(1).max(9).nullable().optional(),
  companyGroup: optText.optional(),
  lastCheckedAt: ts.nullable().optional(),
});

/** Names a text in `resumeTexts` or a PDF in `resumePdfs`: many resumes share one, so each is stored once. */
const hash = z.string().regex(/^[0-9a-f]{32,64}$/);
const ResumeVersion = z.object({
  id,
  name: text.min(1),
  focus: optText,
  createdAt: ts,
  // Missing from backups made before resume files were included.
  company: optText.optional(),
  role: optText.optional(),
  overleafUrl: link.optional(),
  updatedAt: ts.optional(),
  text: hash.nullable().optional(),
  pdf: hash.nullable().optional(),
  pdfRevision: z.number().int().nullable().optional(),
});
const Evidence = z.object({ source: text, quote: text });
const ResumeRevision = z.object({
  id, resumeVersionId: id, applicationId: id.nullable(), number: z.number().int().min(1), text: hash, source: word,
  reason: optText, madeFor: optText,
  changes: z.array(z.object({
    before: text, after: text, reason: text, evidence: z.array(Evidence).max(10_000), by: optText.optional(),
  })).max(10_000),
  createdAt: ts,
});
const ResumeSuggestion = z.object({
  id, resumeVersionId: id, applicationId: id.nullable(), madeFor: optText, beforeText: text, afterText: text,
  reason: text, evidence: z.array(Evidence).max(10_000), proposedBy: optText, status: word, createdAt: ts, decidedAt: ts.nullable(),
});

const Application = z.object({
  id,
  portalId: id.nullable(),
  resumeVersionId: id.nullable(),
  company: text.min(1),
  title: text.min(1),
  roleCategory: optText,
  jobLevel: z.enum(JOB_LEVELS).nullable(),
  description: optText,
  jobUrl: link,
  companyWebsite: link,
  location: optText,
  workMode: z.enum(WORK_MODES).nullable(),
  employmentType: z.enum(EMPLOYMENT_TYPES).nullable(),
  experienceMin: z.number().min(0).max(1_000).nullable(),
  experienceMax: z.number().min(0).max(1_000).nullable(),
  salaryMinLpa: z.number().min(0).max(10_000).nullable(),
  salaryMaxLpa: z.number().min(0).max(10_000).nullable(),
  techStack: z.array(text).max(10_000),
  dateApplied: date.nullable(),
  status: z.enum(STATUS_KEYS),
  statusUpdatedAt: ts,
  recruiterName: optText,
  recruiterEmail: optText,
  recruiterLinkedin: link,
  notes: optText,
  nextFollowUp: date.nullable(),
  createdAt: ts,
  updatedAt: ts,
  createdVia: optText.optional(),
  resumeRevisionId: id.nullable().optional(),
}).refine((a) => a.salaryMinLpa === null || a.salaryMaxLpa === null || a.salaryMaxLpa >= a.salaryMinLpa, {
  message: "Max salary is below the min.",
  path: ["salaryMaxLpa"],
});

const InterviewRound = z.object({
  id,
  applicationId: id,
  roundType: z.string().regex(/^[a-z_]{2,40}$/),
  title: optText,
  scheduledAt: ts.nullable(),
  outcome: z.enum(OUTCOME_KEYS),
  difficulty: z.number().int().min(1).max(5).nullable(),
  topics: z.array(text).max(10_000),
  questions: optText,
  performanceNotes: optText,
  feedback: optText,
  nextSteps: optText,
  // Missing from backups made before these were added.
  interviewerName: optText.optional(),
  interviewerRole: optText.optional(),
  interviewerLinkedin: link.optional(),
  interviewerNotes: optText.optional(),
  questionLog: z.array(AskedQuestionSchema.extend({ question: text, topic: optText.default(null), notes: optText.default(null) })).max(10_000).optional(),
  createdAt: ts,
});

const StatusEvent = z.object({
  applicationId: id,
  fromStatus: optText,
  toStatus: text.min(1),
  changedAt: ts,
});

const Activity = z.object({
  type: z.enum(ACTIVITY_KEYS),
  title: text.min(1),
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
  key: text.min(1),
  readAt: ts.nullable(),
  dismissedAt: ts.nullable(),
  snoozedUntil: ts.nullable(),
});

const lpa = z.number().min(0).max(1000).nullable();
const SalaryTalk = z.object({
  applicationId: id, kind: z.enum(TALK_KEYS), day: date, ctc: lpa, fixed: lpa, joining: lpa, note: optText, createdAt: ts,
});
const SalaryBenchmark = z.object({
  role: text.min(1), company: optText, location: optText, experience: optText,
  low: lpa, typical: lpa, high: lpa, source: text.min(1), sourceUrl: link,
  checkedOn: date, createdAt: ts,
});

const Experiment = z.object({
  name: text.min(1),
  target: z.number().int().min(10).max(1000),
  status: z.enum(["running", "ended"]),
  startedOn: date,
  endedOn: date.nullable(),
  conclusion: optText,
  createdAt: ts,
  groups: z.array(z.object({
    label: text.min(1), details: optText, applicationIds: z.array(id).max(50_000),
  })).min(2).max(10),
});

/** A count from src/lib/visibility.ts, e.g. LinkedIn profile viewers on one day. The key isn't checked against today's list. */
const VisibilityCount = z.object({
  metric: z.string().regex(/^[a-z]+(_[a-z]+)+$/),
  day: date,
  value: count,
});

const webLink = z.string().regex(/^https:\/\//);
const LinkedinPost = z.object({
  id, url: webLink, postedAt: ts, opening: text.min(1), body: optText, theme: text.min(1), tone: optText, media: text.min(1),
  words: count, hashtags: z.array(text).max(10_000), impressions: count.nullable(), reached: count.nullable(), strangers: count.nullable(),
  followers: count.nullable(), viewers: count.nullable(), reactions: count.nullable(), comments: count.nullable(), realComments: count.nullable(),
  reposts: count.nullable(), saves: count.nullable(), sends: count.nullable(), why: optText, readAt: ts, createdAt: ts,
});
/** Drafts are no longer shown or saved, but the ones already stored stay in backups, without their pictures. */
const LinkedinDraft = z.object({
  id, title: text.min(1), body: text.min(1), firstComment: optText, status: z.enum(["draft", "approved", "scheduled", "posted", "dropped"]), plannedAt: ts.nullable(), why: optText,
  checkFirst: optText, care: z.array(z.object({ label: text, text })).max(10_000), testWhat: optText, testAgainst: optText, testBeat: count.nullable(),
  checkDays: z.array(count).max(10_000), result: optText, postUrl: webLink.nullable(), createdAt: ts,
});
const LinkedinReport = z.object({
  readOn: date, findings: z.array(z.object({ about: text, title: text, text })).max(10_000), followers: z.array(z.tuple([date, count])).max(10_000),
});

const Contact = z.object({
  id, applicationId: id.nullable(), name: text, company: optText, role: optText, relation: word, email: optText,
  phone: optText, linkedinUrl: link, referralStatus: word, askedOn: date.nullable(), lastContacted: date.nullable(),
  nextFollowUp: date.nullable(), notes: optText, createdAt: ts,
});
const Referral = z.object({
  id, contactId: id, applicationId: id.nullable(), company: text, role: optText, jobRef: optText,
  appliedWhenAsked: z.boolean(), status: word, channel: word, referralLink: link, askedOn: date, respondedOn: date.nullable(),
  thankedOn: date.nullable(), notes: optText, createdAt: ts,
});
/** What a job asks for is read from its description again when it's restored. */
const Opening = z.object({
  id, portalId: id.nullable(), applicationId: id.nullable(), company: text, title: text, location: optText, url: text,
  postedAt: ts.nullable(), firstSeenAt: ts, status: word, description: optText, detailsCheckedAt: ts.nullable(),
  // Files made before reasons were asked for don't have it.
  dismissReason: z.enum(Object.keys(DISMISS_REASONS) as [DismissReason, ...DismissReason[]]).nullable().default(null),
});
const DailyTask = z.object({
  id, title: text, details: optText, target: z.number().int().min(1).max(200), unit: optText, cadence: word,
  position: z.number().int(), archived: z.boolean(), createdAt: ts,
});
const DailyTaskLog = z.object({ taskId: id, day: date, doneCount: z.number().int().min(0).max(1000), note: optText });

/**
 * The tables a backup copies row by row, under the same names in camelCase. A column added here is saved and restored
 * without any more code; test/backup.test.ts fails for one that is neither here nor left out on purpose.
 */
export const ROWS = {
  portals: Portal, resumeVersions: ResumeVersion, applications: Application, interviewRounds: InterviewRound, statusEvents: StatusEvent,
  activities: Activity, notificationStates: NotificationState, visibilityCounts: VisibilityCount, contacts: Contact, referrals: Referral,
  openings: Opening, dailyTasks: DailyTask, dailyTaskLogs: DailyTaskLog, resumeRevisions: ResumeRevision, resumeSuggestions: ResumeSuggestion,
  linkedinPosts: LinkedinPost, linkedinDrafts: LinkedinDraft, linkedinReports: LinkedinReport,
};
export type Section = keyof typeof ROWS;

/** Which fields point at rows of another section. */
export const LINKS: Partial<Record<Section | "salaryTalks", Record<string, Section>>> = {
  applications: { portalId: "portals", resumeVersionId: "resumeVersions", resumeRevisionId: "resumeRevisions" },
  interviewRounds: { applicationId: "applications" },
  statusEvents: { applicationId: "applications" },
  activities: { applicationId: "applications", portalId: "portals", interviewRoundId: "interviewRounds" },
  salaryTalks: { applicationId: "applications" },
  contacts: { applicationId: "applications" },
  referrals: { contactId: "contacts", applicationId: "applications" },
  openings: { portalId: "portals", applicationId: "applications" },
  dailyTaskLogs: { taskId: "dailyTasks" },
  resumeRevisions: { resumeVersionId: "resumeVersions", applicationId: "applications" },
  resumeSuggestions: { resumeVersionId: "resumeVersions", applicationId: "applications" },
};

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
  referralIntro: optText.optional(),
  referralPitch: optText.optional(),
});

export const BackupSchema = z
  .object({
    app: z.literal("jobtracker"),
    version: z.literal(BACKUP_VERSION),
    exportedAt: ts,
    account: z.object({ email: text, name: text }).optional(),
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
    contacts: z.array(Contact).max(50_000).optional(),
    referrals: z.array(Referral).max(50_000).optional(),
    openings: z.array(Opening).max(50_000).transform((l) => l.filter((o) => /^https?:\/\//i.test(o.url))).optional(),
    dailyTasks: z.array(DailyTask).max(5_000).optional(),
    dailyTaskLogs: z.array(DailyTaskLog).max(500_000).optional(),
    resumeRevisions: z.array(ResumeRevision).max(50_000).optional(),
    resumeSuggestions: z.array(ResumeSuggestion).max(50_000).optional(),
    linkedinPosts: z.array(LinkedinPost).max(20_000).optional(),
    linkedinDrafts: z.array(LinkedinDraft).max(20_000).optional(),
    linkedinReports: z.array(LinkedinReport).max(5_000).optional(),
    resumeTexts: z.record(hash, text).optional(),
    /** Base64. Always the last part of the file: it's bigger than everything else together. */
    resumePdfs: z.record(hash, z.string()).optional(),
    /** Not in a file, but sent instead of `resumePdfs` when those follow in requests of their own: the ones that will. */
    pdfNames: z.array(hash).optional(),
  })
  .superRefine((b, ctx) => {
    const issue = (path: (string | number)[], message: string) => ctx.addIssue({ code: "custom", path, message });
    const unique = (rows: { name: string }[], what: string) => {
      const seen = new Set<string>();
      rows.forEach((r, i) => { if (seen.has(r.name)) issue([what, i, "name"], `Duplicate name "${r.name}".`); seen.add(r.name); });
    };
    unique(b.portals, "portals");
    unique(b.resumeVersions, "resumeVersions");
    const rows = (section: string) => ((b as Record<string, unknown>)[section] ?? []) as Record<string, string | null | undefined>[];
    const ids = new Map(Object.keys(ROWS).map((section) => {
      const all = rows(section).flatMap((r) => r.id ?? []);
      const own = new Set(all);
      if (own.size !== all.length) issue([section], "The file repeats an id.");
      return [section, own];
    }));
    for (const [section, links] of Object.entries(LINKS)) rows(section).forEach((r, i) => {
      for (const [key, target] of Object.entries(links)) if (r[key] && !ids.get(target)!.has(r[key])) issue([section, i, key], "It points at something that isn't in the file.");
    });
    for (const section of ["resumeVersions", "resumeRevisions"]) rows(section).forEach((r, i) => {
      if (r.text && !Object.hasOwn(b.resumeTexts ?? {}, r.text)) issue([section, i, "text"], "The resume's text isn't in the file.");
    });
    const apps = ids.get("applications")!;
    const grouped = new Set<string>();
    (b.experiments ?? []).forEach((e, i) => e.groups.forEach((g) => g.applicationIds.forEach((a) => {
      if (!apps.has(a)) issue(["experiments", i, "groups"], "It points at something that isn't in the file.");
      if (grouped.has(a)) issue(["experiments", i, "groups"], "An application is in two groups.");
      grouped.add(a);
    })));
  });

export type Backup = z.infer<typeof BackupSchema>;

/** Whether a backup was made by the account with this email. Another account's file replaces everything it has a section for. */
export const isFrom = (b: Pick<Backup, "account">, email: string) => b.account?.email.toLowerCase() === email.toLowerCase();

/** What older files don't have. A restore leaves these as they are. */
const LATER = {
  candidateProfile: "profile", salaryTalks: "salary notes", experiments: "experiments", visibilityCounts: "LinkedIn and Naukri numbers",
  resumeRevisions: "resume files", contacts: "contacts", referrals: "referrals", openings: "job openings", dailyTasks: "daily tasks",
  linkedinPosts: "LinkedIn posts",
} satisfies Partial<Record<keyof Backup, string>>;

/** These hang on the applications, and all of those are replaced by another account's file. */
const WITH_APPLICATIONS = ["salaryTalks", "experiments"];

/** What's shown before a restore into the account with this email. */
export function backupSummary(b: Backup, email: string) {
  const own = isFrom(b, email);
  const counts = {
    Applications: b.applications, "Interview rounds": b.interviewRounds, Activities: b.activities, Portals: b.portals, Resumes: b.resumeVersions,
    Contacts: b.contacts, Referrals: b.referrals, "Job openings": b.openings, "Daily tasks": b.dailyTasks,
  };
  return {
    exportedAt: b.exportedAt,
    account: b.account?.email ?? null,
    own,
    counts: Object.entries(counts).flatMap(([label, rows]) => (rows ? [{ label, n: rows.length }] : [])),
    kept: Object.entries(LATER).flatMap(([section, name]) =>
      (b[section as keyof typeof LATER] === undefined && (own || !WITH_APPLICATIONS.includes(section)) ? [name] : [])),
  };
}

/** A resume that doesn't have the backup's PDF yet, by the PDF's name in `resumePdfs`. */
export type MissingPdf = { id: string; pdf: string };
/** One PDF on its way to the server, for every resume that has it. */
export const PdfPartSchema = z.object({ ids: z.array(id).min(1).max(5_000), data: z.string() });
export type PdfPart = z.infer<typeof PdfPartSchema>;

/**
 * Which rows of the file are already here, as file id → id here: the ones with the same id, then the ones that say the
 * same in `keys`, tried in order (saying nothing isn't the same). One row here is never taken for two in the file.
 */
export function sameRows<T extends { id: string }>(file: T[], here: T[], keys: ((r: T) => unknown)[]) {
  const left = new Map(here.map((r) => [r.id, r]));
  const found = new Map<string, string>();
  for (const r of file) if (left.delete(r.id)) found.set(r.id, r.id);
  for (const key of keys) {
    const same = new Map<string, string[]>();
    for (const r of left.values()) {
      const says = JSON.stringify(key(r));
      if (key(r)) same.set(says, [...(same.get(says) ?? []), r.id]);
    }
    for (const r of file) {
      const other = found.has(r.id) ? undefined : same.get(JSON.stringify(key(r)))?.shift();
      if (!other) continue;
      found.set(r.id, other);
      left.delete(other);
    }
  }
  return found;
}

/** First few validation problems as readable lines. */
export function backupIssues(err: z.ZodError, max = 5) {
  return err.issues.slice(0, max).map((i) => `${i.path.length ? i.path.join(".") + ": " : ""}${i.message}`);
}
