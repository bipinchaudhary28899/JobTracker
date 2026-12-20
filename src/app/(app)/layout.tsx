import { AppPromo } from "@/components/app-promo";
import { AppShell } from "@/components/app-shell";
import { QuickActionsProvider } from "@/components/quick-actions";
import { requireUser } from "@/lib/auth/session";
import { getFormOptions, getProfile } from "@/lib/data";
import { getInbox } from "@/lib/reminders";

// Every page reads the session and per-student data, so render on request.
export const instant = false;

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const { userId } = await requireUser();
  const [profile, options, inbox] = await Promise.all([getProfile(userId), getFormOptions(userId), getInbox(userId)]);
  return (
    <QuickActionsProvider options={options} today={profile.today} track={profile.track}>
      <AppShell user={{ name: profile.name, email: profile.email, avatarUrl: profile.avatarUrl }} inbox={inbox} admin={profile.role === "admin"}>
        {children}
        <AppPromo />
      </AppShell>
    </QuickActionsProvider>
  );
}
