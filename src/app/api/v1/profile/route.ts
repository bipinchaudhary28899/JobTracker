import { z } from "zod";
import { authed, json, readJson } from "@/lib/api";
import { ProfilePatchSchema } from "@/lib/candidate-profile";
import { getProfileOverview, updateCandidateProfile } from "@/lib/profile";

/** The candidate profile with account details and job-search stats. */
export async function GET(req: Request) {
  return authed(req, async (userId) => json(await getProfileOverview(userId)));
}

/** `{ profile: { ...any subset }, name? }` (or the subset itself) → the full overview. */
export async function PATCH(req: Request) {
  return authed(req, async (userId) => {
    const body = await readJson(req);
    const input = body.profile && typeof body.profile === "object"
      ? { ...body.profile, ...(typeof body.name === "string" ? { name: body.name } : {}) }
      : body;
    const parsed = ProfilePatchSchema.safeParse(input);
    if (!parsed.success)
      return json({ error: "Please fix the highlighted fields.", fieldErrors: z.flattenError(parsed.error).fieldErrors }, 422);
    await updateCandidateProfile(userId, parsed.data);
    return json(await getProfileOverview(userId));
  });
}
