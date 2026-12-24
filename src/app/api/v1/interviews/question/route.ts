import { authed, fromAction, readJson } from "@/lib/api";
import { updateQuestionAction } from "@/lib/interview-actions";

/** Rates one question or changes its topic: {roundId, index, question, result?, topic?}. */
export async function PATCH(req: Request) {
  return authed(req, async () => {
    const { roundId, index, question, ...patch } = await readJson(req);
    return fromAction(await updateQuestionAction(String(roundId), Number(index), String(question), patch));
  });
}
