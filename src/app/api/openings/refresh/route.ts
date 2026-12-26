import { requireUser } from "@/lib/auth/session";
import { runCheck } from "@/lib/openings-check";

// Reading ~100 career sites takes a while; give the function room.
export const maxDuration = 300;

/** "Check for new openings". While `left` isn't 0, the page calls again with `{ since: startedAt }`. */
export async function POST(req: Request) {
  const { userId } = await requireUser();
  try {
    const r = await runCheck(userId, await req.json().catch(() => ({})));
    // No revalidatePath: the page refreshes itself, and nothing of the student's is cached. Clearing the
    // shared shell here only made that refresh race with its rebuild.
    return Response.json(r.data, { status: r.status });
  } catch (err) {
    console.error("openings refresh failed", err);
    return Response.json({ ok: false, error: "Couldn't check the career sites. Try again." }, { status: 500 });
  }
}
