// LinkedIn posts: what goes out next and what it tests, what worked so far, and every post
// (same as the web page). The rules are in ../linkedin.ts.
import * as Clipboard from "expo-clipboard";
import { useMemo, useState } from "react";
import { Alert, FlatList, Image, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Line, Polyline, Rect } from "react-native-svg";
import { api, getServerUrl, getToken } from "../api";
import { BrandIcon } from "../components/BrandIcon";
import { PickerSheet, SelectRow } from "../components/Picker";
import { Text } from "../components/Typography";
import { Button, Card, Chip, ErrorBox, ErrorState, Field, Loading, Muted, SectionTitle, Sheet, useToast } from "../components/ui";
import {
  DRAFT_STATUSES, FEATURES, FEW, checkDates, compared, dayText, draftStatusLabel, extremes, groups, median, num, outcome, plural, sortDrafts, times, whenText,
  type Compared, type Draft, type Finding, type FindingTopic, type Group, type LinkedinData, type Post,
} from "../linkedin";
import { C, getScheme, themed } from "../theme";
import { useLoad } from "../useLoad";
import { useSave } from "../useSave";

const NONE = "n/a";
const TABS = [["drafts", "Next posts"], ["analysis", "Analysis"], ["posts", "All posts"]] as const;
type Tab = (typeof TABS)[number][0];
/** Same blue as the web charts. */
const markColor = () => (getScheme() === "light" ? "#2566c8" : "#3f8fe8");

export function LinkedinScreen() {
  const insets = useSafeAreaInsets();
  const { data: d, error, reload, refreshing, onRefresh } = useLoad(() => api<LinkedinData>("/linkedin"), "Couldn't load your LinkedIn posts.");
  const [picked, setPicked] = useState<Tab | null>(null);
  if (!d && error) return <ErrorState message={error} onRetry={reload} />;
  if (!d) return <Loading />;
  const tab = picked ?? (d.drafts.length || !d.posts.length ? "drafts" : "analysis");
  const drafts = sortDrafts(d.drafts);
  const refresh = <RefreshControl refreshing={refreshing} tintColor={C.primary} colors={[C.primaryText]} progressBackgroundColor={C.primary} onRefresh={onRefresh} />;
  const head = (
    <View style={{ gap: 14 }}>
      <Muted>What goes out next, what each post tests, and what worked so far. Only you can see this.</Muted>
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        {TABS.map(([key, label]) => <Chip key={key} label={label} active={tab === key} onPress={() => setPicked(key)} />)}
      </View>
    </View>
  );
  const pad = { padding: 16, gap: 14, paddingBottom: insets.bottom + 32 };
  if (tab === "posts" && d.posts.length) return <AllPosts posts={d.posts} head={head} pad={pad} refresh={refresh} />;
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView key={tab} contentContainerStyle={pad} refreshControl={refresh} keyboardShouldPersistTaps="handled">
        {head}
        {!d.posts.length && !d.drafts.length ? (
          <Card><Muted style={{ lineHeight: 20 }}>Nothing here yet. JobTracker can&apos;t read LinkedIn by itself. Connect Claude under AI connections, then ask it to &ldquo;analyse my LinkedIn posts and save them in JobTracker&rdquo;.</Muted></Card>
        ) : tab === "drafts" ? (
          drafts.length ? drafts.map((x) => <DraftCard key={x.id} d={x} posts={d.posts} today={d.today} onSaved={reload} />)
            : <Card><Muted style={{ lineHeight: 20 }}>No drafts yet. Ask Claude to draft your next post: it saves it here, with what it took care of and what it tests.</Muted></Card>
        ) : <Analysis d={d} />}
      </ScrollView>
    </View>
  );
}

// ---------------------------------------------------------------- drafts

const statusColor = (s: Draft["status"]) => (s === "draft" ? C.warn : s === "approved" || s === "scheduled" ? C.primary : C.muted);

function DraftCard({ d, posts, today, onSaved }: { d: Draft; posts: Post[]; today: string; onSaved: () => void }) {
  const toast = useToast();
  const [open, setOpen] = useState(false), [picking, setPicking] = useState(false), [linking, setLinking] = useState(false);
  const { saving, message, run } = useSave(onSaved);
  const save = (change: object, done: string) => run(() => api(`/linkedin/drafts/${d.id}`, { method: "PATCH", body: change }), done);
  const result = outcome(d, posts), checks = checkDates(d);
  const remove = () => Alert.alert("Delete this draft?", "Its text, picture and notes are removed from JobTracker for good. Nothing changes on LinkedIn. To keep the notes, mark it as dropped instead.", [
    { text: "Cancel", style: "cancel" },
    { text: "Delete", style: "destructive", onPress: () => void run(() => api(`/linkedin/drafts/${d.id}`, { method: "DELETE" }), "Draft deleted") },
  ]);
  const copy = () => Clipboard.setStringAsync(d.body).then(() => toast("Text copied", "success"), () => toast("Couldn't copy the text.", "error"));
  return (
    <Card style={{ gap: 14 }}>
      <View style={{ gap: 2 }}>
        <Muted style={{ fontSize: 12 }}>{d.plannedAt ? whenText(d.plannedAt) : "No time chosen yet"}</Muted>
        <Text style={st.title} accessibilityRole="header">{d.title}</Text>
        <Text style={{ color: statusColor(d.status), fontSize: 13, fontWeight: "600" }}>{draftStatusLabel(d.status)}</Text>
      </View>

      <View style={{ gap: 7 }}>
        <Text style={st.head}>Taken care of</Text>
        {d.care.map((c, i) => (
          <View key={i} style={{ flexDirection: "row", gap: 8 }}>
            <Text style={{ color: C.primary, fontWeight: "700", lineHeight: 20 }}>✓</Text>
            <Text style={[st.body, { flex: 1, color: C.muted }]}><Text style={[st.body, { fontWeight: "600" }]}>{c.label}: </Text>{c.text}</Text>
          </View>
        ))}
      </View>

      <View style={st.test}>
        <Text style={st.head}>Being tested</Text>
        {d.test ? (
          <>
            <Text style={st.body}>{d.test.what}</Text>
            {d.test.against ? <Fact label="Compared with" text={d.test.against} /> : null}
            {d.test.beat !== null ? <Fact label="To beat" text={plural(d.test.beat, "impression")} /> : null}
            {checks.length ? <Fact label="Check on" text={checks.map(dayText).join(", ")} /> : null}
          </>
        ) : <Muted style={{ lineHeight: 20 }}>Nothing. This post repeats what already worked.</Muted>}
        {result || d.result ? (
          <View style={st.result}>
            <Text style={st.head}>Result</Text>
            {result ? <Text style={st.body}>{result.text}</Text> : null}
            {d.result ? <Text style={st.body}>{d.result}</Text> : null}
          </View>
        ) : null}
        {!result && d.status === "posted" && checks.some((c) => c <= today) ? (
          <Muted style={{ lineHeight: 20 }}>Time to check. {d.postUrl ? "Ask Claude to read the numbers of this post." : "Add the post's link, then ask Claude to read its numbers."}</Muted>
        ) : null}
      </View>

      {open ? (
        <View style={{ gap: 14 }}>
          <View style={st.post}><Text style={st.body} selectable>{d.body}</Text></View>
          {d.hasImage ? (
            <Image source={{ uri: `${getServerUrl()}/api/v1/linkedin/drafts/${d.id}/image?v=${d.version}`, headers: { Authorization: `Bearer ${getToken() ?? ""}` } }}
              style={{ width: "100%", aspectRatio: 4 / 5, borderRadius: 10, backgroundColor: C.surface2 }} resizeMode="contain" accessibilityLabel={`Picture for ${d.title}`} />
          ) : null}
          {d.firstComment ? <Fact label="First comment" text={d.firstComment} /> : null}
          {d.why ? <Fact label="Why this post" text={d.why} /> : null}
          {d.checkFirst ? <Fact label="Check before you approve" text={d.checkFirst} /> : null}
        </View>
      ) : (
        <Text style={[st.body, { color: C.muted }]} numberOfLines={3}>{d.body}</Text>
      )}
      <Pressable onPress={() => setOpen(!open)} hitSlop={10} accessibilityRole="button" accessibilityState={{ expanded: open }} style={{ alignSelf: "flex-start" }}>
        <Text style={st.link}>{open ? "Show less" : d.hasImage ? "Show the whole post and picture" : "Show the whole post"}</Text>
      </Pressable>

      {message ? <ErrorBox message={message} /> : null}
      <SelectRow label="Status" value={draftStatusLabel(d.status)} placeholder="Status" onPress={() => setPicking(true)} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Button title="Copy text" variant="outline" small onPress={copy} disabled={saving} />
        {d.status === "posted" ? <Button title={d.postUrl ? "Change link" : "Add post link"} variant="outline" small onPress={() => setLinking(true)} disabled={saving} /> : null}
        <Button title="Delete" variant="dangerOutline" small onPress={remove} disabled={saving} />
      </View>
      {picking ? (
        <PickerSheet title="Status" none={null} value={d.status} options={DRAFT_STATUSES.map((s) => ({ value: s.key, label: s.label }))} onClose={() => setPicking(false)}
          onPick={(v) => { setPicking(false); if (v && v !== d.status) void save({ status: v }, `Marked: ${draftStatusLabel(v)}`); }} />
      ) : null}
      {linking ? <LinkSheet d={d} onClose={() => setLinking(false)} onSaved={() => { setLinking(false); onSaved(); }} /> : null}
    </Card>
  );
}

function LinkSheet({ d, onClose, onSaved }: { d: Draft; onClose: () => void; onSaved: () => void }) {
  const [url, setUrl] = useState(d.postUrl ?? "");
  const { saving, message, run } = useSave(onSaved);
  return (
    <Sheet visible onClose={onClose} title="Link of the post">
      <View style={{ gap: 14 }}>
        <Field label="LinkedIn link" value={url} onChangeText={setUrl} placeholder="https://www.linkedin.com/posts/…" autoCapitalize="none" autoCorrect={false} keyboardType="url" />
        {message ? <ErrorBox message={message} /> : null}
        <Button title="Save" loading={saving} onPress={() => run(() => api(`/linkedin/drafts/${d.id}`, { method: "PATCH", body: { postUrl: url.trim() || null } }), "Link saved")} />
      </View>
    </Sheet>
  );
}

const Fact = ({ label, text }: { label: string; text: string }) => (
  <View style={{ gap: 1 }}>
    <Muted style={{ fontSize: 12 }}>{label}</Muted>
    <Text style={st.body} selectable>{text}</Text>
  </View>
);

// ---------------------------------------------------------------- analysis

function Findings({ of, all }: { of: FindingTopic; all: Finding[] }) {
  const own = all.filter((f) => f.about === of);
  return own.length ? (
    <View style={{ gap: 9 }}>
      {own.map((f) => <Text key={f.title} style={[st.body, { color: C.muted }]}><Text style={[st.body, { fontWeight: "600" }]}>{f.title}</Text> {f.text}</Text>)}
    </View>
  ) : null;
}

function Analysis({ d }: { d: LinkedinData }) {
  const view = useMemo(() => {
    const ready = compared(d.posts);
    return { ready, ...extremes(ready), tables: FEATURES.map((f) => ({ f, rows: groups(ready, f) })) };
  }, [d]);
  const { ready, best, weakest, tables: [theme, ...others] } = view;
  if (!ready.length) return <Card><Muted>Not enough posts with settled numbers yet.</Muted></Card>;
  const all = d.report?.findings ?? [], followers = d.report?.followers ?? [];
  const first = followers[0], last = followers[followers.length - 1], young = d.posts.length - ready.length;
  return (
    <>
      <View style={st.tiles}>
        <Tile label="Posts compared" value={num(ready.length)} note={young ? `${young} too new or without numbers` : `Since ${dayText(ready[ready.length - 1].postedAt)}`} />
        <Tile label="Middle post" value={num(Math.round(median(ready.map((p) => p.impressions))!))} note="Impressions: half did better, half worse" />
        <Tile label="Best post" value={num(best[0].impressions)} note={dayText(best[0].postedAt)} />
        <Tile label="Followers" value={last ? num(last[1]) : NONE} note={first && last ? `${num(first[1])} on ${dayText(first[0])}` : "Not saved yet"} />
      </View>

      <SectionTitle>What to take from it</SectionTitle>
      <Card style={{ gap: 12 }}>
        <Findings of="summary" all={all} />
        <Muted style={{ fontSize: 12, lineHeight: 17 }}>{d.report ? `Read on ${dayText(d.report.readOn)}. ` : ""}These are patterns in your own posts, not proof. Nobody outside LinkedIn can see why it spreads a post.</Muted>
      </Card>

      <SectionTitle>Theme</SectionTitle>
      <Card style={{ gap: 12 }}>
        <Muted style={{ fontSize: 12, lineHeight: 17 }}>Each dot is one post. The line is the middle post of that theme. The scale grows in steps, so 10,000 is not drawn ten times as far as 1,000.</Muted>
        <DotChart rows={theme.rows} />
        <Findings of="theme" all={all} />
      </Card>

      <SectionTitle>Your best posts, and the likely reasons</SectionTitle>
      <Ranked posts={best} />
      <Findings of="best" all={all} />
      <SectionTitle>Your weakest posts, and the likely reasons</SectionTitle>
      <Ranked posts={weakest} />
      <Findings of="weakest" all={all} />

      {others.filter((t) => t.rows.length > 1).map(({ f, rows }) => (
        <View key={f.key} style={{ gap: 10 }}>
          <SectionTitle>{f.title}</SectionTitle>
          <Card style={{ gap: 12 }}><FeatureRows rows={rows} /><Findings of={f.key} all={all} /></Card>
        </View>
      ))}
      <Muted style={{ fontSize: 12, lineHeight: 17 }}>&ldquo;Nearby&rdquo; compares a post with the 20 posts closest to it in time, because your reach changed over the months: 1.00x is the same, 2.00x is double. A group with fewer than {FEW} posts says little.</Muted>

      {followers.length > 1 ? (
        <>
          <SectionTitle>Followers</SectionTitle>
          <Card style={{ gap: 12 }}><FollowerChart rows={followers} /><Findings of="followers" all={all} /></Card>
        </>
      ) : null}
      {all.some((f) => f.about === "limits") ? <><SectionTitle>How sure this is</SectionTitle><Card><Findings of="limits" all={all} /></Card></> : null}
    </>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <View style={st.tile}>
      <Muted style={{ fontSize: 12 }}>{label}</Muted>
      <Text style={{ color: C.text, fontSize: 20, fontWeight: "700" }} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Muted style={{ fontSize: 12 }}>{note}</Muted>
    </View>
  );
}

const TICKS = [10, 100, 1000, 10_000, 100_000, 1_000_000];

/** One row per theme on a scale that grows in steps, since one post can reach a hundred times another. */
function DotChart({ rows }: { rows: Group[] }) {
  const low = Math.log10(Math.max(1, Math.min(...rows.map((r) => r.low)) * 0.8)), high = Math.log10(Math.max(...rows.map((r) => r.high)) * 1.25);
  const at = (n: number) => `${((Math.log10(Math.max(n, 1)) - low) / (high - low)) * 100}%`;
  const ticks = TICKS.filter((t) => Math.log10(t) >= low && Math.log10(t) <= high), mark = markColor();
  return (
    <View style={{ gap: 10 }}>
      {rows.map((r) => (
        <View key={r.label} accessible accessibilityLabel={`${r.label}: ${plural(r.posts, "post")}, middle ${num(r.middle)}, from ${num(r.low)} to ${num(r.high)}`}>
          <Text style={{ color: C.text, fontSize: 14, fontWeight: "600" }}>{r.label}</Text>
          <Muted style={{ fontSize: 12 }}>{plural(r.posts, "post")}, middle {num(r.middle)}, {num(r.low)} to {num(r.high)}</Muted>
          <Svg width="100%" height={26} style={{ marginTop: 3 }}>
            {ticks.map((t) => <Line key={t} x1={at(t)} x2={at(t)} y1={0} y2={26} stroke={C.border} strokeWidth={1} />)}
            {r.values.map((v, i) => <Circle key={i} cx={at(v)} cy={13} r={5} fill={mark} fillOpacity={0.75} stroke={C.surface} strokeWidth={1} />)}
            <Line x1={at(r.middle)} x2={at(r.middle)} y1={1} y2={25} stroke={C.surface} strokeWidth={8} />
            <Line x1={at(r.middle)} x2={at(r.middle)} y1={1} y2={25} stroke={C.text} strokeWidth={4} />
          </Svg>
        </View>
      ))}
      <View style={{ height: 16 }} importantForAccessibility="no-hide-descendants">
        {ticks.map((t) => <Text key={t} style={[st.tick, { left: at(t) as `${number}%` }]}>{num(t)}</Text>)}
      </View>
    </View>
  );
}

function FeatureRows({ rows }: { rows: Group[] }) {
  const top = Math.max(...rows.map((r) => r.middle)), mark = markColor();
  return (
    <View style={{ gap: 10 }}>
      {rows.map((r) => (
        <View key={r.label} style={{ gap: 3, opacity: r.posts < FEW ? 0.65 : 1 }} accessible accessibilityLabel={`${r.label}: ${plural(r.posts, "post")}, middle ${num(r.middle)}, nearby ${times(r.nearby)}`}>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Text style={{ color: C.text, fontSize: 14, flex: 1 }}>{r.label}</Text>
            <Text style={{ color: C.text, fontSize: 14, fontWeight: "600" }}>{num(r.middle)}</Text>
          </View>
          <Svg width="100%" height={6}><Rect x={0} y={0} width={`${(r.middle / top) * 100}%`} height={6} rx={2} fill={mark} /></Svg>
          <Muted style={{ fontSize: 12 }}>{plural(r.posts, "post")} · {times(r.nearby)} nearby</Muted>
        </View>
      ))}
    </View>
  );
}

const useOpen = () => {
  const toast = useToast();
  return (url: string) => void Linking.openURL(url).catch(() => toast("Couldn't open the link.", "error"));
};
const facts = (p: Post) => [
  whenText(p.postedAt), p.strangers !== null && `${p.strangers}% strangers`, p.saves !== null && plural(p.saves, "save"), p.reactions !== null && plural(p.reactions, "reaction"),
  p.followers !== null && plural(p.followers, "follower"),
].filter(Boolean).join(" · ");

function Ranked({ posts }: { posts: Compared[] }) {
  const open = useOpen();
  return (
    <View style={st.list}>
      {posts.map((p, i) => (
        <Pressable key={p.id} onPress={() => open(p.url)} accessibilityRole="link" accessibilityHint="Opens LinkedIn"
          style={({ pressed }) => [st.row, i === posts.length - 1 && { borderBottomWidth: 0 }, pressed && { backgroundColor: C.surface2 }]}>
          <Text style={{ color: C.text, fontSize: 18, fontWeight: "700" }}>{num(p.impressions)}</Text>
          <Text style={{ color: C.text, fontSize: 14, fontWeight: "600" }}>{p.opening}</Text>
          <Muted style={{ fontSize: 12 }}>{facts(p)}</Muted>
          {p.why ? <Text style={[st.body, { marginTop: 4 }]}>{p.why}</Text> : null}
        </Pressable>
      ))}
    </View>
  );
}

function FollowerChart({ rows }: { rows: [string, number][] }) {
  const values = rows.map((r) => r[1]), low = Math.min(...values), high = Math.max(...values);
  const points = rows.map(([, n], i) => `${(i / (rows.length - 1)) * 300},${96 - ((n - low) / (high - low || 1)) * 92}`).join(" ");
  const [from, to] = [rows[0], rows[rows.length - 1]];
  return (
    <View accessible accessibilityLabel={`Total followers, from ${num(from[1])} on ${dayText(from[0])} to ${num(to[1])} on ${dayText(to[0])}`}>
      <Svg width="100%" height={110} viewBox="0 0 300 100" preserveAspectRatio="none">
        <Line x1={0} x2={300} y1={98} y2={98} stroke={C.border} strokeWidth={1} />
        <Polyline points={points} fill="none" stroke={markColor()} strokeWidth={2} vectorEffect="non-scaling-stroke" />
      </Svg>
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 4 }}>
        <Muted style={{ fontSize: 12 }}>{num(from[1])}, {dayText(from[0])}</Muted>
        <Muted style={{ fontSize: 12 }}>{num(to[1])}, {dayText(to[0])}</Muted>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------- all posts

const SORTS = [
  { value: "postedAt", label: "Newest first" }, { value: "impressions", label: "Most impressions" }, { value: "saves", label: "Most saves" }, { value: "followers", label: "Most followers" },
  { value: "reactions", label: "Most reactions" }, { value: "realComments", label: "Most comments by others" }, { value: "strangers", label: "Most strangers" }, { value: "viewers", label: "Most profile views" },
] as const;
type Sort = (typeof SORTS)[number]["value"];

function AllPosts({ posts, head, pad, refresh }: { posts: Post[]; head: React.ReactNode; pad: object; refresh: React.ReactElement<React.ComponentProps<typeof RefreshControl>> }) {
  const open = useOpen();
  const [sort, setSort] = useState<Sort>("postedAt"), [theme, setTheme] = useState<string | null>(null), [picking, setPicking] = useState<"sort" | "theme" | null>(null);
  const themes = useMemo(() => [...new Set(posts.map((p) => p.theme))].sort(), [posts]);
  const rows = useMemo(() => posts.filter((p) => !theme || p.theme === theme).sort((a, b) => {
    const [x, y] = [a[sort], b[sort]];
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return x < y ? 1 : x > y ? -1 : 0;
  }), [posts, theme, sort]);
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <FlatList data={rows} keyExtractor={(p) => p.id} contentContainerStyle={pad} refreshControl={refresh} initialNumToRender={8}
        ListHeaderComponent={
          <View style={{ gap: 14 }}>
            {head}
            <SelectRow label="Theme" value={theme} placeholder="All themes" onPress={() => setPicking("theme")} />
            <SelectRow label="Sort" value={SORTS.find((s) => s.value === sort)!.label} placeholder="Sort" onPress={() => setPicking("sort")} />
          </View>
        }
        ListFooterComponent={<Muted style={{ fontSize: 12 }}>{NONE}: LinkedIn doesn&apos;t show it for that post.</Muted>}
        renderItem={({ item: p }) => (
          <Pressable onPress={() => open(p.url)} accessibilityRole="link" accessibilityHint="Opens LinkedIn" style={({ pressed }) => pressed && { opacity: 0.75 }}>
            <Card style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", gap: 10 }}>
                <Text style={{ color: C.text, fontSize: 15, fontWeight: "600", flex: 1 }}>{p.opening}</Text>
                <BrandIcon name="chevron" size={16} color={C.faint} dot="transparent" />
              </View>
              <Muted style={{ fontSize: 12 }}>{[whenText(p.postedAt), p.theme, p.media, plural(p.words, "word")].join(" · ")}</Muted>
              <View style={st.numbers}>
                <Num label="Impressions" n={p.impressions} /><Num label="Strangers" n={p.strangers} unit="%" /><Num label="Followers" n={p.followers} /><Num label="Profile views" n={p.viewers} />
                <Num label="Reactions" n={p.reactions} /><Num label="Comments" n={p.realComments} /><Num label="Saves" n={p.saves} /><Num label="Reposts" n={p.reposts} />
              </View>
              {p.hashtags.length ? <Muted style={{ fontSize: 12 }}>{p.hashtags.join(" ")}</Muted> : null}
            </Card>
          </Pressable>
        )}
      />
      {picking === "theme" ? <PickerSheet title="Theme" none="All themes" value={theme} options={themes.map((t) => ({ value: t, label: t }))} onClose={() => setPicking(null)} onPick={(v) => { setTheme(v); setPicking(null); }} /> : null}
      {picking === "sort" ? <PickerSheet title="Sort" none={null} value={sort} options={[...SORTS]} onClose={() => setPicking(null)} onPick={(v) => { if (v) setSort(v as Sort); setPicking(null); }} /> : null}
    </View>
  );
}
const Num = ({ label, n, unit = "" }: { label: string; n: number | null; unit?: string }) => (
  <View style={{ width: "25%" }}>
    <Text style={{ color: C.text, fontSize: 14, fontWeight: "600" }} numberOfLines={1}>{n === null ? NONE : `${num(n)}${unit}`}</Text>
    <Muted style={{ fontSize: 11 }} numberOfLines={1}>{label}</Muted>
  </View>
);

const st = themed(() => ({
  title: { color: C.text, fontSize: 16, fontWeight: "700" },
  head: { color: C.text, fontSize: 14, fontWeight: "700" },
  body: { color: C.text, fontSize: 14, lineHeight: 20 },
  link: { color: C.primary, fontSize: 13, fontWeight: "600" },
  test: { gap: 8, backgroundColor: C.surface2, borderRadius: 12, padding: 12 },
  result: { gap: 4, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 8 },
  post: { borderWidth: 1, borderColor: C.border, borderRadius: 12, padding: 12 },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: { flexGrow: 1, flexBasis: "45%", gap: 3, backgroundColor: C.surface, borderRadius: 14, borderWidth: 1, borderColor: C.border, padding: 12 },
  tick: { position: "absolute", width: 60, marginLeft: -30, textAlign: "center", color: C.muted, fontSize: 11 },
  list: { backgroundColor: C.surface, borderRadius: 16, borderWidth: 1, borderColor: C.border, overflow: "hidden" },
  row: { padding: 14, gap: 2, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  numbers: { flexDirection: "row", flexWrap: "wrap", rowGap: 8, marginTop: 4 },
}));
