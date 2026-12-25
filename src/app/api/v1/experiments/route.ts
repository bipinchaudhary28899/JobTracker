import { authed, fromAction, readJson } from "@/lib/api";
import { createExperimentAction } from "@/lib/experiments-actions";

/** Starts an experiment: `{ name, target, groups: [{ label, details }] }`. Results come with GET /analytics. */
export async function POST(req: Request) {
  return authed(req, async () => fromAction(await createExperimentAction(await readJson(req))));
}
