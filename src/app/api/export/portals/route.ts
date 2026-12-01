import { requireUser } from "@/lib/auth/session";
import { csvFilename } from "@/lib/csv";
import { getProfile } from "@/lib/data";
import { csvResponse, portalsCsv } from "@/lib/exports";

/** Career portals with their stats and login names. Saved passwords are never exported. */
export async function GET() {
  const { userId } = await requireUser();
  const [{ csv }, { today }] = await Promise.all([portalsCsv(userId), getProfile(userId)]);
  return csvResponse(csv, csvFilename("portals", today));
}
