import { authed, json } from "@/lib/api";
import { getDayActivities } from "@/lib/data";

export async function GET(req: Request, { params }: { params: Promise<{ date: string }> }) {
  const { date } = await params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return json({ error: "Use YYYY-MM-DD" }, 422);
  return authed(req, async (userId) => json({ activities: await getDayActivities(userId, date) }));
}
