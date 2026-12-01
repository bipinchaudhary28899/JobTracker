"use client";

import { BrandIcon } from "@/components/brand-icons";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toCsv, type CsvValue } from "@/lib/csv";

export type ExportSection = { key: string; title: string; header: string[]; rows: CsvValue[][] };

function download(csv: string, filename: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Exports what the analytics page shows (for the selected range) as CSV, built in the browser. */
export function AnalyticsExport({ sections, rangeLabel, from, to }: {
  sections: ExportSection[]; rangeLabel: string; from: string; to: string;
}) {
  const stamp = `${from}-to-${to}`;
  const meta: CsvValue[][] = [["JobTracker analytics", rangeLabel, `Applications submitted ${from} to ${to}`]];
  const one = (s: ExportSection) => download(toCsv([s.header, ...s.rows]), `jobtracker-analytics-${s.key}-${stamp}.csv`);
  const all = () => {
    const rows: CsvValue[][] = [...meta];
    for (const s of sections) rows.push([], [s.title], s.header, ...s.rows);
    download(toCsv(rows), `jobtracker-analytics-${stamp}.csv`);
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm"><BrandIcon name="download" dot={false} /> Export CSV</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="text-xs text-muted-foreground">{rangeLabel}</DropdownMenuLabel>
        <DropdownMenuItem onSelect={all}>Everything (one file)</DropdownMenuItem>
        <DropdownMenuSeparator />
        {sections.map((s) => <DropdownMenuItem key={s.key} onSelect={() => one(s)}>{s.title}</DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
