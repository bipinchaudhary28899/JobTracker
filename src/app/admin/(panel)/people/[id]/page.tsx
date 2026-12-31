import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Bars, num, Panel, SegmentBadge, Stat } from "@/components/admin/parts";
import { WeekChart } from "@/components/admin/week-chart";
import { Badge } from "@/components/ui/badge";
import { getPeople, getPersonCounts, getWeekly } from "@/lib/admin";
import { requireAdmin } from "@/lib/admin-session";
import { needsHelp, pct, segmentOf, totals } from "@/lib/admin-stats";
import { activityMeta, statusMeta } from "@/lib/constants";

export const instant = false;
export const metadata: Metadata = { title: "Track record - Admin" };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const ROUND_OUTCOME: Record<string, string> = { scheduled: "Coming up", completed: "Done, no result yet", passed: "Passed", failed: "Failed", cancelled: "Cancelled" };
const days = (n: number) => `${num(n)} ${n === 1 ? "day" : "days"}`;

export default async function PersonPage({ params }: PageProps<"/admin/people/[id]">) {
  const { userId } = await requireAdmin();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const [people, weekly, counts] = await Promise.all([getPeople(userId), getWeekly(userId, id), getPersonCounts(userId, id)]);
  const p = people.find((x) => x.id === id);
  if (!p) notFound();
  const n = p.numbers;
  const all = totals(people);
  // eslint-disable-next-line react-hooks/purity -- a server component, rendered once per request
  const help = needsHelp(p, Date.now());
  const everyone = (part: number) => (all.counted > 1 ? ` · everyone ${pct(part, all.sent)}` : "");

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/people" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> People</Link>
        <h1 className="mt-3 flex flex-wrap items-center gap-2.5 text-2xl font-semibold tracking-tight">
          {p.name} <SegmentBadge segment={segmentOf(p)} />
          {p.plan === "premium" && <Badge variant="secondary">Premium</Badge>}
          {p.role === "admin" && <Badge variant="outline">Admin</Badge>}
        </h1>
        <p className="mt-1 text-sm break-words text-muted-foreground">
          <a href={`mailto:${p.email}`} className="underline underline-offset-4 hover:text-foreground">{p.email}</a> · joined {p.joined} · last sign-in {p.lastSeen ?? "not on record"}
        </p>
        {help && <p className="mt-3 w-fit rounded-lg border border-border bg-accent px-3 py-2 text-sm text-accent-foreground">{help}</p>}
      </div>

      {!n ? (
        <Panel title="No track record to show yet">
          <p className="max-w-2xl text-sm text-muted-foreground">
            {p.name} hasn&rsquo;t agreed to the current privacy notice, which says admins see these numbers. They are asked the next time
            they open JobTracker, and their record appears here once they agree. Until then all that&rsquo;s shown is that they track {num(p.tracked)} {p.tracked === 1 ? "application" : "applications"}.
          </p>
        </Panel>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Applications sent" value={n.sent} note={`${num(n.sent30)} in the last 30 days`} />
            <Stat label="Callbacks" value={n.callbacks} note={`${pct(n.callbacks, n.sent)} of sent${everyone(all.callbacks)}`} />
            <Stat label="Interviews" value={n.interviews} note={`${pct(n.interviews, n.sent)} of sent${everyone(all.interviews)}`} />
            <Stat label="Offers" value={n.offers} note={`${pct(n.offers, n.sent)} of sent${everyone(all.offers)}`} />
            <Stat label="Still in progress" value={n.inProgress} note={`${num(n.rejected)} rejected`} />
            <Stat label="Current streak" value={days(n.streak)} note={`Longest ${days(n.longest)}`} />
            <Stat label="Active days" value={n.activeDays} note={`${num(n.activeDays30)} of the last 30`} />
            <Stat label="Last active" value={n.idleDays === null ? "Never" : n.idleDays === 0 ? "Today" : `${days(n.idleDays)} ago`} />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title="Applications sent" description="Each week"><WeekChart unit="Applications" rows={weekly.map((w) => ({ week: w.week, n: w.sent }))} /></Panel>
            <Panel title="Active days" description="Days in each week with something logged"><WeekChart unit="Active days" rows={weekly.map((w) => ({ week: w.week, n: w.activeDays }))} /></Panel>
            <Panel title="From application to offer" description="Their applications, and the share that got that far">
              <Bars of={n.sent} rows={[{ label: "Sent", n: n.sent }, { label: "Callback", n: n.callbacks }, { label: "Interview", n: n.interviews }, { label: "Offer", n: n.offers }]} />
            </Panel>
            <Panel title="Where applications stand" description="Everything they track, saved jobs included">
              {counts.statuses.length ? <Bars rows={counts.statuses.map((s) => ({ label: statusMeta(s.key).label, n: s.n }))} /> : <p className="text-sm text-muted-foreground">No applications yet.</p>}
            </Panel>
            <Panel title="What they spend time on" description="Everything they logged, by type">
              {counts.activities.length ? <Bars rows={counts.activities.map((a) => ({ label: activityMeta(a.key).label, n: a.n }))} /> : <p className="text-sm text-muted-foreground">Nothing logged yet.</p>}
            </Panel>
            <Panel title="Interview rounds" description="By result, assessments and recruiter calls included">
              {counts.rounds.length ? <Bars rows={counts.rounds.map((r) => ({ label: ROUND_OUTCOME[r.key] ?? r.key, n: r.n }))} /> : <p className="text-sm text-muted-foreground">No rounds logged yet.</p>}
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
