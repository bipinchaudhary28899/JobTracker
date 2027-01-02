import { authed, json, readJson } from "@/lib/api";
import { readLevels } from "@/lib/badge-celebration";
import { badgesToCelebrate, markBadgesCelebrated } from "@/lib/badge-celebration-server";

/** Badges earned or levelled up that haven't had their celebration yet, for the Android app. */
export async function GET(req: Request) {
  return authed(req, async (userId) => json(await badgesToCelebrate(userId)));
}

/** The app has started playing `levels`: they don't play again, here or on the website. */
export async function POST(req: Request) {
  return authed(req, async (userId) => {
    const levels = readLevels((await readJson(req)).levels);
    if (!levels) return json({ error: "Those aren't badge levels." }, 400);
    await markBadgesCelebrated(userId, levels);
    return json({ ok: true });
  });
}
