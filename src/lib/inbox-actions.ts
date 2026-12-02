"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/lib/actions";
import { requireUser } from "@/lib/auth/session";
import { lockedMessage } from "@/lib/billing";
import { importApplications, type ImportResult } from "@/lib/importer";
import type { ColumnMapping } from "@/lib/import-map";
import { NotificationActionSchema, ReminderSettingsSchema } from "@/lib/reminder-settings";
import { applyNotificationAction, updateReminderSettings } from "@/lib/reminders";

// Server actions for Phase 3: notification state, reminder settings and CSV import.

const refresh = () => revalidatePath("/", "layout");

export async function updateNotifications(action: string, keys: string[] = []): Promise<ActionResult> {
  const { userId } = await requireUser();
  const parsed = NotificationActionSchema.safeParse(action === "read_all" ? { action } : { action, keys });
  if (!parsed.success) return { ok: false, error: "Invalid notification action." };
  try {
    await applyNotificationAction(userId, parsed.data);
    refresh();
    return { ok: true };
  } catch (err) {
    console.error(err);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

export async function saveReminderSettings(formData: FormData): Promise<ActionResult> {
  const { userId } = await requireUser();
  const on = (k: string) => formData.get(k) === "on" || formData.get(k) === "true";
  const parsed = ReminderSettingsSchema.safeParse({
    followUps: on("followUps"),
    interviews: on("interviews"),
    assessments: on("assessments"),
    noResponse: on("noResponse"),
    noResponseDays: Number(formData.get("noResponseDays")),
    dailyGoal: on("dailyGoal"),
    dailyGoalCount: Number(formData.get("dailyGoalCount")),
    dailyReminderTime: String(formData.get("dailyReminderTime") ?? ""),
    defaultFollowUpDays: Number(formData.get("defaultFollowUpDays")),
  });
  if (!parsed.success)
    return { ok: false, error: "Please fix the highlighted fields.", fieldErrors: z.flattenError(parsed.error).fieldErrors as Record<string, string[]> };
  try {
    await updateReminderSettings(userId, parsed.data);
    refresh();
    return { ok: true };
  } catch (err) {
    console.error(err);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

const MappingSchema = z.record(z.string(), z.string().max(300));

/** Imports applications from CSV text using the column mapping chosen in the dialog. */
export async function importApplicationsCsv(csv: string, mapping: ColumnMapping): Promise<ImportResult> {
  const { userId } = await requireUser();
  if (typeof csv !== "string" || csv.length > 1_000_000) return { ok: false, error: "The file is too large (1 MB max). Split it and import in parts." };
  const m = MappingSchema.safeParse(mapping);
  if (!m.success) return { ok: false, error: "Invalid column mapping." };
  const locked = await lockedMessage(userId, "csv_import");
  if (locked) return { ok: false, error: locked };
  try {
    const res = await importApplications(userId, csv, m.data as ColumnMapping);
    if (res.ok && res.imported) refresh();
    return res;
  } catch (err) {
    console.error(err);
    return { ok: false, error: "The import failed and nothing was saved. Check the file and try again." };
  }
}
