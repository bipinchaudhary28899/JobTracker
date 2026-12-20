import { authed, json, readJson } from "@/lib/api";
import { referralMe, saveReferralMe } from "@/lib/referrals";

/** Your intro (first paragraph) and pitch (second) for referral messages: `{ intro?, pitch? }`. */
export async function PUT(req: Request) {
  return authed(req, async (userId) => {
    const b = await readJson(req);
    await saveReferralMe(userId, { intro: typeof b.intro === "string" ? b.intro : undefined, pitch: typeof b.pitch === "string" ? b.pitch : undefined });
    return json({ ok: true, me: await referralMe(userId) });
  });
}
