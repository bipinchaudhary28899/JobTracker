import { authed, fromAction, json, readJson } from "@/lib/api";
import { deleteExperimentAction, endExperimentAction, reopenExperimentAction } from "@/lib/experiments-actions";

type Ctx = { params: Promise<{ id: string }> };

/** Ends an experiment (`{ status: "ended", conclusion? }`) or runs it again (`{ status: "running" }`). */
export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  return authed(req, async () => {
    const { status, conclusion } = await readJson(req);
    if (status === "ended") return fromAction(await endExperimentAction(id, typeof conclusion === "string" ? conclusion : ""));
    if (status === "running") return fromAction(await reopenExperimentAction(id));
    return json({ error: "Send status as ended or running." }, 400);
  });
}

/** Deletes the experiment and its groups. The applications in it stay. */
export async function DELETE(req: Request, { params }: Ctx) {
  const { id } = await params;
  return authed(req, async () => fromAction(await deleteExperimentAction(id)));
}
