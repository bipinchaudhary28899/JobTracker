"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { Check, CircleAlert, Copy, ExternalLink, FlaskConical, ImagePlus, Trash2 } from "lucide-react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { NativeSelect } from "@/components/native-select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DRAFT_STATUSES, FEATURES, FEW, checkDates, compared, dayText, draftStatusLabel, extremes, groups, median, num, outcome, plural, sortDrafts, times, whenText,
  type Compared, type Draft, type Finding, type FindingTopic, type Group, type LinkedinData, type Post,
} from "@/lib/linkedin";
import { deleteDraftAction, updateDraftAction } from "@/lib/linkedin-actions";
import { safe } from "@/lib/safe-call";
import { cn } from "@/lib/utils";

const NONE = "n/a";
const shown = (n: number | null) => (n === null ? NONE : num(n));

/** LinkedIn posts: what goes out next and what it tests, what worked so far, and every post. */
export function LinkedinView({ data: d }: { data: LinkedinData }) {
  const drafts = useMemo(() => sortDrafts(d.drafts), [d.drafts]);
  const open = drafts.filter((x) => x.status !== "posted" && x.status !== "dropped").length;
  const [tab, setTab] = useState(drafts.length || !d.posts.length ? "drafts" : "analysis");
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">LinkedIn Posts</h1>
        <p className="text-sm text-muted-foreground">What goes out next, what each post tests, and what worked so far. Only you can see this.</p>
      </div>
      {!d.posts.length && !d.drafts.length ? <Empty /> : (
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="drafts">Next posts {open || ""}</TabsTrigger>
            <TabsTrigger value="analysis">Analysis</TabsTrigger>
            <TabsTrigger value="posts">All posts {d.posts.length || ""}</TabsTrigger>
          </TabsList>
          <TabsContent value="drafts" className="mt-4 space-y-4">
            {drafts.length ? drafts.map((x) => <DraftCard key={x.id} d={x} posts={d.posts} today={d.today} />)
              : <Note>No drafts yet. Ask Claude to draft your next post: it saves it here, with what it took care of and what it tests.</Note>}
          </TabsContent>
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

// ---------------------------------------------------------------- drafts

const STATUS_TONE: Record<Draft["status"], string> = {
  draft: "text-amber-700 dark:text-amber-400", approved: "text-emerald-700 dark:text-emerald-400", scheduled: "text-emerald-700 dark:text-emerald-400",
  posted: "text-muted-foreground", dropped: "text-muted-foreground",
};

function DraftCard({ d, posts, today }: { d: Draft; posts: Post[]; today: string }) {
  const [pending, start] = useTransition();
  const [asking, setAsking] = useState(false);
  const [uploading, setUploading] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const result = outcome(d, posts), checks = checkDates(d);
  const image = `/api/linkedin/drafts/${d.id}/image?v=${d.version}`;
  const run = (call: ReturnType<typeof updateDraftAction>, done: string) => start(async () => {
    const r = await safe(call);
    if (r.ok) toast.success(done); else toast.error(r.error);
  });
  const upload = async (f: File) => {
    if (f.size > 3_000_000) return toast.error("The picture is larger than 3 MB.");
    setUploading(true);
    try {
      const r = await (await fetch(`/api/linkedin/drafts/${d.id}/image`, { method: "PUT", body: f })).json() as { ok: boolean; error?: string };
      if (!r.ok) return toast.error(r.error ?? "Couldn't save the picture.");
      toast.success("Picture saved");
      window.location.reload();
    } catch {
      toast.error("Couldn't save the picture. Check your connection and try again.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <article className="surface rounded-xl border border-border p-5" aria-labelledby={`t-${d.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">{d.plannedAt ? whenText(d.plannedAt) : "No time chosen yet"} <span aria-hidden>·</span> <span className={cn("font-medium", STATUS_TONE[d.status])}>{draftStatusLabel(d.status)}</span></p>
          <h2 id={`t-${d.id}`} className="mt-0.5 font-semibold">{d.title}</h2>
        </div>
        <div className="flex items-center gap-2">
          <NativeSelect className="w-52" aria-label={`Status of ${d.title}`} value={d.status} disabled={pending}
            onChange={(e) => run(updateDraftAction(d.id, { status: e.target.value }), `Marked: ${draftStatusLabel(e.target.value)}`)}>
            {DRAFT_STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </NativeSelect>
          <Button size="icon" variant="ghost" className="text-muted-foreground" aria-label={`Delete ${d.title}`} onClick={() => setAsking(true)}><Trash2 /></Button>
        </div>
      </div>

      <div className="mt-4 grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
        <div className="space-y-4">
          <section>
            <h3 className="text-sm font-medium">Taken care of</h3>
            <ul className="mt-2 space-y-1.5 text-sm">
              {d.care.map((c, i) => (
                <li key={i} className="flex gap-2">
                  <Check className="mt-0.5 size-4 shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden />
                  <span><span className="font-medium">{c.label}:</span> <span className="text-muted-foreground">{c.text}</span></span>
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-lg border border-border bg-muted/50 p-3 text-sm">
            <h3 className="flex items-center gap-1.5 font-medium"><FlaskConical className="size-4" aria-hidden /> Being tested</h3>
            {d.test ? (
              <>
                <p className="mt-1.5">{d.test.what}</p>
                <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-muted-foreground">
                  {d.test.against && <><dt>Compared with</dt><dd className="text-foreground">{d.test.against}</dd></>}
                  {d.test.beat !== null && <><dt>To beat</dt><dd className="text-foreground tabular-nums">{plural(d.test.beat, "impression")}</dd></>}
                  {checks.length > 0 && <><dt>Check on</dt><dd className="text-foreground">{checks.map(dayText).join(", ")}</dd></>}
                </dl>
              </>
            ) : <p className="mt-1.5 text-muted-foreground">Nothing. This post repeats what already worked.</p>}
            {(result || d.result) && (
              <div className="mt-3 border-t border-border pt-2">
                <p className="font-medium">Result</p>
                {result && <p className="mt-0.5">{result.text}</p>}
                {d.result && <p className="mt-0.5 whitespace-pre-wrap">{d.result}</p>}
              </div>
            )}
            {!result && d.status === "posted" && checks.some((c) => c <= today) && <p className="mt-2 text-muted-foreground">Time to check. {d.postUrl ? "Ask Claude to read the numbers of this post." : "Add the post's link below, then ask Claude to read its numbers."}</p>}
          </section>

          {d.why && <section className="text-sm"><h3 className="font-medium">Why this post</h3><p className="mt-1 text-muted-foreground">{d.why}</p></section>}
          {d.checkFirst && (
            <section className="text-sm">
              <h3 className="flex items-center gap-1.5 font-medium"><CircleAlert className="size-4 text-amber-700 dark:text-amber-400" aria-hidden /> Check before you approve</h3>
              <p className="mt-1 text-muted-foreground">{d.checkFirst}</p>
            </section>
          )}
          {d.status === "posted" && <PostLink d={d} pending={pending} onSave={(postUrl) => run(updateDraftAction(d.id, { postUrl }), "Link saved")} />}
        </div>

        <div className="space-y-3">
          <div className="rounded-lg border border-border p-4">
            <p className="text-sm break-words whitespace-pre-wrap">{d.body}</p>
            {/* eslint-disable-next-line @next/next/no-img-element -- private and per student: the image optimizer can't fetch it */}
            {d.hasImage && <a href={image} target="_blank" rel="noreferrer"><img src={image} alt={`Picture for ${d.title}`} loading="lazy" className="mt-4 max-h-96 rounded-md border border-border" /></a>}
          </div>
          {d.firstComment && <p className="text-sm break-words"><span className="font-medium">First comment:</span> <span className="text-muted-foreground">{d.firstComment}</span></p>}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => navigator.clipboard.writeText(d.body).then(() => toast.success("Text copied"), () => toast.error("Couldn't copy. Select the text instead."))}><Copy /> Copy text</Button>
            <Button size="sm" variant="outline" disabled={uploading} onClick={() => file.current?.click()}><ImagePlus /> {uploading ? "Saving…" : d.hasImage ? "Change picture" : "Add picture"}</Button>
            <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" aria-label="Picture"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload(f); }} />
          </div>
        </div>
      </div>

      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this draft?</AlertDialogTitle>
            <AlertDialogDescription>Its text, picture and notes are removed from JobTracker for good. Nothing changes on LinkedIn. To keep the notes, mark it as dropped instead.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={pending} onClick={() => run(deleteDraftAction(d.id), "Draft deleted")}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </article>
  );
}

function PostLink({ d, pending, onSave }: { d: Draft; pending: boolean; onSave: (url: string | null) => void }) {
  const [url, setUrl] = useState(d.postUrl ?? "");
  return (
    <form className="space-y-1.5 text-sm" onSubmit={(e) => { e.preventDefault(); onSave(url.trim() || null); }}>
      <label htmlFor={`u-${d.id}`} className="font-medium">Link of the post</label>
      <div className="flex gap-2">
        <Input id={`u-${d.id}`} type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.linkedin.com/posts/…" />
        <Button type="submit" variant="outline" disabled={pending || url.trim() === (d.postUrl ?? "")}>Save</Button>
      </div>
    </form>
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
  const at = (n: number) => `${((Math.log10(Math.max(n, 1)) - low) / (high - low)) * 100}%`;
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
  if (!posts.length) return <Note>No posts saved yet.</Note>;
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
