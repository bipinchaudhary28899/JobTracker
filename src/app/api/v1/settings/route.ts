import { z } from "zod";
import { authed, json, readJson } from "@/lib/api";
import { ReminderSettingsSchema } from "@/lib/reminder-settings";
import { getReminderSettings, updateReminderSettings } from "@/lib/reminders";

export async function GET(req: Request) {
  return authed(req, async (userId) => json({ reminders: await getReminderSettings(userId) }));
}

/** `{ reminders: { ...any subset } }` → the full settings. */
export async function PATCH(req: Request) {
  return authed(req, async (userId) => {
    const body = await readJson(req);
    const input = body.reminders && typeof body.reminders === "object" ? body.reminders : body;
    const parsed = ReminderSettingsSchema.partial().strict().safeParse(input);
    if (!parsed.success)
      return json({ error: "Please fix the highlighted fields.", fieldErrors: z.flattenError(parsed.error).fieldErrors }, 422);
    return json({ reminders: await updateReminderSettings(userId, parsed.data) });
  });
}
