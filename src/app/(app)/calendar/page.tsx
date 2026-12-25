import type { Metadata } from "next";
import { CalendarView } from "@/components/calendar-view";
import { requireUser } from "@/lib/auth/session";
import { getCalendar } from "@/lib/calendar";
import { getProfile } from "@/lib/data";

export const metadata: Metadata = { title: "Calendar" };

// Per-student data: render on request.
export const instant = false;

const iso = (d: Date) => d.toISOString().slice(0, 10);

export default async function CalendarPage({ searchParams }: PageProps<"/calendar">) {
  const { userId } = await requireUser();
  const sp = await searchParams;
  const profile = await getProfile(userId);
  const requested = typeof sp.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.month) ? sp.month : null;
  const month = requested ?? profile.today.slice(0, 7);
  const [y, m] = month.split("-").map(Number);

  // Full weeks (Monday first) around the month.
  const first = new Date(Date.UTC(y, m - 1, 1));
  const last = new Date(Date.UTC(y, m, 0));
  const gridStart = new Date(first);
  gridStart.setUTCDate(first.getUTCDate() - ((first.getUTCDay() + 6) % 7));
  const gridEnd = new Date(last);
  gridEnd.setUTCDate(last.getUTCDate() + (6 - ((last.getUTCDay() + 6) % 7)));

  const data = await getCalendar(userId, iso(gridStart), iso(gridEnd));
  const day = typeof sp.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.day) && sp.day.startsWith(month) ? sp.day : null;
  return (
    <CalendarView
      key={month}
      month={month}
      gridStart={iso(gridStart)}
      gridEnd={iso(gridEnd)}
      events={data.events}
      appliedByDay={data.appliedByDay}
      today={data.today}
      timezone={data.timezone}
      initialDay={day ?? (data.today.startsWith(month) ? data.today : `${month}-01`)}
    />
  );
}
