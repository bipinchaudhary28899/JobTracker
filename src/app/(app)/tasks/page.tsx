import { DailyTasksView } from "@/components/daily-tasks-view";
import { requireUser } from "@/lib/auth/session";
import { listTasks } from "@/lib/daily-tasks";

// Per-student data: render on request.
export const instant = false;

export const metadata = { title: "Daily tasks" };

export default async function TasksPage({ searchParams }: PageProps<"/tasks">) {
  const { userId } = await requireUser();
  const sp = await searchParams;
  const asked = typeof sp.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.day) ? sp.day : undefined;
  let data = await listTasks(userId, asked);
  // A day after the student's today shows today instead.
  if (asked && asked > data.today) data = await listTasks(userId);
  const day = asked && asked <= data.today ? asked : data.today;
  return <DailyTasksView key={day} data={data} day={day} />;
}
