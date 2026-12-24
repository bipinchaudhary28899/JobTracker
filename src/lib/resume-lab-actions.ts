"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import {
  MAX_JOB_TEXT, checkResumeAgainstJob, compareVersions, dismissSuggestion, previewEdits, recordResumeSent, restoreVersion, saveEdits, versionSource,
  type JobCheck, type VersionDiff,
} from "@/lib/resume-lab";
import type { ResumeDiff } from "@/lib/resume-diff";

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };

const id = z.uuid("Something is missing. Reload the page and try again.");
const Job = z.object({ resumeId: id.nullable(), jobText: z.string().max(MAX_JOB_TEXT, "That's longer than a job description. Paste only the posting.").optional(), applicationId: id.nullish() });
const Plan = Job.extend({ resumeId: id, picks: z.array(z.string().max(500)).max(50), pendingIds: z.array(id).max(50), number: z.number().int().min(1) });
const Ref = z.object({ resumeId: id, number: z.number().int().min(1).optional() });

async function run<T>(fn: (userId: string) => Promise<T>, changed = false): Promise<Result<T>> {
  const { userId } = await requireUser();
  try {
    const data = await fn(userId);
    if (changed) { revalidatePath("/resumes"); revalidatePath("/profile"); }
    return { ok: true, data };
  } catch (err) {
    if (err instanceof z.ZodError) return { ok: false, error: err.issues[0]?.message ?? "Check the fields." };
    // Our own messages are plain Errors; database errors carry a cause or a code.
    if (err instanceof Error && !err.cause && !("code" in err) && err.message.length < 300) return { ok: false, error: err.message };
    console.error(err);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

export const checkJobAction = async (input: z.input<typeof Job> & { keepDescription?: boolean }): Promise<Result<JobCheck>> =>
  run((u) => checkResumeAgainstJob(u, { ...Job.parse(input), keepDescription: input.keepDescription === true }));
export const previewEditsAction = async (input: z.input<typeof Plan>): Promise<Result<ResumeDiff>> => run((u) => previewEdits(u, Plan.parse(input)));
export const saveEditsAction = async (input: z.input<typeof Plan> & { company?: string | null }): Promise<Result<{ id: string; name: string; number: number }>> =>
  run((u) => saveEdits(u, { ...Plan.parse(input), company: z.string().max(200).nullish().parse(input.company) }), true);
export const dismissSuggestionAction = async (suggestion: string): Promise<Result<void>> => run((u) => dismissSuggestion(u, id.parse(suggestion)), true);
export const compareVersionsAction = async (from: z.input<typeof Ref>, to: z.input<typeof Ref>): Promise<Result<VersionDiff>> => run((u) => compareVersions(u, Ref.parse(from), Ref.parse(to)));
export const versionSourceAction = async (ref: z.input<typeof Ref>): Promise<Result<string>> => run((u) => versionSource(u, Ref.parse(ref)));
export const restoreVersionAction = async (resumeId: string, number: number): Promise<Result<{ number: number; added: boolean }>> =>
  run((u) => restoreVersion(u, { resumeId: id.parse(resumeId), number: z.number().int().min(1).parse(number) }), true);
export const recordResumeSentAction = async (applicationId: string, resumeId: string | null): Promise<Result<void>> =>
  run((u) => recordResumeSent(u, id.parse(applicationId), id.nullable().parse(resumeId)), true);
