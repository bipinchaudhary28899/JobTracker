import { authed, json } from "@/lib/api";
import { markPremiumWelcomed } from "@/lib/billing";

/** The app has started the Premium celebration: it doesn't play again, here or on the website. */
export async function POST(req: Request) {
  return authed(req, async (userId) => {
    await markPremiumWelcomed(userId);
    return json({ ok: true });
  });
}
