"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { num, SegmentBadge } from "@/components/admin/parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { pct, type Person, SEGMENTS, type Segment, segmentOf, share } from "@/lib/admin-stats";
import { cn } from "@/lib/utils";

type Row = Person & { help: string | null };
type Show = Segment | "all" | "help";

/** What each column sorts by. Null (not known) always goes last. */
const SORTS = {
  name: (p: Row) => p.name.toLowerCase(),
  joined: (p: Row) => p.joinedAt,
  active: (p: Row) => (p.numbers?.idleDays == null ? null : -p.numbers.idleDays),
  sent: (p: Row) => p.numbers?.sent ?? null,
  sent30: (p: Row) => p.numbers?.sent30 ?? null,
  callbacks: (p: Row) => p.numbers?.callbacks ?? null,
  rate: (p: Row) => (p.numbers ? share(p.numbers.callbacks, p.numbers.sent) : null),
  interviews: (p: Row) => p.numbers?.interviews ?? null,
  offers: (p: Row) => p.numbers?.offers ?? null,
  streak: (p: Row) => p.numbers?.streak ?? null,
} satisfies Record<string, (p: Row) => string | number | null>;
type SortKey = keyof typeof SORTS;

const COLUMNS: { key: SortKey; label: string; right?: boolean }[] = [
  { key: "name", label: "Person" }, { key: "active", label: "Last active" }, { key: "sent", label: "Sent", right: true },
  { key: "sent30", label: "Last 30 days", right: true }, { key: "callbacks", label: "Callbacks", right: true },
  { key: "rate", label: "Callback rate", right: true }, { key: "interviews", label: "Interviews", right: true },
  { key: "offers", label: "Offers", right: true }, { key: "streak", label: "Streak", right: true }, { key: "joined", label: "Joined" },
];
const PAGE = 100;

const lastActive = (d: number | null) => (d === null ? "Never" : d === 0 ? "Today" : d === 1 ? "Yesterday" : `${num(d)} days ago`);

export function PeopleTable({ people, start }: { people: Row[]; start: Show }) {
  const [query, setQuery] = useState("");
  const [show, setShow] = useState<Show>(start);
  const [sort, setSort] = useState<{ key: SortKey; down: boolean }>({ key: "active", down: true });
  const [limit, setLimit] = useState(PAGE);

  const filters: { key: Show; label: string; n: number }[] = [
    { key: "all", label: "Everyone", n: people.length },
    ...(Object.keys(SEGMENTS) as Segment[]).map((k) => ({ key: k, label: SEGMENTS[k].label, n: people.filter((p) => segmentOf(p) === k).length })),
    { key: "help", label: "Might need help", n: people.filter((p) => p.help).length },
  ];

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const by = SORTS[sort.key];
    return people
      .filter((p) => (show === "all" || (show === "help" ? p.help : segmentOf(p) === show)) && (!q || `${p.name} ${p.email}`.toLowerCase().includes(q)))
      .sort((a, b) => {
        const x = by(a), y = by(b);
        if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
        return (x < y ? -1 : x > y ? 1 : 0) * (sort.down ? -1 : 1);
      });
  }, [people, query, show, sort]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name or email" aria-label="Search people" className="h-9 w-full sm:w-60" />
        {filters.filter((f) => f.n > 0 || f.key === "all" || f.key === show).map((f) => (
          <button
            key={f.key} type="button" aria-pressed={show === f.key} onClick={() => setShow(f.key)}
            className={cn("rounded-full border border-border px-3 py-1 text-xs font-medium text-muted-foreground hover:text-foreground", show === f.key && "border-primary bg-accent text-accent-foreground")}
          >
            {f.label} <span className="tabular-nums">{num(f.n)}</span>
          </button>
        ))}
      </div>

      <div className="surface overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[1040px] text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr className="border-b border-border">
              {COLUMNS.map((c) => {
                const on = sort.key === c.key;
                return (
                  <th key={c.key} aria-sort={on ? (sort.down ? "descending" : "ascending") : undefined} className={cn("px-3 py-2.5 font-medium whitespace-nowrap first:pl-5 last:pr-5", c.right && "text-right")}>
                    <button
                      type="button" className={cn("inline-flex items-center gap-1 hover:text-foreground", on && "text-foreground")}
                      onClick={() => setSort({ key: c.key, down: on ? !sort.down : c.key !== "name" })}
                    >
                      {c.label}{on && (sort.down ? <ArrowDown className="size-3" /> : <ArrowUp className="size-3" />)}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.slice(0, limit).map((p) => {
              const n = p.numbers;
              const cell = (v: string | number | undefined) => (
                <td className="px-3 py-2.5 text-right tabular-nums">{v === undefined ? <span className="text-muted-foreground">—</span> : typeof v === "number" ? num(v) : v}</td>
              );
              return (
                <tr key={p.id} className="hover:bg-accent/50">
                  <td className="max-w-[260px] py-2.5 pr-3 pl-5">
                    <Link href={`/admin/people/${p.id}`} className="block truncate font-medium hover:underline">{p.name}</Link>
                    <span className="block truncate text-xs text-muted-foreground">{p.email}</span>
                    {show === "help" && p.help && <span className="block text-xs">{p.help}</span>}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <SegmentBadge segment={segmentOf(p)} />
                    {n && n.idleDays !== null && <span className="mt-0.5 block text-xs text-muted-foreground">{lastActive(n.idleDays)}</span>}
                  </td>
                  {cell(n?.sent)}{cell(n?.sent30)}{cell(n?.callbacks)}{cell(n ? pct(n.callbacks, n.sent) : undefined)}
                  {cell(n?.interviews)}{cell(n?.offers)}{cell(n ? `${n.streak}d` : undefined)}
                  <td className="py-2.5 pr-5 pl-3 whitespace-nowrap text-muted-foreground">{p.joined}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-5 text-sm text-muted-foreground">Nobody matches.</p>}
      </div>
      {rows.length > limit && <Button variant="outline" size="sm" onClick={() => setLimit(limit + PAGE)}>Show more ({num(rows.length - limit)} left)</Button>}
    </div>
  );
}
