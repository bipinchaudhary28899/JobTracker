import { authed, json } from "@/lib/api";
import { getDashboard } from "@/lib/data";

export async function GET(req: Request) {
  return authed(req, async (userId) => {
    const y = Number(new URL(req.url).searchParams.get("year"));
    const year = Number.isInteger(y) && y > 2000 && y < 2100 ? y : new Date().getFullYear();
    const d = await getDashboard(userId, year);
    return json({
      today: d.today, year: d.year, years: d.years, heatmap: d.heatmap, streaks: d.streaks, metrics: d.metrics,
      week: d.week, month: d.month, weekly: d.weekly, recent: d.recent, followUps: d.followUps, pipeline: d.pipeline,
      goals: {
        weeklyActivity: d.profile.weeklyActivityGoal, monthlyActivity: d.profile.monthlyActivityGoal,
        applications: d.profile.weeklyApplicationGoal, portals: d.profile.weeklyPortalGoal,
        recruiter: d.profile.weeklyRecruiterGoal, assessments: d.profile.weeklyAssessmentGoal, prep: d.profile.weeklyPrepGoal,
      },
      user: { name: d.profile.name, track: d.profile.track },
    });
  });
}
