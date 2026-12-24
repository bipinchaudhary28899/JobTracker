import { authed, json } from "@/lib/api";
import { featureAccess } from "@/lib/billing";
import { getAnalytics, getProfile, getShortlistReport, type Granularity, type Range } from "@/lib/data";

const RANGES: Range[] = ["30d", "90d", "6m", "1y", "all"];
const BYS: Granularity[] = ["day", "week", "month"];

/** The Analytics page's data. `?range=30d|90d|6m|1y|all&by=day|week|month`. Premium-gated like the web page. */
export async function GET(req: Request) {
  return authed(req, async (userId) => {
    const access = await featureAccess(userId, "analytics");
    if (!access.allowed) return json({ locked: true, access: { plan: access.plan, requested: access.requested } });
    const sp = new URL(req.url).searchParams;
    const range = RANGES.includes(sp.get("range") as Range) ? (sp.get("range") as Range) : "6m";
    const by = BYS.includes(sp.get("by") as Granularity) ? (sp.get("by") as Granularity) : range === "30d" ? "day" : range === "1y" || range === "all" ? "month" : "week";
    const [a, p, report] = await Promise.all([getAnalytics(userId, range, by), getProfile(userId), getShortlistReport(userId)]);
    return json({
      locked: false, ...a, ...report,
      goals: { applications: p.weeklyApplicationGoal, portals: p.weeklyPortalGoal, recruiter: p.weeklyRecruiterGoal, assessments: p.weeklyAssessmentGoal, prep: p.weeklyPrepGoal },
    });
  });
}
