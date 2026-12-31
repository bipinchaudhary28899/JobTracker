import "server-only";
import { after } from "next/server";
import { z } from "zod";
import { LIVE, toLine } from "@/lib/check-all";
import { refreshOpenings } from "@/lib/openings";
import { rateLimit } from "@/lib/rate-limit";

const Body = z.object({ since: z.iso.datetime().optional() });
/** An empty line this often shows the connection is alive while a slow site is read. */
const BEAT_MS = 5_000;

/**
 * The website's and app's refresh. A new check is limited to 6 an hour; carrying one on has its own, wider limit.
 * Asked with `Accept: application/x-ndjson`, it answers line by line as each company is read (Step in
 * check-all.ts) and ends with `{ result }`. Otherwise (apps up to 1.12.4) it answers once, at the end.
 */
export async function runCheck(req: Request, userId: string, body: unknown): Promise<Response> {
  const v = Body.safeParse(body);
  const since = v.success && v.data.since ? new Date(v.data.since) : undefined;
  const ok = since ? await rateLimit("openings-continue", userId, 60, 60 * 60) : await rateLimit("openings-refresh", userId, 6, 60 * 60);
  if (!ok) return Response.json({ ok: false, error: "Checked several times in the last hour. Try again later." }, { status: 429 });
  if (!req.headers.get("accept")?.includes(LIVE)) return Response.json({ ok: true, ...(await refreshOpenings(userId, { since })) });

  const encoder = new TextEncoder();
  let work: Promise<void> = Promise.resolve();
  const lines = new ReadableStream<Uint8Array>({
    start(controller) {
      // Once the page is closed nothing can be sent, but the check still finishes and saves what it finds.
      const send = (line: string) => { try { controller.enqueue(encoder.encode(line)); } catch {} };
      const beat = setInterval(() => send("\n"), BEAT_MS);
      work = refreshOpenings(userId, { since, onStep: (s) => send(toLine(s)) })
        .then((r) => send(toLine({ result: r })), (err) => {
          console.error("openings refresh failed", err);
          send(toLine({ error: "Couldn't check the career sites. Try again." }));
        })
        .finally(() => { clearInterval(beat); try { controller.close(); } catch {} });
    },
  });
  after(() => work);
  // no-transform and X-Accel-Buffering: nothing on the way may hold lines back to compress or collect them.
  return new Response(lines, { headers: { "Content-Type": `${LIVE}; charset=utf-8`, "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" } });
}
