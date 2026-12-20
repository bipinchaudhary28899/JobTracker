import { eq } from "drizzle-orm";
import { withUser } from "@/db";
import { users } from "@/db/schema";
import { authed, json } from "@/lib/api";

/** Ends every session on every device, this one included (AI keys are separate). */
export async function POST(req: Request) {
  return authed(req, async (userId) => {
    await withUser(userId, (tx) => tx.update(users).set({ sessionsValidAfter: new Date() }).where(eq(users.id, userId)));
    return json({ ok: true });
  }, { withoutConsent: true });
}
