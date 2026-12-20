import { authed, json } from "@/lib/api";
import { applyViaReferral } from "@/lib/referrals";

/** You got the referral and applied through it: logs or moves the application to Applied. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return authed(req, async (userId) => {
    try {
      return json({ ok: true, applicationId: await applyViaReferral(userId, id) });
    } catch (err) {
      return json({ error: err instanceof Error ? err.message : "Couldn't log the application." }, 422);
    }
  });
}
