import { authed, json } from "@/lib/api";
import { syncQuestions } from "@/lib/interview-questions";
import { getInterviews } from "@/lib/interviews";

/** The Interviews page's data: every round, the applications a round can belong to, and the report on topics, questions and weak areas. */
export async function GET(req: Request) {
  return authed(req, async (userId) => {
    const { timezone, rounds, apps, report } = await getInterviews(userId);
    // The phone app has no copy of the text parser: send the questions already split.
    return json({ timezone, apps, report, rounds: rounds.map((r) => ({ ...r, questionLog: syncQuestions(r.questions, r.questionLog) })) });
  });
}
