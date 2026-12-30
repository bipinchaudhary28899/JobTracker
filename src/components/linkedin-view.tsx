"use client";

import { useMemo, useState } from "react";
import { ExternalLink } from "lucide-react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { NativeSelect } from "@/components/native-select";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  FEATURES, FEW, compared, dayText, extremes, groups, median, num, plural, times, whenText,
  type Compared, type Finding, type FindingTopic, type Group, type LinkedinData, type Post,
} from "@/lib/linkedin";
import { cn } from "@/lib/utils";

const NONE = "n/a";
const shown = (n: number | null) => (n === null ? NONE : num(n));

/** LinkedIn analysis: what worked so far, and every post behind the numbers. */
export function LinkedinView({ data: d }: { data: LinkedinData }) {
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">LinkedIn Analysis</h1>
        <p className="text-sm text-muted-foreground">What worked so far, and every post behind the numbers. Only you can see this.</p>
      </div>
      {!d.posts.length ? <Empty /> : (
        <Tabs defaultValue="analysis">
          <TabsList>
            <TabsTrigger value="analysis">Analysis</TabsTrigger>
            <TabsTrigger value="posts">All posts {d.posts.length}</TabsTrigger>
          </TabsList>
          <TabsContent value="analysis" className="mt-4"><Analysis d={d} /></TabsContent>
          <TabsContent value="posts" className="mt-4"><AllPosts posts={d.posts} /></TabsContent>
        </Tabs>
      )}
    </div>
  );
}

const Note = ({ children }: { children: React.ReactNode }) => (
  <p className="surface rounded-xl border border-dashed border-border px-6 py-10 text-center text-sm text-muted-foreground">{children}</p>
);
function Empty() {
  return (
    <Note>
      Nothing here yet. JobTracker can&apos;t read LinkedIn by itself. Connect Claude under Settings, AI connections, then ask it to
      &ldquo;analyse my LinkedIn posts and save them in JobTracker&rdquo;.
    </Note>
  );
}

// ---------------------------------------------------------------- analysis

const Findings = ({ of, all }: { of: FindingTopic; all: Finding[] }) => {
  const own = all.filter((f) => f.about === of);
  return own.length ? (
    <ul className="space-y-2 text-sm">
      {own.map((f) => <li key={f.title}><span className="font-medium">{f.title}</span> <span className="text-muted-foreground">{f.text}</span></li>)}
    </ul>
  ) : null;
};

function Analysis({ d }: { d: LinkedinData }) {
  const ready = useMemo(() => compared(d.posts), [d.posts]);
  const all = d.report?.findings ?? [], followers = d.report?.followers ?? [];
  if (!ready.length) return <Note>Not enough posts with settled numbers yet.</Note>;
  const { best, weakest } = extremes(ready);
  const middle = Math.round(median(ready.map((p) => p.impressions))!);
  const young = d.posts.length - ready.length;
  const [theme, ...others] = FEATURES;
  const first = followers[0], last = followers[followers.length - 1];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Posts compared" value={num(ready.length)} note={young ? `${young} too new or without numbers` : `Since ${dayText(ready[ready.length - 1].postedAt)}`} />
        <Tile label="Middle post" value={num(middle)} note="Impressions: half did better, half worse" />
        <Tile label="Best post" value={num(best[0].impressions)} note={dayText(best[0].postedAt)} />
        <Tile label="Followers" value={last ? num(last[1]) : NONE} note={first && last ? `${num(first[1])} on ${dayText(first[0])}` : "Not saved yet"} />
      </div>

      <Section title="What to take from it">
        <Findings of="summary" all={all} />
        <p className="text-xs text-muted-foreground">
          {d.report && `Read on ${dayText(d.report.readOn)}. `}These are patterns in your own posts, not proof. Nobody outside LinkedIn can see why it spreads a post.
        </p>
      </Section>

      <Section title={theme.title} sub="Each dot is one post. The line is the middle post of that theme. The scale grows in steps, so 10,000 is not drawn ten times as far as 1,000.">
        <DotChart rows={groups(ready, theme)} posts={ready} />
        <Findings of="theme" all={all} />
      </Section>

      <Section title="Your best posts, and the likely reasons"><Ranked posts={best} /><Findings of="best" all={all} /></Section>
      <Section title="Your weakest posts, and the likely reasons"><Ranked posts={weakest} /><Findings of="weakest" all={all} /></Section>

      <div className="grid items-start gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        {others.map((f) => {
          const rows = groups(ready, f);
          return rows.length > 1 ? <Section key={f.key} title={f.title}><FeatureTable rows={rows} /><Findings of={f.key} all={all} /></Section> : null;
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        &ldquo;Nearby&rdquo; compares a post with the 20 posts closest to it in time, because your reach changed over the months: 1.00x is the same, 2.00x is double.
        A group with fewer than {FEW} posts says little.
      </p>

      {followers.length > 1 && (
        <Section title="Followers">
          <FollowerChart rows={followers} />
          <Findings of="followers" all={all} />
        </Section>
      )}
      {all.some((f) => f.about === "limits") && <Section title="How sure this is"><Findings of="limits" all={all} /></Section>}
    </div>
  );
}

function Section({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="surface space-y-4 rounded-xl border border-border p-5" aria-label={title}>
      <div>
        <h2 className="font-semibold">{title}</h2>
        {sub && <p className="mt-0.5 text-sm text-muted-foreground">{sub}</p>}
      </div>
      {children}
    </section>
  );
}
function Tile({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="surface rounded-xl border border-border p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums sm:text-2xl">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{note}</p>
    </div>
  );
}

const TICKS = [10, 100, 1000, 10_000, 100_000, 1_000_000];

/** One row per theme on a scale that grows in steps, since one post can reach a hundred times another. */
function DotChart({ rows, posts }: { rows: Group[]; posts: Compared[] }) {
  const [over, setOver] = useState<Compared | null>(null);
  const low = Math.log10(Math.max(1, Math.min(...rows.map((r) => r.low)) * 0.8)), high = Math.log10(Math.max(...rows.map((r) => r.high)) * 1.25);
  // Rounded, because the server and the browser can work out a different last digit and React then reports a mismatch.
  const at = (n: number) => `${Math.round(((Math.log10(Math.max(n, 1)) - low) / (high - low)) * 10_000) / 100}%`;
  const ticks = TICKS.filter((t) => Math.log10(t) >= low && Math.log10(t) <= high);
  const text = over ? `${over.opening} · ${num(over.impressions)} impressions, ${dayText(over.postedAt)}` : "Point at a dot, or tap it, to see the post.";
  return (
    <div onMouseLeave={() => setOver(null)}>
      <p className="mb-3 truncate text-xs text-muted-foreground" aria-hidden>{text}</p>
      <ul className="space-y-1">
        {rows.map((r) => (
          <li key={r.label} className="sm:grid sm:grid-cols-[13rem_1fr] sm:items-center sm:gap-4">
            <p className="text-sm">
              {r.label} <span className="block text-xs text-muted-foreground tabular-nums">{plural(r.posts, "post")}, middle {num(r.middle)}, {num(r.low)} to {num(r.high)}</span>
            </p>
            <div className="relative h-9" aria-hidden>
              {ticks.map((t) => <span key={t} className="absolute inset-y-0 w-px bg-border" style={{ left: at(t) }} />)}
              {posts.filter((p) => p.theme === r.label).map((p) => (
                <button key={p.id} type="button" tabIndex={-1} onMouseEnter={() => setOver(p)} onClick={() => setOver(p)}
                  className="group absolute top-1/2 grid size-6 -translate-1/2 place-items-center" style={{ left: at(p.impressions) }}>
                  <span className={cn("size-2.5 rounded-full border border-card bg-chart-2 opacity-80", over?.id === p.id && "scale-150 opacity-100")} />
                </button>
              ))}
              <span className="pointer-events-none absolute inset-y-1 w-1 -translate-x-1/2 rounded-full bg-foreground ring-2 ring-card" style={{ left: at(r.middle) }} />
            </div>
          </li>
        ))}
      </ul>
      <div className="relative mt-1 h-4 text-xs text-muted-foreground tabular-nums sm:ml-56" aria-hidden>
        {ticks.map((t) => <span key={t} className="absolute -translate-x-1/2" style={{ left: at(t) }}>{num(t)}</span>)}
      </div>
    </div>
  );
}

function FeatureTable({ rows }: { rows: Group[] }) {
  const top = Math.max(...rows.map((r) => r.middle));
  return (
    <table className="w-full text-sm">
      <thead><tr className="text-left text-xs text-muted-foreground"><th className="pb-1 font-medium">Group</th><th className="pb-1 text-right font-medium">Posts</th><th className="pb-1 pl-4 font-medium">Middle post</th><th className="pb-1 text-right font-medium">Nearby</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.label} className={cn("border-t border-border/50", r.posts < FEW && "text-muted-foreground")}>
            <td className="py-1.5 pr-2 first-letter:uppercase">{r.label}</td>
            <td className="py-1.5 text-right tabular-nums">{r.posts}</td>
            <td className="w-2/5 py-1.5 pl-4">
              <span className="block text-xs tabular-nums">{num(r.middle)}</span>
              <span className={cn("mt-0.5 block h-1.5 rounded-r-full bg-chart-2", r.posts < FEW && "opacity-50")} style={{ width: `${(r.middle / top) * 100}%` }} aria-hidden />
            </td>
            <td className="py-1.5 text-right tabular-nums">{times(r.nearby)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Ranked({ posts }: { posts: Compared[] }) {
  return (
    <ol className="divide-y divide-border">
      {posts.map((p) => (
        <li key={p.id} className="gap-4 py-3 first:pt-0 last:pb-0 sm:flex">
          <p className="w-20 shrink-0 text-lg font-semibold tabular-nums">{num(p.impressions)}</p>
          <div className="min-w-0 text-sm">
            <PostTitle p={p} />
            <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
              {[whenText(p.postedAt), p.strangers !== null && `${p.strangers}% strangers`, p.saves !== null && plural(p.saves, "save"), p.reactions !== null && plural(p.reactions, "reaction"),
                p.followers !== null && plural(p.followers, "follower")].filter(Boolean).join(" · ")}
            </p>
            {p.why && <p className="mt-1.5">{p.why}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}
const PostTitle = ({ p }: { p: Post }) => (
  <a href={p.url} target="_blank" rel="noreferrer" className="font-medium break-words hover:underline">{p.opening} <ExternalLink className="inline size-3 text-muted-foreground" aria-label="Opens LinkedIn" /></a>
);

function FollowerChart({ rows }: { rows: [string, number][] }) {
  const data = rows.map(([day, total]) => ({ day, total }));
  return (
    <div className="h-52" role="img" aria-label={`Total followers, from ${num(rows[0][1])} on ${dayText(rows[0][0])} to ${num(rows[rows.length - 1][1])} on ${dayText(rows[rows.length - 1][0])}`}>
      <ResponsiveContainer>
        <LineChart data={data} margin={{ left: -8, right: 8, top: 6 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="day" stroke="var(--muted-foreground)" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(x) => dayText(String(x)).slice(0, -5)} minTickGap={40} />
          <YAxis stroke="var(--muted-foreground)" fontSize={11} tickLine={false} axisLine={false} domain={["auto", "auto"]} tickFormatter={(x) => num(Number(x))} />
          <Tooltip contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }}
            labelStyle={{ color: "var(--foreground)" }} itemStyle={{ color: "var(--foreground)" }} labelFormatter={(x) => dayText(String(x))} formatter={(x) => [num(Number(x)), "Followers"]} />
          <Line dataKey="total" stroke="var(--chart-2)" strokeWidth={2} dot={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

// ---------------------------------------------------------------- all posts

const COLUMNS: { key: "postedAt" | "impressions" | "strangers" | "followers" | "viewers" | "reactions" | "realComments" | "reposts" | "saves" | "sends" | "words"; label: string }[] = [
  { key: "impressions", label: "Impressions" }, { key: "strangers", label: "Strangers" }, { key: "followers", label: "Followers" }, { key: "viewers", label: "Profile views" },
  { key: "reactions", label: "Reactions" }, { key: "realComments", label: "Comments by others" }, { key: "reposts", label: "Reposts" }, { key: "saves", label: "Saves" }, { key: "sends", label: "Sends" },
  { key: "words", label: "Words" }, { key: "postedAt", label: "Posted" },
];

function AllPosts({ posts }: { posts: Post[] }) {
  const [theme, setTheme] = useState(""), [find, setFind] = useState("");
  const [sort, setSort] = useState<{ key: (typeof COLUMNS)[number]["key"]; down: boolean }>({ key: "postedAt", down: true });
  const themes = useMemo(() => [...new Set(posts.map((p) => p.theme))].sort(), [posts]);
  const rows = useMemo(() => {
    const word = find.trim().toLowerCase();
    return posts.filter((p) => (!theme || p.theme === theme) && (!word || `${p.opening} ${p.hashtags.join(" ")}`.toLowerCase().includes(word))).sort((a, b) => {
      const [x, y] = [a[sort.key], b[sort.key]];
      // What LinkedIn doesn't show goes last, whichever way it's sorted.
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
      return (x < y ? -1 : x > y ? 1 : 0) * (sort.down ? -1 : 1);
    });
  }, [posts, theme, find, sort]);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Input className="h-9 w-full sm:w-64" placeholder="Find by first line or hashtag" aria-label="Find a post" value={find} onChange={(e) => setFind(e.target.value)} />
        <NativeSelect className="w-full sm:w-64" aria-label="Theme" value={theme} onChange={(e) => setTheme(e.target.value)}>
          <option value="">All themes</option>
          {themes.map((t) => <option key={t}>{t}</option>)}
        </NativeSelect>
      </div>
      <div className="surface overflow-x-auto rounded-xl border border-border scrollbar-thin">
        <table className="w-full min-w-max text-sm">
          <thead>
            <tr className="text-xs text-muted-foreground">
              <th className="p-3 text-left font-medium">Post</th>
              {COLUMNS.map((c) => (
                <th key={c.key} className="p-3 text-right font-medium" aria-sort={sort.key === c.key ? (sort.down ? "descending" : "ascending") : "none"}>
                  <button type="button" className="hover:text-foreground" onClick={() => setSort({ key: c.key, down: sort.key === c.key ? !sort.down : true })}>{c.label}<span aria-hidden>{sort.key === c.key ? (sort.down ? " ↓" : " ↑") : ""}</span></button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id} className="border-t border-border/50 align-top">
                <td className="p-3">
                  <div className="w-64 sm:w-80">
                    <PostTitle p={p} />
                    <p className="mt-0.5 text-xs text-muted-foreground">{[p.theme, p.tone, p.media].filter(Boolean).join(" · ")}</p>
                    {p.hashtags.length > 0 && <p className="mt-0.5 text-xs break-words text-muted-foreground">{p.hashtags.join(" ")}</p>}
                  </div>
                </td>
                {COLUMNS.map((c) => (
                  <td key={c.key} className="p-3 text-right tabular-nums whitespace-nowrap">
                    {c.key === "postedAt" ? whenText(p.postedAt) : c.key === "strangers" && p.strangers !== null ? `${p.strangers}%` : shown(p[c.key] as number | null)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="p-6 text-center text-sm text-muted-foreground">No post fits that.</p>}
      </div>
      <p className="text-xs text-muted-foreground">{NONE}: LinkedIn doesn&apos;t show it for that post.</p>
    </div>
  );
}
