import type { NextRequest } from "next/server";
import { filtersFromParams } from "@/lib/app-filters";
import { requireUser } from "@/lib/auth/session";
import { csvFilename } from "@/lib/csv";
import { getProfile } from "@/lib/data";
import { applicationsCsv, csvResponse } from "@/lib/exports";

/** Applications CSV. `?scope=all` exports everything; otherwise the applications page filters apply. */
export async function GET(req: NextRequest) {
  const { userId } = await requireUser();
  const sp = req.nextUrl.searchParams;
  const all = sp.get("scope") === "all";
  const [{ csv }, { today }] = await Promise.all([applicationsCsv(userId, all ? null : filtersFromParams(sp)), getProfile(userId)]);
  return csvResponse(csv, csvFilename(all ? "applications" : "applications-filtered", today));
}
