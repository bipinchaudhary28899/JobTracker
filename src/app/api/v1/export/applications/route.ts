import { authed } from "@/lib/api";
import { csvFilename } from "@/lib/csv";
import { getProfile } from "@/lib/data";
import { applicationsCsv, csvResponse } from "@/lib/exports";

/** All applications as CSV (same columns as the web export). */
export async function GET(req: Request) {
  return authed(req, async (userId) => {
    const [{ csv }, { today }] = await Promise.all([applicationsCsv(userId, null), getProfile(userId)]);
    return csvResponse(csv, csvFilename("applications", today));
  });
}
