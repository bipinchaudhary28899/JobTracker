import { requireUser } from "@/lib/auth/session";
import { csvFilename } from "@/lib/csv";
import { getProfile } from "@/lib/data";
import { activitiesCsv, csvResponse } from "@/lib/exports";

export async function GET() {
  const { userId } = await requireUser();
  const [{ csv }, { today }] = await Promise.all([activitiesCsv(userId), getProfile(userId)]);
  return csvResponse(csv, csvFilename("activities", today));
}
