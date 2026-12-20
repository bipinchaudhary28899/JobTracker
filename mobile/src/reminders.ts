// Phone reminders: local notifications scheduled on the device from the server's
// reminder settings and calendar. Nothing is pushed from a server; the schedule is
// rebuilt whenever the app opens or reminder settings change. Opt-in only.
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { api, type CalendarEvent, type ReminderSettings } from "./api";
import { parseTs } from "./theme";

const OPT_IN_KEY = "jt_phone_reminders";
const CHANNEL = "reminders";
const MAX_SCHEDULED = 40;

export function configureNotifications() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
  if (Platform.OS === "android") {
    Notifications.setNotificationChannelAsync(CHANNEL, {
      name: "Reminders",
      description: "Follow-ups, interviews and your daily goal",
      importance: Notifications.AndroidImportance.DEFAULT,
      lightColor: "#2BFF88",
    }).catch(() => {});
  }
}

export async function phoneRemindersEnabled() {
  return (await SecureStore.getItemAsync(OPT_IN_KEY).catch(() => null)) === "1";
}

/** Asks for notification permission (Android 13+ shows the system prompt). */
export async function enablePhoneReminders() {
  const current = await Notifications.getPermissionsAsync();
  let granted = current.granted;
  if (!granted && current.canAskAgain) granted = (await Notifications.requestPermissionsAsync()).granted;
  if (!granted) return false;
  await SecureStore.setItemAsync(OPT_IN_KEY, "1");
  return true;
}

export async function disablePhoneReminders() {
  await SecureStore.deleteItemAsync(OPT_IN_KEY).catch(() => {});
  await cancelAllReminders();
}

export async function cancelAllReminders() {
  await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});
}

const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** Rebuilds the local schedule. Safe to call often; does nothing unless opted in. */
export async function syncReminders() {
  if (!(await phoneRemindersEnabled())) return 0;
  const perm = await Notifications.getPermissionsAsync();
  if (!perm.granted) return 0;

  const [{ reminders: r }, cal] = await Promise.all([
    api<{ reminders: ReminderSettings }>("/settings"),
    api<{ events: CalendarEvent[] }>(`/calendar?from=${ymd(new Date())}&to=${ymd(new Date(Date.now() + 14 * 86_400_000))}`),
  ]);

  await cancelAllReminders();
  let n = 0;
  const now = Date.now();
  const schedule = async (title: string, body: string, date: Date, applicationId: string | null) => {
    if (n >= MAX_SCHEDULED || date.getTime() <= now + 60_000) return;
    await Notifications.scheduleNotificationAsync({
      content: { title, body, data: applicationId ? { applicationId } : {} },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: CHANNEL },
    });
    n++;
  };

  if (r.dailyGoal) {
    const [h, m] = (r.dailyReminderTime || "19:00").split(":").map(Number);
    await Notifications.scheduleNotificationAsync({
      content: {
        title: "Keep your streak going",
        body: `Log ${r.dailyGoalCount} job-search step${r.dailyGoalCount === 1 ? "" : "s"} today. One application can change everything.`,
        data: { screen: "Home" },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: h || 19, minute: m || 0, channelId: CHANNEL },
    });
    n++;
  }

  for (const e of cal.events) {
    if (e.kind === "interview" && r.interviews && e.at) {
      const at = parseTs(e.at);
      await schedule(`Interview in 1 hour: ${e.title}`, e.subtitle ?? "Good luck, you've got this.", new Date(at.getTime() - 60 * 60_000), e.applicationId);
      await schedule(`Interview tomorrow: ${e.title}`, e.subtitle ?? "Time for a final prep session.", new Date(at.getTime() - 24 * 60 * 60_000), e.applicationId);
    } else if (e.kind === "assessment" && r.assessments) {
      const at = e.at ? new Date(parseTs(e.at).getTime() - 2 * 60 * 60_000) : new Date(`${e.date}T09:00:00`);
      await schedule(`Assessment: ${e.title}`, e.subtitle ?? "Don't forget your online assessment.", at, e.applicationId);
    } else if (e.kind === "follow_up" && r.followUps) {
      await schedule(`Follow up with ${e.title}`, e.subtitle ?? "A short, polite nudge keeps you on their radar.", new Date(`${e.date}T09:30:00`), e.applicationId);
    }
  }
  return n;
}
