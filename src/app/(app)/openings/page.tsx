import type { Metadata } from "next";
import { OpeningsView } from "@/components/openings-view";
import { requireUser } from "@/lib/auth/session";
import { getProfile } from "@/lib/data";
import { isRecentJob } from "@/lib/job-advice";
import { listScoredOpenings } from "@/lib/opening-scores";
import { openingCounts } from "@/lib/openings";
import { getWatchlist, watchSummary } from "@/lib/watchlist";

export const instant = false;
export const metadata: Metadata = { title: "Job Finder" };

export default async function OpeningsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { userId } = await requireUser();
  const sp = await searchParams;
  const status = typeof sp.status === "string" && ["new", "saved", "applied", "dismissed", "all"].includes(sp.status) ? sp.status : "new";
  const company = typeof sp.company === "string" ? sp.company : "";
  const [rows, counts, profile, watching, watchlist] = await Promise.all([
    listScoredOpenings(userId, { status, company: company || undefined }),
    openingCounts(userId),
    getProfile(userId),
    watchSummary(userId),
    getWatchlist(userId),
  ]);
  const fmt = new Intl.DateTimeFormat("en-IN", { timeZone: profile.timezone, day: "numeric", month: "short" });
  const fmtTime = new Intl.DateTimeFormat("en-IN", { timeZone: profile.timezone, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  return (
    <OpeningsView
      status={status}
      company={company}
      counts={counts}
      companies={watching.companies}
      missed={watching.missed.map((m) => ({ name: m.name, url: m.url, note: `${m.note} ${m.lastRead ? `Last read ${fmtTime.format(m.lastRead)}.` : "Not read yet."}` }))}
      byHand={watching.byHand}
      onLinkedIn={watching.onLinkedIn}
      watchlist={watchlist}
      lastChecked={watching.lastChecked ? fmtTime.format(watching.lastChecked) : null}
      rows={rows.map((o) => ({
        id: o.id, company: o.company, title: o.title, location: o.location ?? "", url: o.url, status: o.status, dismissReason: o.dismissReason,
        posted: o.postedAt ? fmt.format(o.postedAt) : null, seen: fmt.format(o.firstSeenAt), applicationId: o.applicationId,
        ageDays: o.ageDays, isNew: isRecentJob(o.postedAt, o.firstSeenAt), closed: !!o.closedAt, score: o.score, titleOnly: o.titleOnly, advice: o.advice, why: o.why, parts: o.parts, checks: o.checks,
        have: o.have, missing: o.missing, resume: o.resume, copies: o.copies,
      }))}
    />
  );
}
