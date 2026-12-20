import { authed, json, readJson } from "@/lib/api";
import { getCandidateProfile } from "@/lib/profile";
import { askReferral, listReferPages, listReferOffers, listReferralJobs, referralMe, referralOpportunities } from "@/lib/referrals";

/** Everything for the Referrals screen: jobs with their asks and to-dos, opportunities, your intro, "Refer me" pages and offers. */
export async function GET(req: Request) {
  return authed(req, async (userId) => {
    const [{ today, jobs }, opportunities, me, pages, offers, profile] = await Promise.all([
      listReferralJobs(userId), referralOpportunities(userId), referralMe(userId), listReferPages(userId), listReferOffers(userId), getCandidateProfile(userId),
    ]);
    return json({ today, jobs, opportunities, me, pages, offers, resumeUrl: profile.resumeUrl });
  });
}

/** Records asks: `{ contactIds, applicationId? | company, role?, jobRef?, channel? }` → `{ ids }`. */
export async function POST(req: Request) {
  return authed(req, async (userId) => {
    try {
      return json({ ok: true, ids: await askReferral(userId, await readJson(req)) });
    } catch (err) {
      return json({ error: err instanceof Error ? err.message : "Couldn't save the referral ask." }, 422);
    }
  });
}
