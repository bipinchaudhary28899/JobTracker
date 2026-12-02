import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/session";
import { refreshOpenings } from "@/lib/openings";
import { rateLimit } from "@/lib/rate-limit";

// Checking ~80 boards takes a while; give the function room.
export const maxDuration = 300;

/** "Check for new openings": fetches every watched company's board and stores new roles. */
export async function POST() {
  const { userId } = await requireUser();
  if (!(await rateLimit("openings-refresh", userId, 6, 60 * 60)))
    return Response.json({ ok: false, error: "Checked several times in the last hour. Try again later." }, { status: 429 });
  try {
    const r = await refreshOpenings(userId);
    revalidatePath("/openings");
    return Response.json({ ok: true, ...r });
  } catch (err) {
    console.error("openings refresh failed", err);
    return Response.json({ ok: false, error: "Couldn't check the boards. Try again." }, { status: 500 });
  }
}
