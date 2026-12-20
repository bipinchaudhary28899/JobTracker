import { authed, fromAction, json, readJson, toFormData } from "@/lib/api";
import { saveSettings } from "@/lib/actions";
import { getProfile } from "@/lib/data";

const pick = (p: Awaited<ReturnType<typeof getProfile>>) => ({
  name: p.name, email: p.email, timezone: p.timezone, track: p.track,
  weeklyActivityGoal: p.weeklyActivityGoal, monthlyActivityGoal: p.monthlyActivityGoal,
  weeklyApplicationGoal: p.weeklyApplicationGoal, weeklyPortalGoal: p.weeklyPortalGoal,
  weeklyRecruiterGoal: p.weeklyRecruiterGoal, weeklyAssessmentGoal: p.weeklyAssessmentGoal, weeklyPrepGoal: p.weeklyPrepGoal,
  counted: p.countedActivityTypes,
});

/** Settings › Profile and Goals (name, time zone, track, goals, which activity counts). */
export async function GET(req: Request) {
  return authed(req, async (userId) => json({ preferences: pick(await getProfile(userId)) }));
}

/** Any subset of the GET fields; the rest keep their saved values. */
export async function PATCH(req: Request) {
  return authed(req, async (userId) => {
    const body = await readJson(req);
    const merged: Record<string, unknown> = { ...pick(await getProfile(userId)), ...body };
    delete merged.email;
    return fromAction(await saveSettings(toFormData(merged)));
  });
}
