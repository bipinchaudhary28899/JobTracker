import { asc } from "drizzle-orm";
import { headers } from "next/headers";
import { AiConnections } from "@/components/ai-connections";
import { PlanCard } from "@/components/premium";
import { PrivacySettingsCard } from "@/components/privacy-settings";
import { SettingsForm } from "@/components/settings-form";
import { AndroidCard, DataSettingsCard, ExtensionCard, ReminderSettingsCard } from "@/components/settings-extras";
import { withUser } from "@/db";
import { resumeVersions } from "@/db/schema";
import { agentConnectionsView } from "@/lib/agent-view";
import { requireUser } from "@/lib/auth/session";
import { featureAccess, planOverview } from "@/lib/billing";
import { getProfile } from "@/lib/data";
import { privacyContact } from "@/lib/privacy";
import { getPrivacyOverview } from "@/lib/privacy-server";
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
  const [ai, aiAccess, privacy, plan] = await Promise.all([
    agentConnectionsView(userId, profile.timezone, site),
    featureAccess(userId, "ai_connections"),
    getPrivacyOverview(userId, profile.timezone),
    planOverview(userId),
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
      {(plan.paymentsEnabled || plan.admin) && <PlanCard plan={plan} />}
      <AiConnections connectorUrl={ai.connectorUrl} keys={ai.keys} events={ai.events} locked={!aiAccess.allowed} />
      <DataSettingsCard />
      <PrivacySettingsCard overview={privacy} contactEmail={privacyContact().email} />
      <AndroidCard />
      <ExtensionCard />
    </SettingsForm>
  );
}
