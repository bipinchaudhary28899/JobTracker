import { AnalyticsCharts } from "@/components/analytics-charts";
import { requireUser } from "@/lib/auth/session";
import { getAnalytics, listPortals } from "@/lib/data";

// Per-student data: render on request.
export const instant = false;

export default async function AnalyticsPage() {
  const { userId } = await requireUser();
  const [a, portals] = await Promise.all([getAnalytics(userId), listPortals(userId)]);
  const platforms = portals
    .filter((p) => p.applications > 0 || p.jobs_discovered > 0)
    .map((p) => ({
      name: p.name, discovered: p.jobs_discovered, applications: p.applications, callbacks: p.callbacks,
      interviews: p.interviews, offers: p.offers,
      rate: p.applications ? Math.round((p.callbacks / p.applications) * 1000) / 10 : 0,
    }))
    .sort((x, y) => y.applications - x.applications);
  return <AnalyticsCharts {...a} platforms={platforms} />;
}
