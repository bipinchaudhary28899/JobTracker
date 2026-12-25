import type { Metadata } from "next";
import { AnalyticsCharts } from "@/components/analytics-charts";
import { ConversionReportCard } from "@/components/conversion-report";
import { Experiments } from "@/components/experiments-view";
import { PlatformReportCard } from "@/components/platform-report";
import { PremiumGate } from "@/components/premium";
import { RejectionReportCard } from "@/components/rejection-report";
import { ShortlistReportCard } from "@/components/shortlist-report";
import { featureAccess } from "@/lib/billing";
import { featureInfo } from "@/lib/features";
import { requireUser } from "@/lib/auth/session";
import { getAnalytics, getProfile, getShortlistReport, listPortals, type Granularity, type Range } from "@/lib/data";

export const metadata: Metadata = { title: "Analytics" };

// Per-student data: render on request.
export const instant = false;

const RANGES: Range[] = ["30d", "90d", "6m", "1y", "all"];
const BYS: Granularity[] = ["day", "week", "month"];

export default async function AnalyticsPage({ searchParams }: PageProps<"/analytics">) {
  const { userId } = await requireUser();
  const access = await featureAccess(userId, "analytics");
  if (!access.allowed) {
    const f = featureInfo("analytics");
    return <PremiumGate feature={f.key} label={f.label} description={f.description} requested={access.requested} />;
  }
  const sp = await searchParams;
  const range = RANGES.includes(sp.range as Range) ? (sp.range as Range) : "6m";
  const defaultBy: Granularity = range === "30d" ? "day" : range === "1y" || range === "all" ? "month" : "week";
  const by = BYS.includes(sp.by as Granularity) ? (sp.by as Granularity) : defaultBy;
  const [a, portals, profile, report] = await Promise.all([
    getAnalytics(userId, range, by), listPortals(userId), getProfile(userId), getShortlistReport(userId),
  ]);
  const goals = {
    applications: profile.weeklyApplicationGoal, portals: profile.weeklyPortalGoal, recruiter: profile.weeklyRecruiterGoal,
    assessments: profile.weeklyAssessmentGoal, prep: profile.weeklyPrepGoal,
  };
  return (
    <AnalyticsCharts
      {...a}
      goals={goals}
      conversion={<><ConversionReportCard report={report.conversion} /><Experiments report={report.experiments} /></>}
      shortlist={<><ShortlistReportCard report={report.shortlist} /><RejectionReportCard report={report.rejections} /><PlatformReportCard report={report.platforms} /></>}
      discovered={Object.fromEntries(portals.map((p) => [p.name, p.jobs_discovered]))}
    />
  );
}
