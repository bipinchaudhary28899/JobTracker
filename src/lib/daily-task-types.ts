// Daily tasks (migration 020): shared between the Tasks screen and the server.

export const TASK_CADENCES = [
  { key: "daily", label: "Every day" },
  { key: "weekly", label: "Every week" },
  { key: "once", label: "Just once" },
] as const;

export type TaskCadence = (typeof TASK_CADENCES)[number]["key"];

export type DailyTask = {
  id: string;
  title: string;
  details: string | null;
  target: number;
  unit: string | null;
  cadence: TaskCadence;
  position: number;
  /** Done today (daily), this week so far (weekly) or ever (once). */
  progress: number;
  /** Done on the selected day only. */
  dayCount: number;
  dayNote: string | null;
  /** Days in a row (ending today, or yesterday if today isn't done yet) the daily target was met. */
  streak: number;
  /** The last 7 days, oldest first: how many done each day. */
  week: { day: string; count: number }[];
};

export type TasksPage = {
  today: string;
  tasks: DailyTask[];
  /** One-off tasks already finished, newest first (kept for the record). */
  doneOnce: { id: string; title: string; doneOn: string }[];
};

export const cadenceLabel = (c: string) => TASK_CADENCES.find((x) => x.key === c)?.label ?? c;

/** "5 comments", "1 post", or "Done" for a plain yes/no task. */
export function targetText(t: Pick<DailyTask, "target" | "unit" | "cadence">) {
  const per = t.cadence === "weekly" ? " a week" : t.cadence === "daily" ? " a day" : "";
  if (t.target === 1 && !t.unit) return t.cadence === "once" ? "One-off" : `Once${per}`;
  // "1 post a week", not "1 posts a week": drop a plain plural s when the target is one.
  const unit = t.unit && t.target === 1 && /[^s]s$/i.test(t.unit) ? t.unit.slice(0, -1) : t.unit;
  return `${t.target}${unit ? " " + unit : ""}${per}`;
}
