import Link from "next/link";
import { Bars, num, Panel, Stat } from "@/components/admin/parts";
import { WeekChart } from "@/components/admin/week-chart";
import { getAdminOverview, getPeople, getWeekly } from "@/lib/admin";
import { requireAdmin } from "@/lib/admin-session";
import { furthest, needsHelp, pct, type Person, SEGMENTS, type Segment, segmentOf, totals } from "@/lib/admin-stats";

export const instant = false;

const LIST = 6;

function PersonLink({ p, children }: { p: Person; children: React.ReactNode }) {
  return (
    <li>
      <Link href={`/admin/people/${p.id}`} className="-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-2 text-sm hover:bg-accent">
        <span className="min-w-0 truncate font-medium">{p.name}</span>
        <span className="shrink-0 text-right text-xs text-muted-foreground">{children}</span>
      </Link>
    </li>
  );
}

export default async function AdminOverviewPage() {
  const { userId } = await requireAdmin();
  const [o, people, weekly] = await Promise.all([getAdminOverview(userId), getPeople(userId), getWeekly(userId)]);
  // A server component: rendered once per request, so the time it's rendered at is the time that counts.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  const t = totals(people);
  const waiting = people.length - t.counted;
  const best = furthest(people);
  const help = people.flatMap((p) => { const why = needsHelp(p, now); return why ? [{ p, why }] : []; });
  const segments = (Object.keys(SEGMENTS) as Segment[]).map((k) => ({ label: SEGMENTS[k].label, n: people.filter((p) => segmentOf(p) === k).length }));
  const active = segments[0].n;
  const todo = [
    o.privacy_open > 0 && `${o.privacy_open} privacy ${o.privacy_open === 1 ? "request" : "requests"} open${o.privacy_overdue ? `, ${o.privacy_overdue} overdue` : ""}`,
    o.upgrades_open > 0 && `${o.upgrades_open} upgrade ${o.upgrades_open === 1 ? "request" : "requests"} open`,
  ].filter(Boolean);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">How people are doing</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Numbers only: nobody&rsquo;s companies, roles, notes, salaries or passwords are shown here.
          {waiting > 0 && ` ${num(waiting)} of ${num(people.length)} accounts ${waiting === 1 ? "hasn't" : "haven't"} agreed to the current privacy notice yet, so their results aren't counted.`}
        </p>
      </div>

      {todo.length > 0 && (
        <Link href="/admin/manage" className="block rounded-xl border border-border bg-accent px-4 py-3 text-sm text-accent-foreground hover:underline">
          Waiting for you: {todo.join(" and ")}
        </Link>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        <Stat label="Accounts" value={o.users} note={`${num(o.signups_7d)} new in 7 days`} />
        <Stat label="Active in 7 days" value={active} note={`${pct(active, t.counted)} of those counted`} />
        <Stat label="Applications sent" value={t.sent} note={t.counted ? `${num(Math.round(t.sent / t.counted))} a person` : undefined} />
        <Stat label="Callbacks" value={t.callbacks} note={`${pct(t.callbacks, t.sent)} of sent`} />
        <Stat label="Interviews" value={t.interviews} note={`${pct(t.interviews, t.sent)} of sent`} />
        <Stat label="Offers" value={t.offers} note={`${num(t.withOffer)} ${t.withOffer === 1 ? "person" : "people"}`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Panel title="New accounts" description="Each week"><WeekChart unit="New accounts" rows={weekly.map((w) => ({ week: w.week, n: w.signups }))} /></Panel>
        <Panel title="Active people" description="Logged something that week"><WeekChart unit="People" rows={weekly.map((w) => ({ week: w.week, n: w.activePeople }))} /></Panel>
        <Panel title="Applications sent" description="Each week, everyone together"><WeekChart unit="Applications" rows={weekly.map((w) => ({ week: w.week, n: w.sent }))} /></Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="From application to offer" description="Everyone's applications, and the share that got that far">
          <Bars of={t.sent} rows={[{ label: "Sent", n: t.sent }, { label: "Callback", n: t.callbacks }, { label: "Interview", n: t.interviews }, { label: "Offer", n: t.offers }]} />
        </Panel>
        <Panel title="Who is active" description="Active: logged something in the last 7 days. Slowing down: 8 to 30 days ago. Quiet: longer.">
          <Bars rows={segments} />
        </Panel>
        <Panel title="Furthest along" description="Most offers, then interviews, then callbacks">
          {best.length === 0 ? <p className="text-sm text-muted-foreground">No callbacks yet.</p> : (
            <ul>{best.slice(0, LIST).map((p) => (
              <PersonLink key={p.id} p={p}>{p.numbers!.offers} offers · {p.numbers!.interviews} interviews · {p.numbers!.callbacks} callbacks from {num(p.numbers!.sent)}</PersonLink>
            ))}</ul>
          )}
        </Panel>
        <Panel
          title="Might need help" description="Stuck, stopped or never started"
          aside={help.length > LIST ? <Link href="/admin/people?show=help" className="text-sm text-primary hover:underline">All {num(help.length)}</Link> : undefined}
        >
          {help.length === 0 ? <p className="text-sm text-muted-foreground">Nobody right now.</p> : (
            <ul>{help.slice(0, LIST).map(({ p, why }) => <PersonLink key={p.id} p={p}>{why}</PersonLink>)}</ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
