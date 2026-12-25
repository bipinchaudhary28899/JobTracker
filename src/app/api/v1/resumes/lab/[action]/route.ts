import { authed, json, readJson } from "@/lib/api";
import {
  checkJobAction, compareVersionsAction, dismissSuggestionAction, previewEditsAction, recordResumeSentAction, restoreVersionAction, saveEditsAction, versionSourceAction,
  type Result,
} from "@/lib/resume-lab-actions";

// What the Resumes page can do, by name. Each action checks its own input, so the bodies are passed on as they are.
const ACTIONS: Record<string, (body: never) => Promise<Result<unknown>>> = {
  /** `{ resumeId | null, jobText?, applicationId? }`: how well a resume covers a job, and what to change. */
  match: checkJobAction,
  /** `{ resumeId, number, picks, pendingIds, jobText?, applicationId? }`: what those suggestions change. Saves nothing. */
  preview: previewEditsAction,
  /** The same, plus `company?` to save it as a new resume for that company. */
  save: saveEditsAction,
  dismiss: (b: { id: string }) => dismissSuggestionAction(b.id),
  /** `{ from: { resumeId, number? }, to: { resumeId, number? } }` */
  compare: (b: { from: { resumeId: string }; to: { resumeId: string } }) => compareVersionsAction(b.from, b.to),
  /** `{ resumeId, number? }`: that version's LaTeX. */
  source: versionSourceAction,
  restore: (b: { resumeId: string; number: number }) => restoreVersionAction(b.resumeId, b.number),
  /** `{ applicationId, resumeId | null }`: which resume went with an application. */
  sent: (b: { applicationId: string; resumeId: string | null }) => recordResumeSentAction(b.applicationId, b.resumeId),
};

export async function POST(req: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  return authed(req, async () => {
    if (!Object.hasOwn(ACTIONS, action)) return json({ error: "Not found" }, 404);
    const r = await ACTIONS[action]((await readJson(req)) as never);
    return r.ok ? json({ ok: true, data: r.data ?? null }) : json(r, 400);
  });
}
