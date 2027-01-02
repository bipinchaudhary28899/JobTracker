import { Suspense } from "react";
import { AccountGuard } from "@/components/account-guard";
import { AppPromo } from "@/components/app-promo";
import { AppShell } from "@/components/app-shell";
import { BadgeCelebration } from "@/components/badge-celebration";
import { PremiumWelcome } from "@/components/premium-welcome";
import { QuickActionsProvider } from "@/components/quick-actions";
import { requireUser } from "@/lib/auth/session";
import { NOTHING_DUE } from "@/lib/badge-celebration";
import { badgesToCelebrate } from "@/lib/badge-celebration-server";
import { getFormOptions, getProfile } from "@/lib/data";
import { premiumWelcomeDue } from "@/lib/premium-welcome";
import { getInbox } from "@/lib/reminders";
import { wrapYear } from "@/lib/wrap";

// Every page reads the session and per-student data, so render on request.
export const instant = false;

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const { userId } = await requireUser();
  const [profile, options, inbox] = await Promise.all([getProfile(userId), getFormOptions(userId), getInbox(userId)]);
  const welcome = premiumWelcomeDue(profile);
  // Keyed by account: if a refresh brings another student's data, everything typed or loaded for the last one goes.
  return (
    <QuickActionsProvider key={userId} options={options} today={profile.today} track={profile.track}>
      <AccountGuard account={userId} email={profile.email} />
      <AppShell user={{ name: profile.name, email: profile.email, avatarUrl: profile.avatarUrl, premium: profile.plan === "premium" }} inbox={inbox} admin={profile.role === "admin"} wrap={wrapYear(profile.today)}>
        {children}
        {/* One pop-up at a time: the app invitation waits for the next visit. */}
        {!welcome && <AppPromo />}
        <PremiumWelcome due={welcome} name={profile.name} />
        {!welcome && <Suspense fallback={null}><Badges userId={userId} /></Suspense>}
      </AppShell>
    </QuickActionsProvider>
  );
}

/** Streams in after the page, and again after every change that is saved, so a level-up plays right away. */
async function Badges({ userId }: { userId: string }) {
  const due = await badgesToCelebrate(userId).catch((err) => {
    console.error("badge celebration failed", err); // never worth losing the page for
    return NOTHING_DUE;
  });
  return <BadgeCelebration due={due} />;
}
