import { asc } from "drizzle-orm";
import { headers } from "next/headers";
import { AiConnections } from "@/components/ai-connections";
import { SettingsForm } from "@/components/settings-form";
import { AndroidCard, DataSettingsCard, ExtensionCard, ReminderSettingsCard } from "@/components/settings-extras";
import { withUser } from "@/db";
import { resumeVersions } from "@/db/schema";
import { agentConnectionsView } from "@/lib/agent-view";
import { requireUser } from "@/lib/auth/session";
import { getProfile } from "@/lib/data";
import { reminderSettingsOf } from "@/lib/reminder-settings";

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
  const h = await headers();
  const site = (process.env.APP_URL || `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`).replace(/\/+$/, "");
  const ai = await agentConnectionsView(userId, profile.timezone, site);
  return (
    <SettingsForm
      profile={{
        name: profile.name,
        email: profile.email,
        timezone: profile.timezone,
        weeklyActivityGoal: profile.weeklyActivityGoal,
        monthlyActivityGoal: profile.monthlyActivityGoal,
        weeklyApplicationGoal: profile.weeklyApplicationGoal,
        weeklyPortalGoal: profile.weeklyPortalGoal,
        weeklyRecruiterGoal: profile.weeklyRecruiterGoal,
        weeklyAssessmentGoal: profile.weeklyAssessmentGoal,
        weeklyPrepGoal: profile.weeklyPrepGoal,
        counted: profile.countedActivityTypes,
        track: profile.track,
      }}
      resumes={resumes}
    >
      <ReminderSettingsCard settings={reminderSettingsOf(profile)} />
      <AiConnections connectorUrl={ai.connectorUrl} keys={ai.keys} events={ai.events} />
      <DataSettingsCard />
      <AndroidCard />
      <ExtensionCard />
    </SettingsForm>
  );
}
