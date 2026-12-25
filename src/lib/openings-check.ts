import "server-only";
import { z } from "zod";
import { refreshOpenings } from "@/lib/openings";
import { rateLimit } from "@/lib/rate-limit";

const Body = z.object({ since: z.iso.datetime().optional() });

/** The website's and app's refresh. A new check is limited to 6 an hour; carrying one on has its own, wider limit. */
export async function runCheck(userId: string, body: unknown): Promise<{ status: number; data: Record<string, unknown> }> {
  const v = Body.safeParse(body);
  const since = v.success && v.data.since ? new Date(v.data.since) : undefined;
  const ok = since ? await rateLimit("openings-continue", userId, 60, 60 * 60) : await rateLimit("openings-refresh", userId, 6, 60 * 60);
  if (!ok) return { status: 429, data: { ok: false, error: "Checked several times in the last hour. Try again later." } };
  return { status: 200, data: { ok: true, ...(await refreshOpenings(userId, { since })) } };
}
