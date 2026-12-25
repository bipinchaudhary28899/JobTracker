import { DailyTasksView } from "@/components/daily-tasks-view";
import { requireUser } from "@/lib/auth/session";
import { tasksFor } from "@/lib/daily-tasks";

// Per-student data: render on request.
export const instant = false;

export const metadata = { title: "Daily tasks" };

export default async function TasksPage({ searchParams }: PageProps<"/tasks">) {
  const { userId } = await requireUser();
  const sp = await searchParams;
  const { day, ...data } = await tasksFor(userId, typeof sp.day === "string" ? sp.day : null);
  return <DailyTasksView key={day} data={data} day={day} />;
}
