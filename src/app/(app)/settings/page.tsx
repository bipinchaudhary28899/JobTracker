import { asc } from "drizzle-orm";
import { SettingsForm } from "@/components/settings-form";
import { withUser } from "@/db";
import { resumeVersions } from "@/db/schema";
import { requireUser } from "@/lib/auth/session";
import { getProfile } from "@/lib/data";

// Per-student data: render on request.
export const instant = false;

export default async function SettingsPage() {
  const { userId } = await requireUser();
  const [profile, resumes] = await Promise.all([
    getProfile(userId),
    withUser(userId, (tx) =>
      tx.select({ id: resumeVersions.id, name: resumeVersions.name, focus: resumeVersions.focus })
        .from(resumeVersions).orderBy(asc(resumeVersions.name)),
    ),
  ]);
  return (
    <SettingsForm
      profile={{
        name: profile.name,
        email: profile.email,
        timezone: profile.timezone,
        weeklyActivityGoal: profile.weeklyActivityGoal,
        monthlyActivityGoal: profile.monthlyActivityGoal,
        weeklyApplicationGoal: profile.weeklyApplicationGoal,
        counted: profile.countedActivityTypes,
      }}
      resumes={resumes}
    />
  );
}
