"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const short = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

/** One number per week as bars, with the same numbers in a table underneath. */
export function WeekChart({ rows, unit }: { rows: { week: string; n: number }[]; /** What is counted, for the tooltip: "applications". */ unit: string }) {
  if (rows.every((r) => !r.n)) return <p className="flex h-44 items-center justify-center text-sm text-muted-foreground">Nothing in the last {rows.length} weeks.</p>;
  return (
    <>
      <div className="h-44" aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 4, right: 0, bottom: 0, left: -20 }} barCategoryGap={2}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="week" tickFormatter={short} stroke="var(--muted-foreground)" fontSize={11} tickLine={false} axisLine={false} minTickGap={24} />
            <YAxis allowDecimals={false} stroke="var(--muted-foreground)" fontSize={11} tickLine={false} axisLine={false} />
            <Tooltip
              contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }}
              labelStyle={{ color: "var(--foreground)" }} itemStyle={{ color: "var(--foreground)" }}
              cursor={{ fill: "color-mix(in oklab, var(--foreground) 5%, transparent)" }}
              labelFormatter={(w) => `Week of ${short(String(w))}`}
              formatter={(v) => [Number(v).toLocaleString("en-IN"), unit]}
            />
            <Bar dataKey="n" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-2 text-xs text-muted-foreground">
        <summary className="w-fit cursor-pointer hover:text-foreground">Show as a table</summary>
        <table className="mt-2 w-full max-w-xs">
          <thead><tr className="text-left"><th className="py-1 font-medium">Week of</th><th className="py-1 text-right font-medium">{unit}</th></tr></thead>
          <tbody>{[...rows].reverse().map((r) => <tr key={r.week} className="border-t border-border"><td className="py-1">{short(r.week)}</td><td className="py-1 text-right tabular-nums">{r.n}</td></tr>)}</tbody>
        </table>
      </details>
    </>
  );
}
