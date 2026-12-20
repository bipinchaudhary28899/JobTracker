import type { Metadata } from "next";
import { Suspense } from "react";
import { ProfileView, type ProfileSection } from "@/components/profile-view";
import { ResumesCard } from "@/components/resumes-card";
import { TopBadges, TopBadgesLoading } from "@/components/top-badges";
import { topBadges } from "@/lib/achievements";
import { getAchievements } from "@/lib/achievements-server";
import { requireUser } from "@/lib/auth/session";
import { getProfileOverview } from "@/lib/profile";
import { listResumes } from "@/lib/resumes";
import { getTrack } from "@/lib/tracks";

// Per-student data: render on request.
export const instant = false;

export const metadata: Metadata = { title: "Profile" };

const SECTIONS: ProfileSection[] = ["overview", "resumes", "answers"];

export default async function ProfilePage({ searchParams }: PageProps<"/profile">) {
  const { userId } = await requireUser();
  const tab = (await searchParams).tab;
  const section = SECTIONS.includes(tab as ProfileSection) ? (tab as ProfileSection) : "overview";
  const [overview, resumes] = await Promise.all([getProfileOverview(userId), listResumes(userId)]);
  const fmt = new Intl.DateTimeFormat("en-IN", { timeZone: overview.user.timezone, day: "numeric", month: "short", year: "numeric" });
  const first = overview.user.name.trim().split(/\s+/)[0]?.toLowerCase().replace(/[^a-z0-9]/g, "") || "my";
  return (
    <ProfileView
      overview={overview}
      trackLabel={getTrack(overview.user.track).label}
      section={section}
      resumeCount={resumes.length}
      badges={<Suspense fallback={<TopBadgesLoading />}><ProfileBadges userId={userId} /></Suspense>}
      resumes={
        <ResumesCard
          namePrefix={`${first}_resume_${overview.profile.experienceYears ? Math.floor(Number(overview.profile.experienceYears)) : 4}yrs`}
          resumes={resumes.map((r) => ({
            id: r.id, name: r.name, company: r.company, role: r.role, overleafUrl: r.overleafUrl, hasPdf: !!r.pdfSize,
            hasTex: r.hasTex, applications: r.applications, updated: fmt.format(r.updatedAt), sizeKb: r.pdfSize ? Math.round(r.pdfSize / 1024) : null,
          }))}
        />
      }
    />
  );
}

/** Streams in after the rest of the profile, so badges never hold the page up. */
async function ProfileBadges({ userId }: { userId: string }) {
  const { view } = await getAchievements(userId);
  return <TopBadges badges={topBadges(view, 6)} earned={view.summary.earned} total={view.summary.total} locked={view.locked} />;
}
