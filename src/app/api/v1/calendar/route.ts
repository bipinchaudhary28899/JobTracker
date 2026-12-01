import { authed, json } from "@/lib/api";
import { getCalendar, MAX_CALENDAR_DAYS } from "@/lib/calendar";
import { getProfile } from "@/lib/data";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const valid = (d: string) => DAY.test(d) && !Number.isNaN(Date.parse(d + "T00:00:00Z"));

/** Events between `from` and `to` (YYYY-MM-DD, inclusive). Defaults to the student's current month. */
export async function GET(req: Request) {
  return authed(req, async (userId) => {
    const sp = new URL(req.url).searchParams;
    let from = sp.get("from");
    let to = sp.get("to");
    if (!from || !to) {
      const [y, m] = (await getProfile(userId)).today.split("-").map(Number);
      from ??= new Date(Date.UTC(y, m - 1, 1)).toISOString().slice(0, 10);
      to ??= new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    }
    if (!valid(from) || !valid(to)) return json({ error: "Use from=YYYY-MM-DD&to=YYYY-MM-DD" }, 422);
    const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
    if (days < 0) return json({ error: "`to` must be on or after `from`." }, 422);
    if (days > MAX_CALENDAR_DAYS) return json({ error: `Ask for at most ${MAX_CALENDAR_DAYS} days at a time.` }, 422);
    const { events } = await getCalendar(userId, from, to);
    return json({ events });
  });
}
