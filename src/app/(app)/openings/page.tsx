import type { Metadata } from "next";
import { asc, isNotNull } from "drizzle-orm";
import { OpeningsView } from "@/components/openings-view";
import { withUser } from "@/db";
import { portals } from "@/db/schema";
import { requireUser } from "@/lib/auth/session";
import { getProfile } from "@/lib/data";
import { listScoredOpenings } from "@/lib/opening-scores";
import { openingCounts } from "@/lib/openings";

export const instant = false;
export const metadata: Metadata = { title: "Openings" };

export default async function OpeningsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { userId } = await requireUser();
  const sp = await searchParams;
  const status = typeof sp.status === "string" && ["new", "saved", "applied", "dismissed", "all"].includes(sp.status) ? sp.status : "new";
  const company = typeof sp.company === "string" ? sp.company : "";
  const [rows, counts, profile, watched] = await Promise.all([
    listScoredOpenings(userId, { status, company: company || undefined }),
    openingCounts(userId),
    getProfile(userId),
    withUser(userId, (tx) =>
      tx.select({ name: portals.name, lastCheckedAt: portals.lastCheckedAt }).from(portals).where(isNotNull(portals.ats)).orderBy(asc(portals.name)),
    ),
  ]);
  const fmt = new Intl.DateTimeFormat("en-IN", { timeZone: profile.timezone, day: "numeric", month: "short" });
  const fmtTime = new Intl.DateTimeFormat("en-IN", { timeZone: profile.timezone, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  const last = watched.reduce<Date | null>((m, w) => (w.lastCheckedAt && (!m || w.lastCheckedAt > m) ? w.lastCheckedAt : m), null);
  return (
    <OpeningsView
      status={status}
      company={company}
      counts={counts}
      companies={watched.map((w) => w.name)}
      lastChecked={last ? fmtTime.format(last) : null}
      rows={rows.map((o) => ({
        id: o.id, company: o.company, title: o.title, location: o.location ?? "", url: o.url, status: o.status,
        posted: o.postedAt ? fmt.format(o.postedAt) : null, seen: fmt.format(o.firstSeenAt), applicationId: o.applicationId,
        ageDays: o.ageDays, score: o.score, titleOnly: o.titleOnly, advice: o.advice, why: o.why, parts: o.parts, checks: o.checks,
        have: o.have, missing: o.missing, resume: o.resume, copies: o.copies,
      }))}
    />
  );
}
