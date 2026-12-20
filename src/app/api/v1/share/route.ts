import { authed, json, readJson } from "@/lib/api";
import { rateLimit, TOO_MANY } from "@/lib/rate-limit";
import { buildSnapshot, MomentError, parseShareOptions, saveShare, searchPeriods, shareMoments, shareUrl } from "@/lib/share";

/**
 * Creates a public "Share my journey" link:
 * `{ name, headline, stats[], badges, period, moment?: { kind, applicationId?, role?, company? } }`
 * → `{ url, image, snapshot }`. The numbers, and the company/role of a moment, come from the student's data.
 */
export async function POST(req: Request) {
  return authed(req, async (userId) => {
    if (!(await rateLimit("share-link", userId, 30, 60 * 60))) return json({ error: TOO_MANY }, 429);
    try {
      const snapshot = await buildSnapshot(userId, parseShareOptions(await readJson(req)));
      const site = (process.env.APP_URL || new URL(req.url).origin).replace(/\/+$/, "");
      const url = shareUrl(site, await saveShare(userId, snapshot));
      // `post` only for apps up to 1.5.2, which share that text: now it's just the link.
      return json({ ok: true, url, image: `${url}/opengraph-image`, snapshot, post: url });
    } catch (err) {
      if (err instanceof MomentError) return json({ error: err.message }, 422);
      throw err;
    }
  });
}

/**
 * For the share screen: when the student's searches started `{ first, current, today, gapDays }`
 * and `moments: { interview, assessment, offer }` (their applications that reached each, newest first).
 */
export async function GET(req: Request) {
  return authed(req, async (userId) => {
    const [periods, moments] = await Promise.all([searchPeriods(userId), shareMoments(userId)]);
    return json({ ...periods, moments });
  });
}
