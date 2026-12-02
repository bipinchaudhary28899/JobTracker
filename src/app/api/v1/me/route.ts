import { sql } from "drizzle-orm";
import { db, withUser } from "@/db";
import { authed, json, readJson } from "@/lib/api";
import { checkCredentials } from "@/lib/auth/core";
import { getFormOptions, getProfile } from "@/lib/data";
import { hasCurrentConsent, PRIVACY_NOTICE_VERSION } from "@/lib/privacy";
import { logAccess } from "@/lib/privacy-server";
import { rateLimit, TOO_MANY } from "@/lib/rate-limit";
import { getTrack } from "@/lib/tracks";

export async function GET(req: Request) {
  return authed(req, async (userId) => {
    const [p, options] = await Promise.all([getProfile(userId), getFormOptions(userId)]);
    const track = getTrack(p.track);
    return json({
      user: { id: p.id, name: p.name, email: p.email, timezone: p.timezone, track: p.track, today: p.today },
      track: { key: track.key, label: track.label, roles: track.roles, skills: track.skills, skillLabel: track.skillLabel, rounds: track.rounds },
      options,
      // The app shows its consent screen while this is true (other routes answer 403 until then).
      privacy: {
        consentRequired: !hasCurrentConsent(p.privacyNoticeVersion),
        version: PRIVACY_NOTICE_VERSION,
        noticePath: "/privacy",
      },
    });
  }, { withoutConsent: true });
}

/**
 * Deletes the signed-in account and all of its data. Password accounts must re-enter
 * their password; Google-only accounts confirm by typing their email instead.
 */
export async function DELETE(req: Request) {
  return authed(req, async (userId) => {
    const body = await readJson(req);
    const p = await getProfile(userId);
    const found = await db.execute<{ has_password: boolean }>(
      sql`select password_hash is not null as has_password from auth_find_user_by_email(${p.email})`,
    );
    const hasPassword = found.rows[0]?.has_password ?? true;
    if (hasPassword) {
      const password = typeof body.password === "string" ? body.password : "";
      if (!password) return json({ error: "Enter your password to delete your account." }, 400);
      if (!(await rateLimit("delete-account", userId, 10, 15 * 60))) return json({ error: TOO_MANY }, 429);
      const check = await checkCredentials(p.email, password);
      if (!check.ok || check.id !== userId) return json({ error: "That password isn't right." }, 403);
    } else {
      const confirm = typeof body.confirm === "string" ? body.confirm.trim().toLowerCase() : "";
      if (confirm !== p.email.toLowerCase()) return json({ error: "Type your email to confirm." }, 400);
    }
    await withUser(userId, (tx) => tx.execute(sql`select delete_my_account()`));
    await logAccess(userId, "account_deleted");
    return json({ ok: true });
  }, { withoutConsent: true });
}
