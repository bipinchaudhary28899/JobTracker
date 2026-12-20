import { ReferralsView } from "@/components/referrals-view";
import { requireUser } from "@/lib/auth/session";
import { listContacts } from "@/lib/contacts";
import { listReferPages, listReferOffers, listReferralJobs, referralMe, referralOpportunities } from "@/lib/referrals";

// Per-student data: render on request.
export const instant = false;
export const metadata = { title: "Referrals" };

export default async function ReferralsPage() {
  const { userId } = await requireUser();
  const [{ today, jobs }, opportunities, me, contacts, pages, offers] = await Promise.all([
    listReferralJobs(userId), referralOpportunities(userId), referralMe(userId), listContacts(userId), listReferPages(userId), listReferOffers(userId),
  ]);
  const site = (process.env.APP_URL || "").replace(/\/+$/, "");
  return <ReferralsView today={today} jobs={jobs} opportunities={opportunities} me={me} contacts={contacts} pages={pages} offers={offers} site={site} />;
}
