"use client";

import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { STATUSES, statusMeta } from "@/lib/constants";

type Props = {
  trend: { week: string; applications: number; responses: number }[];
  funnel: Record<string, number>;
  statuses: { status: string; n: number }[];
  roles: { role: string; applications: number; callbacks: number; interviews: number }[];
  stacks: { tech: string; applications: number; callbacks: number }[];
  platforms: { name: string; discovered: number; applications: number; callbacks: number; interviews: number; offers: number; rate: number }[];
};

const axis = { stroke: "var(--muted-foreground)", fontSize: 11, tickLine: false, axisLine: false };
const tooltipStyle = {
  contentStyle: { background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 },
  labelStyle: { color: "var(--foreground)" },
  cursor: { fill: "oklch(1 0 0 / 4%)" },
};
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 1000) / 10}%` : "—");

export function AnalyticsCharts({ trend, funnel, statuses, roles, stacks, platforms }: Props) {
  const steps = [
    { key: "tracked", label: "Tracked" },
    { key: "applied", label: "Applied" },
    { key: "contacted", label: "Recruiter contact" },
    { key: "assessment", label: "Assessment" },
    { key: "interview", label: "Interview" },
    { key: "offer", label: "Offer" },
  ];
  const top = Math.max(funnel.tracked, 1);
  const submitted = funnel.applied;

  const donut = STATUSES.map((s) => ({ name: s.label, key: s.key, value: statuses.find((x) => x.status === s.key)?.n ?? 0 })).filter((d) => d.value);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Analytics</h1>
        <p className="text-sm text-muted-foreground">Where your effort turns into responses.</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Kpi label="Response rate" value={pct(funnel.responded, funnel.response_base)} hint="Got any recruiter response (rejections included) ÷ submitted, excluding withdrawn" />
        <Kpi label="Interview conversion" value={pct(funnel.interview, submitted)} hint="Reached an interview ÷ applications submitted" />
        <Kpi label="Offer conversion" value={pct(funnel.offer, funnel.interview)} hint="Offers ÷ applications that reached an interview" />
      </div>

      <Card title="Applications per week" subtitle="Last 26 weeks · applications vs. those that got a recruiter response">
        <div className="h-64">
          <ResponsiveContainer>
            <BarChart data={trend} margin={{ left: -20, right: 4, top: 8 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="week" {...axis} tickFormatter={(w: string) => new Date(w + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })} interval={3} />
              <YAxis {...axis} allowDecimals={false} />
              <Tooltip {...tooltipStyle} labelFormatter={(w) => `Week of ${new Date(String(w) + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}`} />
              <Bar dataKey="applications" name="Applications" fill="var(--chart-1)" radius={[3, 3, 0, 0]} />
              <Bar dataKey="responses" name="Got a response" fill="var(--chart-2)" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-5">
        <Card title="Application funnel" subtitle="Applications that ever reached each stage" className="lg:col-span-3">
          <div className="space-y-2.5">
            {steps.map((s, i) => {
              const v = funnel[s.key] ?? 0;
              const prev = i ? funnel[steps[i - 1].key] ?? 0 : null;
              return (
                <div key={s.key} className="flex items-center gap-3">
                  <span className="w-32 shrink-0 text-sm text-muted-foreground">{s.label}</span>
                  <div className="relative h-7 flex-1 overflow-hidden rounded-md bg-secondary/60">
                    <div
                      className="h-full rounded-md bg-gradient-to-r from-primary/70 to-primary/40 transition-[width] duration-700"
                      style={{ width: `${Math.max((v / top) * 100, v ? 2 : 0)}%` }}
                    />
                    <span className="absolute inset-y-0 left-2.5 flex items-center text-xs font-medium tabular-nums">{v}</span>
                  </div>
                  <span className="w-14 text-right text-xs tabular-nums text-muted-foreground">{prev !== null ? pct(v, prev) : ""}</span>
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Percentages are conversion from the previous stage.</p>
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

      <Card title="Platform performance" subtitle="Which portals turn applications into callbacks">
        <div className="h-64">
          <ResponsiveContainer>
            <BarChart data={platforms.slice(0, 10)} margin={{ left: -20, right: 4, top: 8 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="name" {...axis} interval={0} tickFormatter={(n: string) => n.replace(" Careers", "").replace(" Jobs", "")} />
              <YAxis {...axis} allowDecimals={false} />
              <Tooltip {...tooltipStyle} />
              <Legend iconType="circle" iconSize={7} wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="applications" name="Applications" fill="var(--chart-2)" radius={[3, 3, 0, 0]} />
              <Bar dataKey="callbacks" name="Callbacks" fill="var(--chart-1)" radius={[3, 3, 0, 0]} />
              <Bar dataKey="interviews" name="Interviews" fill="var(--chart-3)" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-4 overflow-x-auto scrollbar-thin">
          <table className="w-full min-w-[620px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                {["Platform", "Jobs found", "Applied", "Callbacks", "Interviews", "Offers", "Callback rate"].map((h) => (
                  <th key={h} className="py-2 pr-3 font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {platforms.map((p) => (
                <tr key={p.name} className="border-b border-border/50 last:border-0">
                  <td className="py-2 pr-3 font-medium">{p.name}</td>
                  <td className="py-2 pr-3 tabular-nums text-muted-foreground">{p.discovered}</td>
                  <td className="py-2 pr-3 tabular-nums">{p.applications}</td>
                  <td className="py-2 pr-3 tabular-nums">{p.callbacks}</td>
                  <td className="py-2 pr-3 tabular-nums">{p.interviews}</td>
                  <td className="py-2 pr-3 tabular-nums">{p.offers}</td>
                  <td className="py-2 pr-3">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-secondary">
                        <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(p.rate, 100)}%` }} />
                      </div>
                      <span className="tabular-nums text-muted-foreground">{p.applications ? `${p.rate}%` : "—"}</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Callback rate by role" subtitle="Which role categories get responses">
          <RateList rows={roles.map((r) => ({ label: r.role, n: r.applications, hits: r.callbacks, extra: `${r.interviews} interviews` }))} />
        </Card>
        <Card title="Tech stack demand" subtitle="Stacks you applied for most, with callback rate">
          <RateList rows={stacks.map((s) => ({ label: s.tech, n: s.applications, hits: s.callbacks }))} />
        </Card>
      </div>
    </div>
  );
}

function RateList({ rows }: { rows: { label: string; n: number; hits: number; extra?: string }[] }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">Not enough data yet.</p>;
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => {
        const rate = r.n ? (r.hits / r.n) * 100 : 0;
        return (
          <li key={r.label} className="flex items-center gap-3 text-sm">
            <span className="w-40 shrink-0 truncate">{r.label}</span>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-secondary">
              <div className="h-full rounded-full bg-primary" style={{ width: `${rate}%` }} />
            </div>
            <span className="w-28 text-right text-xs tabular-nums text-muted-foreground">
              {Math.round(rate)}% of {r.n}{r.extra ? ` · ${r.extra}` : ""}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function Card({ title, subtitle, className, children }: { title: string; subtitle?: string; className?: string; children: React.ReactNode }) {
  return (
    <section className={`surface rounded-xl border border-border p-5 ${className ?? ""}`}>
      <h2 className="font-semibold">{title}</h2>
      {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="surface rounded-xl border border-border p-4">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}
