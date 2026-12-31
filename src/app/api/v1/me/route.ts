import { sql } from "drizzle-orm";
import { withUser } from "@/db";
import { authed, json, readJson } from "@/lib/api";
import { isAdmin } from "@/lib/admin";
import { getFormOptions, getProfile } from "@/lib/data";
import { premiumWelcomeDue } from "@/lib/premium-welcome";
import { hasCurrentConsent, PRIVACY_NOTICE_CHANGES, PRIVACY_NOTICE_VERSION } from "@/lib/privacy";
import { logAccess } from "@/lib/privacy-server";
import { rateLimit, TOO_MANY } from "@/lib/rate-limit";
import { getTrack } from "@/lib/tracks";

export async function GET(req: Request) {
  return authed(req, async (userId) => {
    const [p, options, admin] = await Promise.all([getProfile(userId), getFormOptions(userId), isAdmin(userId)]);
    const track = getTrack(p.track);
    return json({
      user: { id: p.id, name: p.name, email: p.email, timezone: p.timezone, track: p.track, today: p.today },
      track: { key: track.key, label: track.label, roles: track.roles, skills: track.skills, skillLabel: track.skillLabel, rounds: track.rounds },
      options,
      // The app shows the Admin section only to admins (the admin API refuses everyone else anyway).
      // premiumWelcome: the app plays its Premium celebration while this is true.
      account: { admin, plan: p.plan, premiumWelcome: premiumWelcomeDue(p) },
      // The app shows its consent screen while this is true (other routes answer 403 until then).
      privacy: {
        consentRequired: !hasCurrentConsent(p.privacyNoticeVersion),
        version: PRIVACY_NOTICE_VERSION,
        noticePath: "/privacy",
        // What is new, for people who agreed to an earlier notice.
        changes: p.privacyNoticeVersion ? PRIVACY_NOTICE_CHANGES : null,
      },
    });
  }, { withoutConsent: true });
}

/**
 * Deletes the signed-in account and all of its data. Everyone confirms by typing their registered
 * email as `confirm` (Google accounts have no password, so no password is asked for).
 */
export async function DELETE(req: Request) {
  return authed(req, async (userId) => {
    const body = await readJson(req);
    const p = await getProfile(userId);
    if (!(await rateLimit("delete-account", userId, 10, 15 * 60))) return json({ error: TOO_MANY }, 429);
    const confirm = typeof body.confirm === "string" ? body.confirm.trim().toLowerCase() : "";
    if (confirm !== p.email.toLowerCase()) {
      return json({ error: "That isn't the email this account is registered with. If you don't see an email box, update the app." }, 400);
    }
    await withUser(userId, (tx) => tx.execute(sql`select delete_my_account()`));
    await logAccess(userId, "account_deleted");
    return json({ ok: true });
  }, { withoutConsent: true });
}
