import "server-only";
import { sql } from "drizzle-orm";
import { withUser } from "@/db";
import { questionsText, type AskedQuestion, type QuestionResult, syncQuestions } from "@/lib/interview-questions";
import { analyseInterviews, type IntelRound } from "@/lib/interview-intel";
import { getTrack } from "@/lib/tracks";

/** Everything the Interviews screen shows: every round, newest first, and what they add up to. */
export async function getInterviews(userId: string) {
  return withUser(userId, async (tx) => {
    const [u] = (await tx.execute<{ track: string; timezone: string }>(sql`select track, timezone from users where id = app_user_id()`)).rows;
    const rounds = (await tx.execute<IntelRound>(sql`
      select r.id, r.application_id as "applicationId", a.company, a.title as role, r.round_type as "roundType", r.title,
             to_char(r.scheduled_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as at, r.outcome, r.difficulty, r.topics, r.questions,
             r.question_log as "questionLog", r.performance_notes as "performanceNotes", r.feedback, r.next_steps as "nextSteps",
             r.interviewer_name as "interviewerName", r.interviewer_role as "interviewerRole",
             r.interviewer_linkedin as "interviewerLinkedin", r.interviewer_notes as "interviewerNotes"
      from interview_rounds r join applications a on a.id = r.application_id
      order by coalesce(r.scheduled_at, r.created_at) desc, r.id`)).rows;
    const apps = (await tx.execute<{ id: string; company: string; title: string }>(sql`
      select id, company, title from applications order by status_updated_at desc, company limit 1000`)).rows;
    return { timezone: u.timezone, rounds, apps, report: analyseInterviews(rounds, getTrack(u.track).topics) };
  });
}

export class QuestionChanged extends Error {}

/** Sets the result or topic of one question. `question` must still be the one at `index`, or nothing changes. */
export async function updateQuestion(
  userId: string, roundId: string, index: number, question: string, patch: { result?: QuestionResult | null; topic?: string | null },
) {
  await withUser(userId, async (tx) => {
    const [r] = (await tx.execute<{ questions: string | null; question_log: AskedQuestion[] }>(sql`
      select questions, question_log from interview_rounds where id = ${roundId} for update`)).rows;
    const log = r && syncQuestions(r.questions, r.question_log);
    if (!log || log[index]?.question !== question) throw new QuestionChanged("This question was changed elsewhere. Reload the page.");
    log[index] = { ...log[index], ...patch };
    await tx.execute(sql`
      update interview_rounds set question_log = ${JSON.stringify(log)}::jsonb, questions = ${questionsText(log)} where id = ${roundId}`);
  });
}
