import type { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth/session";
import { buildIcs } from "@/lib/calendar";

/** Upcoming interviews, assessments and follow-ups as an iCalendar file (Google / Apple Calendar import). */
export async function GET(req: NextRequest) {
  const { userId } = await requireUser();
  const base = process.env.APP_URL?.replace(/\/+$/, "") || req.nextUrl.origin;
  const { ics, today } = await buildIcs(userId, base);
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="jobtracker-${today}.ics"`,
      "Cache-Control": "no-store",
    },
  });
}
