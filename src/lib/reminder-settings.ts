// Reminder preferences: one shape for the web form, the mobile API and backups. Client-safe.
import { z } from "zod";

export const REMINDER_KINDS = ["follow_up", "interview", "assessment", "no_response", "daily_goal", "contact", "referral"] as const;
export type ReminderKind = (typeof REMINDER_KINDS)[number];
export type ReminderGroup = "overdue" | "today" | "upcoming";

export const REMINDER_META: Record<ReminderKind, { label: string; color: string }> = {
  follow_up: { label: "Follow-up", color: "#22d3ee" },
  interview: { label: "Interview", color: "#FFB020" },
  assessment: { label: "Assessment", color: "#FFD166" },
  no_response: { label: "No response", color: "#8CC4FF" },
  daily_goal: { label: "Daily goal", color: "#2BFF88" },
  contact: { label: "Contact", color: "#C792EA" },
  referral: { label: "Referral", color: "#2BFF88" },
};

export const ReminderSettingsSchema = z.object({
  followUps: z.boolean(),
  interviews: z.boolean(),
  assessments: z.boolean(),
  noResponse: z.boolean(),
  noResponseDays: z.number().int().min(1).max(180),
  dailyGoal: z.boolean(),
  dailyGoalCount: z.number().int().min(1).max(100),
  dailyReminderTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM (24-hour)."),
  defaultFollowUpDays: z.number().int().min(0).max(90),
});

export type ReminderSettings = z.infer<typeof ReminderSettingsSchema>;

export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = {
  followUps: true,
  interviews: true,
  assessments: true,
  noResponse: true,
  noResponseDays: 14,
  dailyGoal: true,
  dailyGoalCount: 3,
  dailyReminderTime: "19:00",
  defaultFollowUpDays: 7,
};

type ReminderColumns = {
  remindFollowUps: boolean; remindInterviews: boolean; remindAssessments: boolean; remindNoResponse: boolean;
  noResponseDays: number; remindDailyGoal: boolean; dailyGoal: number; dailyReminderTime: string; defaultFollowUpDays: number;
};

/** Users-table row → settings shape. */
export function reminderSettingsOf(u: ReminderColumns): ReminderSettings {
  return {
    followUps: u.remindFollowUps,
    interviews: u.remindInterviews,
    assessments: u.remindAssessments,
    noResponse: u.remindNoResponse,
    noResponseDays: u.noResponseDays,
    dailyGoal: u.remindDailyGoal,
    dailyGoalCount: u.dailyGoal,
    dailyReminderTime: u.dailyReminderTime,
    defaultFollowUpDays: u.defaultFollowUpDays,
  };
}

/** Settings shape → users-table columns (only the keys present). */
export function reminderColumns(s: Partial<ReminderSettings>): Partial<ReminderColumns> {
  const c: Partial<ReminderColumns> = {};
  if (s.followUps !== undefined) c.remindFollowUps = s.followUps;
  if (s.interviews !== undefined) c.remindInterviews = s.interviews;
  if (s.assessments !== undefined) c.remindAssessments = s.assessments;
  if (s.noResponse !== undefined) c.remindNoResponse = s.noResponse;
  if (s.noResponseDays !== undefined) c.noResponseDays = s.noResponseDays;
  if (s.dailyGoal !== undefined) c.remindDailyGoal = s.dailyGoal;
  if (s.dailyGoalCount !== undefined) c.dailyGoal = s.dailyGoalCount;
  if (s.dailyReminderTime !== undefined) c.dailyReminderTime = s.dailyReminderTime;
  if (s.defaultFollowUpDays !== undefined) c.defaultFollowUpDays = s.defaultFollowUpDays;
  return c;
}

export const NotificationActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.enum(["read", "dismiss", "snooze"]),
    keys: z.array(z.string().min(1).max(200).regex(/^[a-z_]+:[A-Za-z0-9:._-]+$/)).min(1).max(500),
  }),
  z.object({ action: z.literal("read_all") }),
  // "Mark No Response": closes the quiet applications behind these no_response reminders.
  z.object({
    action: z.literal("close_quiet"),
    keys: z.array(z.string().regex(/^no_response:[0-9a-f-]{36}:[0-9-]+$/)).min(1).max(200),
  }),
]);
export type NotificationAction = z.infer<typeof NotificationActionSchema>;
