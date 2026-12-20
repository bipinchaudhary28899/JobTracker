import "server-only";
import { sql } from "drizzle-orm";
import { withUser } from "@/db";
import { statusMeta } from "@/lib/constants";
import { roundMeta } from "@/lib/tracks";

// "What's due" for the AI connector (list_upcoming): interview rounds and assessments, follow-ups
// (applications and contacts), and applications that went quiet. Worked out from the data, like
// the inbox, but with the details an assistant needs (ids, notes from earlier rounds, dates).

const CLOSED = ["rejected", "withdrawn", "no_response", "offer"];
const list = (items: readonly string[]) => sql.join(items.map((i) => sql`${i}`), sql`, `);

export async function upcoming(userId: string, days: number) {
  return withUser(userId, async (tx) => {
    const [u] = (await tx.execute<{ tz: string; today: string; quiet: number }>(sql`
      select timezone tz, to_char((now() at time zone timezone)::date, 'YYYY-MM-DD') today, no_response_days quiet
      from users where id = app_user_id()`)).rows;

    // Rounds still to happen (or that happened in the last 3 days without an outcome).
    const rounds = (await tx.execute<{
      id: string; application_id: string; company: string; title: string; round_type: string; round_title: string | null;
      at: string | null; past: boolean | null; topics: string[]; questions: string | null; next_steps: string | null;
    }>(sql`
      select r.id, r.application_id, a.company, a.title, r.round_type, r.title round_title,
        to_char(r.scheduled_at at time zone ${u.tz}, 'YYYY-MM-DD"T"HH24:MI') at, r.scheduled_at <= now() past, r.topics, r.questions, r.next_steps
      from interview_rounds r join applications a on a.id = r.application_id
      where r.outcome = 'scheduled' and a.status not in (${list(CLOSED)})
        and (r.scheduled_at is null or r.scheduled_at between now() - interval '3 days' and now() + make_interval(days => ${days}))
      order by r.scheduled_at nulls last limit 50`)).rows;

    const followUps = (await tx.execute<{ id: string; company: string; title: string; status: string; d: string }>(sql`
      select id, company, title, status, to_char(next_follow_up, 'YYYY-MM-DD') d from applications
      where next_follow_up is not null and next_follow_up <= ${u.today}::date + ${days}::int
        and status not in (${list(CLOSED)})
      order by next_follow_up limit 50`)).rows;

    const contacts = (await tx.execute<{ id: string; name: string; company: string | null; referral_status: string; d: string }>(sql`
      select id, name, company, referral_status, to_char(next_follow_up, 'YYYY-MM-DD') d from contacts
      where next_follow_up is not null and next_follow_up <= ${u.today}::date + ${days}::int
        and referral_status not in ('referred', 'declined')
      order by next_follow_up limit 50`)).rows;

    // Applied (or resume viewed) with no change for the user's "no response" days. After twice that,
    // it's time to mark it No Response so the pipeline and response rate stay honest.
    const quiet = (await tx.execute<{ id: string; company: string; title: string; status: string; since: string; days: number }>(sql`
      select id, company, title, status, to_char((status_updated_at at time zone ${u.tz})::date, 'YYYY-MM-DD') since,
        ((now() at time zone ${u.tz})::date - (status_updated_at at time zone ${u.tz})::date)::int days
      from applications
      where status in ('applied', 'resume_viewed')
        and status_updated_at <= now() - make_interval(days => ${u.quiet})
      order by status_updated_at limit 100`)).rows;

    return {
      today: u.today,
      timezone: u.tz,
      interviewRounds: rounds.map((r) => ({
        roundId: r.id, applicationId: r.application_id, company: r.company, role: r.title,
        round: r.round_title?.trim() || roundMeta(r.round_type).label, roundType: r.round_type,
        isAssessment: roundMeta(r.round_type).category === "assessment",
        scheduledAt: r.at, past: !!r.past,
        topics: r.topics, questions: r.questions, nextSteps: r.next_steps,
      })),
      followUps: followUps.map((f) => ({ applicationId: f.id, company: f.company, role: f.title, status: statusMeta(f.status).label, due: f.d, overdue: f.d < u.today })),
      contactFollowUps: contacts.map((c) => ({ contactId: c.id, name: c.name, company: c.company, referralStatus: c.referral_status, due: c.d, overdue: c.d < u.today })),
      quietApplications: quiet.map((q) => ({
        applicationId: q.id, company: q.company, role: q.title, status: statusMeta(q.status).label, unchangedSince: q.since, days: q.days,
        suggestion: q.days >= u.quiet * 2 ? "mark_no_response" : "follow_up",
      })),
      quietAfterDays: u.quiet,
    };
  });
}
