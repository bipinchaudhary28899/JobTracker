import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Play, Trophy } from "lucide-react";
import { BrandIcon, type BrandIconName } from "@/components/brand-icons";
import { Greeting } from "@/components/greeting";
import { Heatmap } from "@/components/heatmap";
import { QuestionsNudge } from "@/components/questions-nudge";
import { StatusBadge } from "@/components/status-badge";
import { WeeklyReport } from "@/components/weekly-report";
import { Progress } from "@/components/ui/progress";
import { questionChecklist } from "@/lib/application-questions";
import { requireUser } from "@/lib/auth/session";
import { MOTIVATION, STATUSES, activityMeta } from "@/lib/constants";
import { getDashboard } from "@/lib/data";
import { getCandidateProfile } from "@/lib/profile";
import { anotherQuote } from "@/lib/greetings";
import { cn } from "@/lib/utils";
import { wrapYear } from "@/lib/wrap";

// Per-student data: render on request.
export const instant = false;

export default async function DashboardPage({ searchParams }: PageProps<"/">) {
  const { userId } = await requireUser();
  const sp = await searchParams;
  const thisYear = new Date().getFullYear();
  const requested = Number(sp.year);
  const year = Number.isInteger(requested) && requested >= 2000 && requested <= thisYear + 1 ? requested : thisYear;
  const [d, candidate] = await Promise.all([getDashboard(userId, year), getCandidateProfile(userId)]);
  const questions = questionChecklist(candidate);
  const m = d.metrics;
  const wrap = wrapYear(d.today);

  const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);
  const responseRate = pct(m.responded, m.response_base);
  const rateThis = pct(m.responded_this_month, m.base_this_month);
  const rateLast = pct(m.responded_last_month, m.base_last_month);

  const cards = [
    { label: "Total applications", value: m.total, icon: "applied" as BrandIconName, delta: m.this_month, deltaLabel: "this month", plain: true },
    { label: "Applied this month", value: m.this_month, icon: "calendar" as BrandIconName, cur: m.this_month, prev: m.last_month },
    { label: "Interviews", value: m.interviews, icon: "interview" as BrandIconName, cur: m.interviews_this_month, prev: m.interviews_last_month, hint: "reached an interview" },
    { label: "Recruiter callbacks", value: m.callbacks, icon: "reminder" as BrandIconName, cur: m.callbacks_this_month, prev: m.callbacks_last_month },
    { label: "Rejections", value: m.rejections, icon: "rejected" as BrandIconName, cur: m.rejections_this_month, prev: m.rejections_last_month, invert: true },
    { label: "Active applications", value: m.active, icon: "inbox" as BrandIconName, hint: "awaiting an outcome" },
    { label: "Response rate", value: `${responseRate}%`, icon: "target" as BrandIconName, cur: rateThis, prev: rateLast, unit: "pts", hint: "of submitted, excl. withdrawn" },
    { label: "Current streak", value: `${d.streaks.current} days`, icon: "streak" as BrandIconName, hint: `best ${d.streaks.longest} days`, accent: true },
  ];

  const s = d.streaks;
  const headline =
    s.current === 0
      ? "Log one meaningful step today to start a new streak."
      : !s.activeToday
        ? `Keep your ${s.current}-day streak alive — log something today.`
        : s.current >= s.longest && s.current > 1
          ? `New record: ${s.current} days in a row!`
          : s.longest - s.current === 1
            ? "One more day to beat your record!"
            : `You're on a ${s.current}-day streak!`;
  const quote = MOTIVATION[new Date(d.today + "T00:00:00Z").getUTCDate() % MOTIVATION.length];

  const weekPct = Math.min(100, Math.round((d.week.contributions / d.profile.weeklyActivityGoal) * 100));
  const monthPct = Math.min(100, Math.round((d.month.contributions / d.profile.monthlyActivityGoal) * 100));

  const pipelineTotal = d.pipeline.reduce((a, p) => a + p.n, 0);
  const firstName = d.profile.name.split(" ")[0];

  return (
    <div className="space-y-6">
      {wrap && (
        <Link href="/wrap" className="flex items-center gap-4 rounded-xl bg-[#2BFF88] px-5 py-4 text-[#0A0A0A] transition-opacity hover:opacity-90">
          <span className="min-w-0 flex-1">
            <span className="block text-lg leading-tight font-bold tracking-tight">Your {wrap} Wrap is here</span>
            <span className="block text-sm">Your year in 30 seconds, with music. Watch, save or share it until 31 December.</span>
          </span>
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[#0A0A0A] text-[#2BFF88]"><Play className="ml-0.5 size-5 fill-current" /></span>
        </Link>
      )}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">
            {new Date(d.today + "T00:00:00Z").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })}
          </p>
          <Greeting name={firstName} nudge={s.activeToday ? "nice work today." : "ready for today's square?"} first={anotherQuote()} />
        </div>
      </div>

      <QuestionsNudge answered={questions.answered} total={questions.total} />

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4 [&>*]:min-w-0">
        {cards.map((c) => {
          const diff = c.cur !== undefined && c.prev !== undefined ? Math.round((c.cur - c.prev) * 10) / 10 : null;
          const good = diff === null ? null : c.invert ? diff <= 0 : diff >= 0;
          return (
            <div key={c.label} className="surface group rounded-xl border border-border p-4 transition-colors hover:border-foreground/15">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-medium">{c.label}</span>
                <BrandIcon name={c.icon} className={cn("size-[18px]", c.accent && "text-[#FFB020]")} dot={false} />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums">{c.value}</p>
              <div className="mt-1 h-4 text-xs text-muted-foreground">
                {diff === 0 ? (
                  <span>No change vs last month</span>
                ) : diff !== null ? (
                  <span className="inline-flex items-center gap-0.5">
                    <span className={cn("inline-flex items-center", good ? "text-emerald-400" : "text-rose-400")}>
                      {diff >= 0 ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />}
                      {diff > 0 ? "+" : ""}{diff}{c.unit ? ` ${c.unit}` : ""}
                    </span>
                    &nbsp;vs last month
                  </span>
                ) : c.plain ? (
                  <span><span className={cn(c.delta ? "text-emerald-400" : "")}>+{c.delta}</span> {c.deltaLabel}</span>
                ) : (
                  c.hint
                )}
              </div>
            </div>
          );
        })}
      </section>

      <Heatmap days={d.heatmap} year={d.year} years={d.years} today={d.today} streaks={s} />

      <section className="grid gap-4 lg:grid-cols-3 [&>*]:min-w-0">
        <div className="surface rounded-xl border border-border p-5">
          <div className="flex items-center gap-3">
            <div className="grid size-11 place-items-center rounded-lg bg-[#FFB020]/10 text-[#FFB020] ring-1 ring-[#FFB020]/25">
              <BrandIcon name="streak" className="size-6" dot={false} />
            </div>
            <div>
              <p className="font-semibold">{headline}</p>
              <p className="text-sm text-muted-foreground">{quote}</p>
            </div>
          </div>
          <div className="mt-5 grid grid-cols-3 divide-x divide-border rounded-lg border border-border text-center">
            <Mini label="Current" value={s.current} />
            <Mini label="Longest" value={s.longest} icon={<Trophy className="size-3.5 text-amber-400" />} />
            <Mini label="Active days" value={s.totalActiveDays} />
          </div>
        </div>

        <div className="surface rounded-xl border border-border p-5">
          <WeeklyReport
            compact
            week={d.weekly}
            goals={{
              applications: d.profile.weeklyApplicationGoal, portals: d.profile.weeklyPortalGoal,
              recruiter: d.profile.weeklyRecruiterGoal, assessments: d.profile.weeklyAssessmentGoal, prep: d.profile.weeklyPrepGoal,
            }}
          />
          <div className="mt-4 border-t border-border pt-3">
            <Goal label="Weekly activity" value={d.week.contributions} goal={d.profile.weeklyActivityGoal} pct={weekPct} />
            <div className="mt-3"><Goal label="Monthly activity" value={d.month.contributions} goal={d.profile.monthlyActivityGoal} pct={monthPct} /></div>
          </div>
          <Link href="/settings" className="mt-3 inline-block text-xs text-muted-foreground hover:text-foreground">Adjust goals →</Link>
        </div>

        <div className="surface rounded-xl border border-border p-5">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">Pipeline</h3>
            <Link href="/applications?view=board" className="text-xs text-muted-foreground hover:text-foreground">Open board →</Link>
          </div>
          {pipelineTotal === 0 && (
            <p className="mt-4 text-sm text-muted-foreground">No applications yet. Add one and it shows up here by status.</p>
          )}
          <div className={cn("mt-4 flex h-2.5 overflow-hidden rounded-full bg-secondary", pipelineTotal === 0 && "hidden")}>
            {STATUSES.map((st) => {
              const n = d.pipeline.find((p) => p.status === st.key)?.n ?? 0;
              return n ? <div key={st.key} style={{ width: `${(n / pipelineTotal) * 100}%`, background: st.color }} title={`${st.label}: ${n}`} /> : null;
            })}
          </div>
          <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
            {STATUSES.map((st) => {
              const n = d.pipeline.find((p) => p.status === st.key)?.n ?? 0;
              if (!n) return null;
              return (
                <li key={st.key}>
                  <Link href={`/applications?status=${st.key}`} className="flex items-center gap-2 text-muted-foreground hover:text-foreground">
                    <span className="size-2 rounded-full" style={{ background: st.color }} />
                    <span className="flex-1 truncate">{st.label}</span>
                    <span className="tabular-nums text-foreground">{n}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <div className="surface rounded-xl border border-border p-5">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 font-semibold"><BrandIcon name="reminder" className="text-muted-foreground" /> Follow-ups</h3>
            <Link href="/applications?sort=followup" className="text-xs text-muted-foreground hover:text-foreground">All →</Link>
          </div>
          {d.followUps.length === 0 ? (
            <p className="mt-6 text-sm text-muted-foreground">No follow-ups scheduled. Add a follow-up date when you apply.</p>
          ) : (
            <ul className="mt-3 divide-y divide-border">
              {d.followUps.map((f) => {
                const overdue = f.nextFollowUp! < d.today;
                const isToday = f.nextFollowUp === d.today;
                return (
                  <li key={f.id} className="flex items-center gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{f.company}</p>
                      <p className="truncate text-xs text-muted-foreground">{f.title}</p>
                    </div>
                    <StatusBadge status={f.status} />
                    <span className={cn("w-20 text-right text-xs tabular-nums", overdue ? "text-rose-400" : isToday ? "text-amber-400" : "text-muted-foreground")}>
                      {isToday ? "Today" : new Date(f.nextFollowUp! + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="surface rounded-xl border border-border p-5">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">Recent activity</h3>
            <Link href="/activity" className="text-xs text-muted-foreground hover:text-foreground">Activity log →</Link>
          </div>
          {d.recent.length === 0 ? (
            <p className="mt-6 text-sm text-muted-foreground">Nothing yet. Add an application or log an activity to light up your first square.</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {d.recent.map((a) => (
                <li key={a.id} className="flex items-start gap-3">
                  <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: activityMeta(a.type).color }} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{a.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {activityMeta(a.type).short} · {relTime(a.occurred_at)}{a.is_auto ? " · auto" : ""}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}

function relTime(ts: string) {
  const diff = (Date.now() - new Date(ts).getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 7 * 86400) return `${Math.floor(diff / 86400)}d ago`;
  return new Date(ts).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function Mini({ label, value, icon }: { label: string; value: number; icon?: React.ReactNode }) {
  return (
    <div className="py-3">
      <p className="flex items-center justify-center gap-1 text-xl font-semibold tabular-nums">{value}{icon}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

function Goal({ label, value, goal, pct }: { label: string; value: number; goal: number; pct: number }) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className="tabular-nums"><span className={cn(pct >= 100 && "text-primary")}>{value}</span><span className="text-muted-foreground"> / {goal}</span></span>
      </div>
      <Progress value={pct} className="h-1.5" />
    </div>
  );
}
