import { authed, json, readJson } from "@/lib/api";
import { NotificationActionSchema } from "@/lib/reminder-settings";
import { applyNotificationAction, getInbox } from "@/lib/reminders";

/** Current reminders (dismissed and snoozed ones are left out), newest state applied. */
export async function GET(req: Request) {
  return authed(req, async (userId) => json(await getInbox(userId)));
}

/** `{ action: "read" | "dismiss" | "snooze", keys }` or `{ action: "read_all" }`. Snooze lasts one day. */
export async function POST(req: Request) {
  return authed(req, async (userId) => {
    const parsed = NotificationActionSchema.safeParse(await readJson(req));
    if (!parsed.success) return json({ error: "Send { action: read | dismiss | snooze, keys: [...] } or { action: read_all }." }, 422);
    await applyNotificationAction(userId, parsed.data);
    return json({ ok: true });
  });
}
