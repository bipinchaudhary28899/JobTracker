import type { Metadata } from "next";
import { ProfileView } from "@/components/profile-view";
import { ResumesCard } from "@/components/resumes-card";
import { requireUser } from "@/lib/auth/session";
import { getProfileOverview } from "@/lib/profile";
import { listResumes } from "@/lib/resumes";
import { getTrack } from "@/lib/tracks";

// Per-student data: render on request.
export const instant = false;

export const metadata: Metadata = { title: "Profile" };

export default async function ProfilePage() {
  const { userId } = await requireUser();
  const [overview, resumes] = await Promise.all([getProfileOverview(userId), listResumes(userId)]);
  const fmt = new Intl.DateTimeFormat("en-IN", { timeZone: overview.user.timezone, day: "numeric", month: "short", year: "numeric" });
  const first = overview.user.name.trim().split(/\s+/)[0]?.toLowerCase().replace(/[^a-z0-9]/g, "") || "my";
  return (
    <div className="space-y-6">
      <ProfileView overview={overview} trackLabel={getTrack(overview.user.track).label} />
      <div className="mx-auto max-w-5xl">
        <ResumesCard
          namePrefix={`${first}_resume_${overview.profile.experienceYears ? Math.floor(Number(overview.profile.experienceYears)) : 4}yrs`}
          resumes={resumes.map((r) => ({
            id: r.id, name: r.name, company: r.company, role: r.role, overleafUrl: r.overleafUrl, hasPdf: !!r.pdfSize,
            hasTex: r.hasTex, applications: r.applications, updated: fmt.format(r.updatedAt), sizeKb: r.pdfSize ? Math.round(r.pdfSize / 1024) : null,
          }))}
        />
      </div>
    </div>
  );
}
