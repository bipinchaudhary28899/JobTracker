import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

// Mirrors db/migrations/*.sql (the SQL files are the source of truth, they
// also define row-level security, triggers and the auth functions).

export const users = pgTable("users", {
  id: uuid("id").primaryKey(),
  email: text("email").notNull(),
  name: text("name").notNull(),
  avatarUrl: text("avatar_url"),
  timezone: text("timezone").notNull(),
  weeklyActivityGoal: integer("weekly_activity_goal").notNull(),
  monthlyActivityGoal: integer("monthly_activity_goal").notNull(),
  weeklyApplicationGoal: integer("weekly_application_goal").notNull(),
  countedActivityTypes: text("counted_activity_types").array().notNull(),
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
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const resumeVersions = pgTable("resume_versions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().default(sql`app_user_id()`),
  name: text("name").notNull(),
  focus: text("focus"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const applications = pgTable("applications", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().default(sql`app_user_id()`),
  portalId: uuid("portal_id"),
  resumeVersionId: uuid("resume_version_id"),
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

export type Application = typeof applications.$inferSelect;
export type Portal = typeof portals.$inferSelect;
export type Activity = typeof activities.$inferSelect;
export type ResumeVersion = typeof resumeVersions.$inferSelect;
