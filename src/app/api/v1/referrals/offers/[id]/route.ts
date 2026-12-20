import { authed, json } from "@/lib/api";
import { acceptReferOffer } from "@/lib/referrals";

/** Accepts an offer from your "Refer me" page: adds the person as a contact with a referral ask. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return authed(req, async (userId) => {
    try {
      return json({ ok: true, contactId: await acceptReferOffer(userId, id) });
    } catch (err) {
      return json({ error: err instanceof Error ? err.message : "Couldn't add the offer." }, 422);
    }
  });
}
