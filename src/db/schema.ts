import type { ChangeNote } from "@/lib/resume-diff";
import type { Evidence } from "@/lib/resume-grounding";
import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import type { AskedQuestion } from "@/lib/interview-questions";
import type { DismissReason } from "@/lib/job-advice";
import type { JobFacts } from "@/lib/job-match";

// Mirrors db/migrations/*.sql (the SQL files are the source of truth, they
// also define row-level security, triggers and the auth functions).

export const users = pgTable("users", {
  id: uuid("id").primaryKey(),
  email: text("email").notNull(),
  name: text("name").notNull(),
  avatarUrl: text("avatar_url"),
  timezone: text("timezone").notNull(),
  track: text("track").notNull(),
  weeklyActivityGoal: integer("weekly_activity_goal").notNull(),
  monthlyActivityGoal: integer("monthly_activity_goal").notNull(),
  weeklyApplicationGoal: integer("weekly_application_goal").notNull(),
  weeklyPortalGoal: integer("weekly_portal_goal").notNull(),
  weeklyRecruiterGoal: integer("weekly_recruiter_goal").notNull(),
  weeklyAssessmentGoal: integer("weekly_assessment_goal").notNull(),
  weeklyPrepGoal: integer("weekly_prep_goal").notNull(),
  countedActivityTypes: text("counted_activity_types").array().notNull(),
  // Reminders (migration 007)
  remindFollowUps: boolean("remind_follow_ups").notNull(),
  remindInterviews: boolean("remind_interviews").notNull(),
  remindAssessments: boolean("remind_assessments").notNull(),
  remindNoResponse: boolean("remind_no_response").notNull(),
  noResponseDays: integer("no_response_days").notNull(),
  remindDailyGoal: boolean("remind_daily_goal").notNull(),
  dailyGoal: integer("daily_goal").notNull(),
  dailyReminderTime: text("daily_reminder_time").notNull(),
  defaultFollowUpDays: integer("default_follow_up_days").notNull(),
  // What referral messages say about the student (migration 018)
  referralIntro: text("referral_intro"),
  referralPitch: text("referral_pitch"),
  // Privacy (migration 011)
  privacyNoticeVersion: text("privacy_notice_version"),
  privacyConsentAt: timestamp("privacy_consent_at", { withTimezone: true }),
  nomineeName: text("nominee_name"),
  nomineeEmail: text("nominee_email"),
  // Security (012): tokens issued before this are refused ("Sign out everywhere").
  sessionsValidAfter: timestamp("sessions_valid_after", { withTimezone: true }),
  // Admin and plans (013). The app can read these but a trigger refuses changes from the app role.
  role: text("role").notNull(),
  plan: text("plan").notNull(),
  planUpdatedAt: timestamp("plan_updated_at", { withTimezone: true }),
  /** When the Premium celebration was last shown (033). */
  premiumWelcomedAt: timestamp("premium_welcomed_at", { withTimezone: true }),
  /** The highest level of each badge whose celebration was shown (035). */
  badgesCelebrated: jsonb("badges_celebrated").$type<Record<string, number>>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
});

export const portals = pgTable("portals", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().default(sql`app_user_id()`),
  name: text("name").notNull(),
  url: text("url"),
  category: text("category").notNull(),
  firstExplored: date("first_explored"),
  lastVisited: date("last_visited"),
  visits: integer("visits").notNull().default(0),
  jobsDiscovered: integer("jobs_discovered").notNull().default(0),
  isFavorite: boolean("is_favorite").notNull().default(false),
  isPreset: boolean("is_preset").notNull().default(false),
  notes: text("notes"),
  // Saved login details (migration 005). The encrypted password column is
  // deliberately left out of this schema so it is never selected by accident.
  loginEmail: text("login_email"),
  loginUsername: text("login_username"),
  signInMethod: text("sign_in_method"),
  // Sign-in page origin when it differs from the portal link (migration 019), for extension autofill.
  loginOrigin: text("login_origin"),
  // Watchlist (migration 014): the company's own job board, checked for new openings.
  ats: text("ats"),
  atsSlug: text("ats_slug"),
  isProduct: boolean("is_product").notNull().default(false),
  priority: integer("priority"),
  companyGroup: text("company_group"),
  lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
  // Why its site wasn't read in the last check (migration 027). Null when it was.
  checkError: text("check_error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Candidate profile (migration 008): one row per student, created on first save.
export const candidateProfiles = pgTable("candidate_profiles", {
  userId: uuid("user_id").primaryKey().default(sql`app_user_id()`),
  headline: text("headline"),
  currentTitle: text("current_title"),
  currentCompany: text("current_company"),
  experienceYears: numeric("experience_years", { mode: "number" }),
  currentCtcLpa: numeric("current_ctc_lpa", { mode: "number" }),
  expectedCtcLpa: numeric("expected_ctc_lpa", { mode: "number" }),
  noticeDays: integer("notice_days"),
  location: text("location"),
  preferredLocations: text("preferred_locations").array().notNull().default([]),
  workModes: text("work_modes").array().notNull().default([]),
  searchStatus: text("search_status").notNull().default("active"),
  skills: text("skills").array().notNull().default([]),
  about: text("about"),
  linkedinUrl: text("linkedin_url"),
  githubUrl: text("github_url"),
  portfolioUrl: text("portfolio_url"),
  resumeUrl: text("resume_url"),
  answers: jsonb("answers").$type<{ q: string; a: string }[]>().notNull().default([]),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const resumeVersions = pgTable("resume_versions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().default(sql`app_user_id()`),
  name: text("name").notNull(),
  focus: text("focus"),
  // Company resumes (migration 014); the files are in resume_files.
  company: text("company"),
  role: text("role"),
  overleafUrl: text("overleaf_url"),
  pdfSize: integer("pdf_size"),
  hasTex: boolean("has_tex").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const applications = pgTable("applications", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().default(sql`app_user_id()`),
  portalId: uuid("portal_id"),
  resumeVersionId: uuid("resume_version_id"),
  // The resume text that existed on the day of applying; set by a trigger (migration 023).
  resumeRevisionId: uuid("resume_revision_id"),
  company: text("company").notNull(),
  title: text("title").notNull(),
  roleCategory: text("role_category"),
  jobLevel: text("job_level"),
  description: text("description"),
  jobUrl: text("job_url"),
  companyWebsite: text("company_website"),
  location: text("location"),
  workMode: text("work_mode"),
  employmentType: text("employment_type"),
  experienceMin: numeric("experience_min", { mode: "number" }),
  experienceMax: numeric("experience_max", { mode: "number" }),
  salaryMinLpa: numeric("salary_min_lpa", { mode: "number" }),
  salaryMaxLpa: numeric("salary_max_lpa", { mode: "number" }),
  techStack: text("tech_stack").array().notNull().default([]),
  dateApplied: date("date_applied"),
  status: text("status").notNull().default("applied"),
  statusUpdatedAt: timestamp("status_updated_at", { withTimezone: true }).notNull().defaultNow(),
  recruiterName: text("recruiter_name"),
  recruiterEmail: text("recruiter_email"),
  recruiterLinkedin: text("recruiter_linkedin"),
  notes: text("notes"),
  nextFollowUp: date("next_follow_up"),
  createdVia: text("created_via"), // agent that logged it ("Claude"), migration 009
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const activities = pgTable("activities", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().default(sql`app_user_id()`),
  type: text("type").notNull(),
  title: text("title").notNull(),
  quantity: integer("quantity").notNull().default(1),
  durationMinutes: integer("duration_minutes"),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  applicationId: uuid("application_id"),
  portalId: uuid("portal_id"),
  isAuto: boolean("is_auto").notNull().default(false),
  interviewRoundId: uuid("interview_round_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const statusEvents = pgTable("status_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().default(sql`app_user_id()`),
  applicationId: uuid("application_id").notNull(),
  fromStatus: text("from_status"),
  toStatus: text("to_status").notNull(),
  changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
});

export const interviewRounds = pgTable("interview_rounds", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().default(sql`app_user_id()`),
  applicationId: uuid("application_id").notNull(),
  roundType: text("round_type").notNull(),
  title: text("title"),
  scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
  outcome: text("outcome").notNull().default("scheduled"),
  difficulty: integer("difficulty"),
  topics: text("topics").array().notNull().default([]),
  questions: text("questions"),
  performanceNotes: text("performance_notes"),
  feedback: text("feedback"),
  nextSteps: text("next_steps"),
  interviewerName: text("interviewer_name"),
  interviewerRole: text("interviewer_role"),
  interviewerLinkedin: text("interviewer_linkedin"),
  interviewerNotes: text("interviewer_notes"),
  questionLog: jsonb("question_log").$type<AskedQuestion[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const notificationStates = pgTable("notification_states", {
  userId: uuid("user_id").notNull().default(sql`app_user_id()`),
  key: text("key").notNull(),
  readAt: timestamp("read_at", { withTimezone: true }),
  dismissedAt: timestamp("dismissed_at", { withTimezone: true }),
  snoozedUntil: timestamp("snoozed_until", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type InterviewRound = typeof interviewRounds.$inferSelect;
export type Application = typeof applications.$inferSelect;
export type Portal = typeof portals.$inferSelect;
export type Activity = typeof activities.$inferSelect;
export type ResumeVersion = typeof resumeVersions.$inferSelect;

// AI agent access (migration 009): keys for the MCP connector and what agents did.
export const agentKeys = pgTable("agent_keys", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().default(sql`app_user_id()`),
  name: text("name").notNull(),
  prefix: text("prefix").notNull(),
  keyHash: text("key_hash").notNull(),
  scopes: text("scopes").array().notNull(),
  source: text("source").notNull().default("manual"),
  clientId: text("client_id"),
  refreshHash: text("refresh_hash"),
  refreshExpiresAt: timestamp("refresh_expires_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
});

export const agentEvents = pgTable("agent_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().default(sql`app_user_id()`),
  keyId: uuid("key_id"),
  agent: text("agent").notNull(),
  tool: text("tool").notNull(),
  summary: text("summary").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Sign-ins and account events, kept one year for security (migration 011). No FK: outlives the account.
export const accessLog = pgTable("access_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().default(sql`app_user_id()`),
  event: text("event").notNull(),
  ip: text("ip"),
  userAgent: text("user_agent"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Privacy requests and grievances from the form on /privacy (migration 011). Insert-only for the app.
export const privacyRequests = pgTable("privacy_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id"),
  name: text("name").notNull(),
  email: text("email").notNull(),
  kind: text("kind").notNull(),
  message: text("message").notNull(),
  status: text("status").notNull().default("open"),
  response: text("response"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  closedAt: timestamp("closed_at", { withTimezone: true }),
});

// The premium switch (migration 013): one row, changed only through admin_update_settings().
export const appSettings = pgTable("app_settings", {
  id: boolean("id").primaryKey(),
  paymentsEnabled: boolean("payments_enabled").notNull(),
  premiumFeatures: text("premium_features").array().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  updatedBy: uuid("updated_by"),
});

export const upgradeRequests = pgTable("upgrade_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().default(sql`app_user_id()`),
  feature: text("feature"),
  note: text("note"),
  status: text("status").notNull().default("open"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
});

// Roles found on watched companies' job boards (migration 014).
export const openings = pgTable("openings", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().default(sql`app_user_id()`),
  portalId: uuid("portal_id"),
  company: text("company").notNull(),
  title: text("title").notNull(),
  location: text("location"),
  url: text("url").notNull(),
  postedAt: timestamp("posted_at", { withTimezone: true }),
  firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
  status: text("status").notNull().default("new"),
  applicationId: uuid("application_id"),
  // Migration 022: the posting's text and what was read from it (src/lib/job-match.ts).
  description: text("description"),
  facts: jsonb("facts").$type<JobFacts>(),
  detailsCheckedAt: timestamp("details_checked_at", { withTimezone: true }),
  // When the company stopped listing it (migration 027). Null while it's open.
  closedAt: timestamp("closed_at", { withTimezone: true }),
  // Why it was dismissed, when the student said (migration 036).
  dismissReason: text("dismiss_reason").$type<DismissReason>(),
});

// Resume files: the PDF (bytea, read with SQL) and LaTeX source per resume version (migration 014).
export const resumeFiles = pgTable("resume_files", {
  resumeVersionId: uuid("resume_version_id").primaryKey(),
  userId: uuid("user_id").notNull().default(sql`app_user_id()`),
  texSource: text("tex_source"),
  // The version the PDF was made from (migration 023).
  pdfRevision: integer("pdf_revision"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Every saved text of a resume and why it changed (migration 023).
export const resumeRevisions = pgTable("resume_revisions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().default(sql`app_user_id()`),
  resumeVersionId: uuid("resume_version_id").notNull(),
  number: integer("number").notNull(),
  texSource: text("tex_source").notNull(),
  textHash: text("text_hash").generatedAlwaysAs(sql`md5(tex_source)`),
  source: text("source").notNull().default("upload"),
  reason: text("reason"),
  madeFor: text("made_for"),
  applicationId: uuid("application_id"),
  changes: jsonb("changes").$type<ChangeNote[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Edits a connected AI proposed, waiting for the student (migration 023).
export const resumeSuggestions = pgTable("resume_suggestions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().default(sql`app_user_id()`),
  resumeVersionId: uuid("resume_version_id").notNull(),
  applicationId: uuid("application_id"),
  madeFor: text("made_for"),
  beforeText: text("before_text").notNull(),
  afterText: text("after_text").notNull(),
  reason: text("reason").notNull(),
  evidence: jsonb("evidence").$type<Evidence[]>().notNull().default([]),
  proposedBy: text("proposed_by"),
  status: text("status").notNull().default("pending"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
});
