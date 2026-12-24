import { authed, json } from "@/lib/api";
import { getInterviews } from "@/lib/interviews";

/** The Interviews page's data: every round, and the report on topics, questions and weak areas. */
export async function GET(req: Request) {
  return authed(req, async (userId) => {
    const { timezone, rounds, report } = await getInterviews(userId);
    return json({ timezone, rounds, report });
  });
}
