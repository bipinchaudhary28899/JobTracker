"use client";

import Link from "next/link";
import { useMemo } from "react";
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { AnalyticsExport, type ExportSection } from "@/components/analytics-export";
import { WeeklyReport, type WeeklyGoals } from "@/components/weekly-report";
import { STATUSES, roundMeta, statusMeta } from "@/lib/constants";
import { getTrack, roleGroup } from "@/lib/tracks";
import { cn } from "@/lib/utils";

type AppRow = {
  company: string; title: string; role_category: string | null; salary_max_lpa: number | null; salary_min_lpa: number | null;
  tech_stack: string[]; callback: boolean; interviewed: boolean; responded: boolean; offered: boolean; portal: string | null;
};

type Props = {
  range: string;
  by: string;
  track: string;
  from: string;
  today: string;
  trend: { bucket: string; applications: number; responses: number; interviews: number }[];
  funnel: Record<string, number>;
  statuses: { status: string; n: number }[];
  apps: AppRow[];
  roundStats: { round_type: string; total: number; passed: number; failed: number; pending: number; avg_difficulty: number | null }[];
  topics: { topic: string; n: number }[];
  week: { start: string; current: Record<string, number>; previous: Record<string, number> };
  goals: WeeklyGoals;
  discovered: Record<string, number>;
  /** "Why am I not getting shortlisted?" and the effect of each platform, rendered on the server. */
  shortlist: React.ReactNode;
};

const axis = { stroke: "var(--muted-foreground)", fontSize: 11, tickLine: false, axisLine: false };
const tooltipStyle = {
  contentStyle: { background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 },
  labelStyle: { color: "var(--foreground)" },
  cursor: { fill: "color-mix(in oklab, var(--foreground) 5%, transparent)" },
};
const pctNum = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const pct = (a: number, b: number) => (b ? `${pctNum(a, b)}%` : "—");

const RANGE_LABELS: Record<string, string> = { "30d": "30 days", "90d": "90 days", "6m": "6 months", "1y": "1 year", all: "All time" };

function group(apps: AppRow[], key: (a: AppRow) => string | string[] | null) {
  const m = new Map<string, { n: number; callbacks: number; interviews: number; responses: number; offers: number }>();
  for (const a of apps) {
    const keys = key(a);
    for (const k of Array.isArray(keys) ? keys : keys ? [keys] : []) {
      const g = m.get(k) ?? { n: 0, callbacks: 0, interviews: 0, responses: 0, offers: 0 };
      g.n++;
      if (a.callback) g.callbacks++;
      if (a.interviewed) g.interviews++;
      if (a.responded) g.responses++;
      if (a.offered) g.offers++;
      m.set(k, g);
    }
  }
  return [...m.entries()].map(([label, g]) => ({ label, ...g })).sort((x, y) => y.n - x.n);
}

function salaryBand(a: AppRow) {
  const v = a.salary_max_lpa ?? a.salary_min_lpa;
  if (v == null) return "Not disclosed";
  if (v < 15) return "Under 15 LPA";
  if (v < 25) return "15–25 LPA";
  if (v < 40) return "25–40 LPA";
  return "40+ LPA";
}
const BAND_ORDER = ["Under 15 LPA", "15–25 LPA", "25–40 LPA", "40+ LPA", "Not disclosed"];

export function AnalyticsCharts(p: Props) {
  const { funnel } = p;
  const platforms = useMemo(() => group(p.apps, (a) => a.portal ?? "Unknown source"), [p.apps]);
  const companies = useMemo(
    () => group(p.apps, (a) => a.company).filter((c) => c.responses > 0)
      .sort((x, y) => y.responses - x.responses || pctNum(y.responses, y.n) - pctNum(x.responses, x.n)).slice(0, 8),
    [p.apps],
  );
  const track = getTrack(p.track);
  const families = useMemo(() => group(p.apps, (a) => roleGroup(p.track, a.role_category, a.title)), [p.apps, p.track]);
  const bands = useMemo(
    () => group(p.apps, salaryBand).sort((x, y) => BAND_ORDER.indexOf(x.label) - BAND_ORDER.indexOf(y.label)),
    [p.apps],
  );
  const stacks = useMemo(() => group(p.apps, (a) => a.tech_stack).slice(0, 12), [p.apps]);

  const bestPlatform = [...platforms].filter((x) => x.n >= 3)
    .sort((x, y) => y.interviews - x.interviews || pctNum(y.interviews, y.n) - pctNum(x.interviews, x.n))[0];
  const bestRole = [...families].filter((f) => f.n >= 3).sort((x, y) => pctNum(y.callbacks, y.n) - pctNum(x.callbacks, x.n))[0];
  const backend = families.find((f) => f.label === "Backend");
  const fullstack = families.find((f) => f.label === "Full Stack");

  const steps = [
    { key: "tracked", label: "Tracked" },
    { key: "applied", label: "Applied" },
    { key: "contacted", label: "Recruiter contact" },
    { key: "assessment", label: "Assessment" },
    { key: "technical", label: track.coreRoundLabel },
    { key: "offer", label: "Offer" },
  ];
  const top = Math.max(funnel.tracked, funnel.applied, 1);
  const donut = STATUSES.map((s) => ({ name: s.label, key: s.key, value: p.statuses.find((x) => x.status === s.key)?.n ?? 0 })).filter((d) => d.value);
  const fmtBucket = (b: string) =>
    new Date(b + "T00:00:00Z").toLocaleDateString(
      "en-US",
      p.by === "month" ? { month: "short", year: "2-digit", timeZone: "UTC" } : { month: "short", day: "numeric", timeZone: "UTC" },
    );

  const kpis = [
    { label: "Response rate", value: pct(funnel.responded, funnel.response_base), hint: "Any recruiter response ÷ submitted (excl. withdrawn)" },
    { label: "Assessment rate", value: pct(funnel.assessment, funnel.applied), hint: "Reached an online test or assignment ÷ submitted" },
    { label: `${track.coreRoundLabel} rate`, value: pct(funnel.technical, funnel.applied), hint: "Reached a core interview round ÷ submitted" },
    { label: "Interview → offer", value: pct(funnel.offer, funnel.interview), hint: "Offers ÷ applications that reached an interview" },
    { label: "Offers", value: String(funnel.offer), hint: `from ${funnel.applied} applications` },
  ];
  const exportSections: ExportSection[] = [
    { key: "kpis", title: "KPIs", header: ["Metric", "Value", "Definition"], rows: kpis.map((k) => [k.label, k.value, k.hint]) },
    {
      key: "funnel", title: "Funnel", header: ["Stage", "Applications", "% of applied"],
      rows: steps.map((s) => [s.label, funnel[s.key] ?? 0, s.key === "tracked" ? "" : pct(funnel[s.key] ?? 0, funnel.applied)]),
    },
    {
      key: "trend", title: `Trend (by ${p.by})`, header: ["Period start", "Applications", "Got a response", "Reached interview"],
      rows: p.trend.map((t) => [t.bucket, t.applications, t.responses, t.interviews]),
    },
    {
      key: "platforms", title: "Platform performance",
      header: ["Platform", "Jobs found (all time)", "Applied", "Callbacks", "Interviews", "Offers", "Callback rate", "Interview rate"],
      rows: platforms.map((x) => [x.label, p.discovered[x.label] ?? "", x.n, x.callbacks, x.interviews, x.offers, pct(x.callbacks, x.n), pct(x.interviews, x.n)]),
    },
  ];

  const qs = (k: string, v: string) => {
    const params = new URLSearchParams({ range: p.range, by: p.by, [k]: v });
    if (k === "range") params.delete("by");
    return `/analytics?${params}`;
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Analytics</h1>
          <p className="text-sm text-muted-foreground">
            Applications submitted since{" "}
            {new Date(p.from + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented items={Object.entries(RANGE_LABELS).map(([k, l]) => ({ key: k, label: l, href: qs("range", k) }))} active={p.range} />
          <AnalyticsExport sections={exportSections} rangeLabel={RANGE_LABELS[p.range] ?? p.range} from={p.from} to={p.today} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5 [&>*]:min-w-0">
        {kpis.map((k, i) => (
          <Kpi key={k.label} label={k.label} value={k.value} hint={k.hint} className={i === kpis.length - 1 ? "col-span-2 md:col-span-1" : undefined} />
        ))}
      </div>

      {p.shortlist}

      <Card
        title="Application trend"
        subtitle="Applications per period, and how many got a response or reached an interview"
        action={<Segmented items={["day", "week", "month"].map((b) => ({ key: b, label: b[0].toUpperCase() + b.slice(1), href: qs("by", b) }))} active={p.by} small />}
      >
        <div className="h-64">
          <ResponsiveContainer>
            <BarChart data={p.trend} margin={{ left: -20, right: 4, top: 8 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="bucket" {...axis} tickFormatter={fmtBucket} minTickGap={24} />
              <YAxis {...axis} allowDecimals={false} />
              <Tooltip {...tooltipStyle} labelFormatter={(b) => `${p.by === "week" ? "Week of " : ""}${fmtBucket(String(b))}`} />
              <Legend iconType="circle" iconSize={7} wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="applications" name="Applications" fill="var(--chart-1)" radius={[3, 3, 0, 0]} />
              <Bar dataKey="responses" name="Got a response" fill="var(--chart-2)" radius={[3, 3, 0, 0]} />
              <Bar dataKey="interviews" name="Reached interview" fill="var(--chart-3)" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-5 [&>*]:min-w-0">
        <Card title="Application funnel" subtitle="Applications that ever reached each stage" className="lg:col-span-3">
          <div className="space-y-2.5">
            {steps.map((s, i) => {
              const v = funnel[s.key] ?? 0;
              const base = i === 0 ? null : i === 1 ? funnel.tracked : funnel.applied;
              return (
                <div key={s.key} className="flex items-center gap-3">
                  <span className="w-36 shrink-0 text-sm text-muted-foreground">{s.label}</span>
                  <div className="relative h-7 flex-1 overflow-hidden rounded-md bg-secondary/60">
                    <div className="h-full rounded-md bg-gradient-to-r from-primary/70 to-primary/40 transition-[width] duration-700" style={{ width: `${Math.max((v / top) * 100, v ? 2 : 0)}%` }} />
                    <span className="absolute inset-y-0 left-2.5 flex items-center text-xs font-medium tabular-nums">{v}</span>
                  </div>
                  <span className="w-14 text-right text-xs tabular-nums text-muted-foreground">{base !== null ? pct(v, base) : ""}</span>
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Applied is a share of tracked jobs; later stages are a share of applications submitted.</p>
        </Card>
        <Card title="Status distribution" className="lg:col-span-2">
          <div className="h-64">
            <ResponsiveContainer>
              <PieChart>
                <Pie data={donut} dataKey="value" nameKey="name" innerRadius={58} outerRadius={88} paddingAngle={2} stroke="none">
                  {donut.map((d) => <Cell key={d.key} fill={statusMeta(d.key).color} />)}
                </Pie>
                <Tooltip {...tooltipStyle} />
                <Legend iconType="circle" iconSize={7} wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <section>
        <h2 className="mb-3 text-sm font-medium text-muted-foreground">Your questions, answered</h2>
        <div className="grid gap-3 md:grid-cols-3 [&>*]:min-w-0">
          <Answer
            q="Which platform gives me the most interview calls?"
            a={bestPlatform ? bestPlatform.label : "Not enough data"}
            d={bestPlatform ? `${bestPlatform.interviews} interviews from ${bestPlatform.n} applications (${pct(bestPlatform.interviews, bestPlatform.n)})` : "Needs 3+ applications on one platform"}
          />
          {p.track === "software" && backend && fullstack ? (
            <Answer
              q="Are backend roles getting more responses than full stack?"
              a={pctNum(backend.callbacks, backend.n) >= pctNum(fullstack.callbacks, fullstack.n) ? "Yes, backend leads" : "No, full stack leads"}
              d={`Backend ${pct(backend.callbacks, backend.n)} callbacks (${backend.n} apps) vs full stack ${pct(fullstack.callbacks, fullstack.n)} (${fullstack.n})`}
            />
          ) : (
            <Answer
              q="Which role category gets the most callbacks?"
              a={bestRole ? bestRole.label : "Not enough data"}
              d={bestRole ? `${pct(bestRole.callbacks, bestRole.n)} callback rate across ${bestRole.n} applications` : "Set role categories on 3+ applications to compare"}
            />
          )}
          <Answer
            q="What share of applications lead to an assessment?"
            a={pct(funnel.assessment, funnel.applied)}
            d={`${funnel.assessment} reached an assessment · ${funnel.technical} reached a ${track.coreRoundLabel.toLowerCase()}`}
          />
        </div>
      </section>

      <Card title="Platform performance" subtitle="Callbacks and interviews by where you applied">
        <div className="h-60">
          <ResponsiveContainer>
            <BarChart data={platforms.slice(0, 10)} margin={{ left: -20, right: 4, top: 8 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="label" {...axis} interval={0} tickFormatter={(n: string) => n.replace(" Careers", "").replace(" Jobs", "").replace("YC Work at a Startup", "YC")} />
              <YAxis {...axis} allowDecimals={false} />
              <Tooltip {...tooltipStyle} />
              <Legend iconType="circle" iconSize={7} wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="n" name="Applications" fill="var(--chart-2)" radius={[3, 3, 0, 0]} />
              <Bar dataKey="callbacks" name="Callbacks" fill="var(--chart-1)" radius={[3, 3, 0, 0]} />
              <Bar dataKey="interviews" name="Interviews" fill="var(--chart-3)" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-4 overflow-x-auto scrollbar-thin">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                {["Platform", "Jobs found (all time)", "Applied", "Callbacks", "Interviews", "Offers", "Callback rate"].map((h) => (
                  <th key={h} className="py-2 pr-3 font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {platforms.map((x) => (
                <tr key={x.label} className="border-b border-border/50 last:border-0">
                  <td className="py-2 pr-3 font-medium">{x.label}</td>
                  <td className="py-2 pr-3 tabular-nums text-muted-foreground">{p.discovered[x.label] ?? "—"}</td>
                  <td className="py-2 pr-3 tabular-nums">{x.n}</td>
                  <td className="py-2 pr-3 tabular-nums">{x.callbacks}</td>
                  <td className="py-2 pr-3 tabular-nums">{x.interviews}</td>
                  <td className="py-2 pr-3 tabular-nums">{x.offers}</td>
                  <td className="py-2 pr-3"><RateBar value={pctNum(x.callbacks, x.n)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
        <Card title="Role category" subtitle="Callback and interview rate by role">
          <RateList rows={families.map((f) => ({ label: f.label, n: f.n, hits: f.callbacks, extra: `${pct(f.interviews, f.n)} interview` }))} />
        </Card>
        <Card title="Salary range vs interviews" subtitle="Which bands turn into interviews">
          <RateList rows={bands.map((b) => ({ label: b.label, n: b.n, hits: b.interviews, unit: "interview" }))} />
        </Card>
        <Card title="Most responsive companies" subtitle="Companies that replied, rejections included">
          <RateList rows={companies.map((c) => ({ label: c.label, n: c.n, hits: c.responses, unit: "responded" }))} />
        </Card>
        <Card title={`${track.skillLabel} demand`} subtitle="What you applied for most, with callback rate">
          <RateList rows={stacks.map((s) => ({ label: s.label, n: s.n, hits: s.callbacks }))} />
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-5 [&>*]:min-w-0">
        <Card title="Interview rounds" subtitle="Pass rate by round type" className="lg:col-span-3">
          {p.roundStats.length === 0 ? (
            <p className="text-sm text-muted-foreground">Log interview rounds from an application&apos;s detail panel to see pass rates.</p>
          ) : (
            <div className="space-y-2.5">
              {[...p.roundStats].sort((a, b) => b.total - a.total).map((r) => {
                const decided = r.passed + r.failed;
                return (
                  <div key={r.round_type} className="flex items-center gap-3 text-sm">
                    <span className="w-24 shrink-0 truncate sm:w-36">{roundMeta(r.round_type).short}</span>
                    <div className="flex h-2 min-w-10 flex-1 overflow-hidden rounded-full bg-secondary">
                      <div className="bg-emerald-500" style={{ width: `${(r.passed / r.total) * 100}%` }} />
                      <div className="bg-rose-500" style={{ width: `${(r.failed / r.total) * 100}%` }} />
                      <div className="bg-amber-500/60" style={{ width: `${(r.pending / r.total) * 100}%` }} />
                    </div>
                    <span className="shrink-0 text-right text-xs whitespace-nowrap tabular-nums text-muted-foreground">
                      {decided ? `${pct(r.passed, decided)} pass` : "pending"} · {r.total} round{r.total > 1 ? "s" : ""}
                      {r.avg_difficulty ? ` · ★${r.avg_difficulty}` : ""}
                    </span>
                  </div>
                );
              })}
              <p className="pt-1 text-xs text-muted-foreground">
                <span className="text-emerald-400">■</span> passed <span className="ml-2 text-rose-400">■</span> not cleared{" "}
                <span className="ml-2 text-amber-400">■</span> pending · pass rate counts decided rounds only
              </p>
            </div>
          )}
        </Card>
        <Card title="Topics tested" subtitle="What interviewers keep asking you" className="lg:col-span-2">
          {p.topics.length === 0 ? (
            <p className="text-sm text-muted-foreground">Add topics to interview rounds to see patterns.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {p.topics.map((t) => (
                <span key={t.topic} className="rounded-md border border-border px-2 py-1" style={{ fontSize: `${Math.min(15, 11 + t.n)}px` }}>
                  {t.topic} <span className="text-muted-foreground">{t.n}</span>
                </span>
              ))}
            </div>
          )}
        </Card>
      </div>

      <section className="surface rounded-xl border border-border p-5">
        <WeeklyReport week={p.week} goals={p.goals} />
      </section>

      {p.by === "day" && p.trend.length > 0 && (
        <Card title="Daily responses" subtitle="Responses received from applications submitted each day">
          <div className="h-44">
            <ResponsiveContainer>
              <LineChart data={p.trend} margin={{ left: -20, right: 8, top: 8 }}>
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis dataKey="bucket" {...axis} tickFormatter={fmtBucket} minTickGap={24} />
                <YAxis {...axis} allowDecimals={false} />
                <Tooltip {...tooltipStyle} />
                <Line dataKey="responses" name="Responses" stroke="var(--chart-2)" dot={false} strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}
    </div>
  );
}

function Segmented({ items, active, small }: { items: { key: string; label: string; href: string }[]; active: string; small?: boolean }) {
  return (
    <div className="flex flex-wrap rounded-md border border-border p-0.5">
      {items.map((i) => (
        <Link
          key={i.key}
          href={i.href}
          scroll={false}
          className={cn(
            "rounded px-2.5 py-1 transition-colors", small ? "text-xs" : "text-sm",
            i.key === active ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {i.label}
        </Link>
      ))}
    </div>
  );
}

function RateBar({ value }: { value: number }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-secondary">
        <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(value, 100)}%` }} />
      </div>
      <span className="tabular-nums text-muted-foreground">{value}%</span>
    </div>
  );
}

function RateList({ rows }: { rows: { label: string; n: number; hits: number; extra?: string; unit?: string }[] }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">Not enough data yet.</p>;
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => {
        const rate = r.n ? (r.hits / r.n) * 100 : 0;
        return (
          <li key={r.label} className="flex items-center gap-3 text-sm">
            <span className="w-28 shrink-0 truncate sm:w-32">{r.label}</span>
            <div className="h-1.5 min-w-12 flex-1 overflow-hidden rounded-full bg-secondary">
              <div className="h-full rounded-full bg-primary transition-[width] duration-700" style={{ width: `${rate}%` }} />
            </div>
            <span className="shrink-0 text-right text-xs whitespace-nowrap tabular-nums text-muted-foreground">
              <span className="text-foreground">{Math.round(rate)}%</span> {r.unit ?? "callback"} · {r.n} apps
              {r.extra ? <span className="hidden sm:inline"> · {r.extra}</span> : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function Card({ title, subtitle, className, action, children }: {
  title: string; subtitle?: string; className?: string; action?: React.ReactNode; children: React.ReactNode;
}) {
  return (
    <section className={cn("surface rounded-xl border border-border p-5", className)}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">{title}</h2>
          {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        {action}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Kpi({ label, value, hint, className }: { label: string; value: string; hint: string; className?: string }) {
  return (
    <div className={cn("surface rounded-xl border border-border p-4", className)}>
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

function Answer({ q, a, d }: { q: string; a: string; d: string }) {
  return (
    <div className="surface rounded-xl border border-border p-4">
      <p className="text-xs text-muted-foreground">{q}</p>
      <p className="mt-2 font-semibold">{a}</p>
      <p className="mt-1 text-xs text-muted-foreground">{d}</p>
    </div>
  );
}
