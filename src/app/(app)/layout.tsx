import { AppShell } from "@/components/app-shell";
import { QuickActionsProvider } from "@/components/quick-actions";
import { requireUser } from "@/lib/auth/session";
import { getFormOptions, getProfile } from "@/lib/data";

// Every page reads the session and per-student data, so render on request.
export const instant = false;

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const { userId } = await requireUser();
  const [profile, options] = await Promise.all([getProfile(userId), getFormOptions(userId)]);
  return (
    <QuickActionsProvider options={options} today={profile.today}>
      <AppShell user={{ name: profile.name, email: profile.email, avatarUrl: profile.avatarUrl }}>
        {children}
      </AppShell>
    </QuickActionsProvider>
  );
}
