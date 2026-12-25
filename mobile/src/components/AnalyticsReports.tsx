// Analytics: why applications aren't being shortlisted, and what each platform brings in. The server works
// both out and writes the sentences (src/lib/shortlist.ts, platforms.ts and visibility.ts in the web app);
// this lays them out, and has the form for the numbers only LinkedIn and Naukri show.
import { useEffect, useState } from "react";
import { Keyboard, Linking, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Polyline } from "react-native-svg";
import { api, ApiError, errorMessage } from "../api";
import { C, themed } from "../theme";
import { BrandIcon, type IconName } from "./BrandIcon";
import { Text } from "./Typography";
import { Button, Card, DateStepper, ErrorBox, Field, Muted, Sheet, useToast } from "./ui";

// ---- Types (GET /analytics)
type Cause = {
  key: string; question: string; verdict: "likely" | "possible" | "unlikely" | "unknown"; summary: string; finding: string; action: string;
  groups: { label: string; n: number; callbacks: number }[];
};
export type ShortlistReport = {
  headline: string; basis: string; note: string; enough: boolean;
  total: number; settled: number; callbacks: number; rejected: number; silent: number;
  causes: Cause[]; checks: { n: number; problem: string; done: string }[]; unseen: { name: string; check: string }[];
};
type CountRow = { key: string; label: string; period: string | null; hint: string; value: string | null; change: string | null; trend: "up" | "down" | "same" | null };
/** How often people find the student on LinkedIn or Naukri. `entries` are newest first. */
type Visibility = {
  site: string; title: string; read: string | null; due: boolean; rows: CountRow[]; text: string; where: string; url: string; today: string;
  entries: { day: string; values: Record<string, number> }[];
};
type Platform = {
  name: string; sent: number; counted: number; callbacks: number; interviews: number; rejected: number; silent: number; summary: string;
  verdict: "better" | "maybe-better" | "same" | "maybe-worse" | "worse" | "unknown"; comparison: string | null;
  facts: { tone: "good" | "bad" | "info" | "missing"; text: string }[]; todo: string[];
  visibility?: Visibility | null; // older servers don't send it
};
export type PlatformReport = { title: string; headline: string; basis: string; note: string; cards: Platform[] };

type Colour = "primary" | "warn" | "danger" | "muted";
const TONES: Record<Platform["facts"][number]["tone"], { icon: IconName; color: Colour; label: string }> = {
  bad: { icon: "alert", color: "warn", label: "Worth changing" },
  good: { icon: "offer", color: "primary", label: "Going well" },
  info: { icon: "info", color: "muted", label: "Good to know" },
  missing: { icon: "help", color: "muted", label: "Can't tell from here" },
};
const VERDICTS: Record<Platform["verdict"], { label: string; color: Colour }> = {
  better: { label: "Working better", color: "primary" },
  "maybe-better": { label: "Maybe better", color: "primary" },
  same: { label: "No clear difference", color: "muted" },
  "maybe-worse": { label: "Maybe worse", color: "warn" },
  worse: { label: "Working worse", color: "danger" },
  unknown: { label: "Too early to tell", color: "muted" },
};
const FOLDED: { verdict: Cause["verdict"]; title: string; note: string }[] = [
  { verdict: "unknown", title: "Can't tell yet", note: "Could matter, but the details needed to check aren't recorded." },
  { verdict: "unlikely", title: "No clear sign", note: "Your results don't point here." },
];

/** What is keeping applications from being shortlisted: the suspects in full, the rest behind a tap. */
export function ShortlistReportCard({ report: r }: { report: ShortlistReport }) {
  const suspects = r.causes.filter((c) => c.verdict === "likely" || c.verdict === "possible");
  const share = (n: number) => `${Math.round((n / r.settled) * 100)}%`;
  const aside = r.checks.reduce((n, c) => n + c.n, 0);
  return (
    <Card style={{ gap: 14 }}>
      <Heading title="Why am I not getting shortlisted?" headline={r.enough ? r.headline : null} basis={r.basis} />
      {r.enough ? (
        <>
          <Figures
            rows={[
              { label: "Never replied", n: r.silent, share: share(r.silent) },
              { label: "Rejected without a callback", n: r.rejected, share: share(r.rejected) },
              { label: "Got a callback", n: r.callbacks, share: share(r.callbacks) },
            ]}
          />
          {suspects.length ? (
            <View style={{ gap: 16 }}>
              <View style={{ gap: 2 }}>
                <Text style={st.strong} accessibilityRole="header">Suspects <Text style={st.count}>{suspects.length}</Text></Text>
                <Muted style={{ fontSize: 12 }}>Your results differ here. Act on these first.</Muted>
              </View>
              {suspects.map((c) => <CauseBlock key={c.key} cause={c} suspect />)}
            </View>
          ) : null}
          <View style={{ marginBottom: -4 }}>
            {FOLDED.map((x) => {
              const causes = r.causes.filter((c) => c.verdict === x.verdict);
              return causes.length ? (
                <Fold key={x.title} title={x.title} count={causes.length} note={x.note}>
                  {causes.map((c) => <CauseBlock key={c.key} cause={c} />)}
                </Fold>
              ) : null;
            })}
            <Fold title="Not visible to JobTracker" count={r.unseen.length} note="These also decide who gets shortlisted. Here is how to check each one yourself.">
              {r.unseen.map((u) => (
                <View key={u.name} style={{ gap: 3 }}>
                  <Text style={st.strong}>{u.name}</Text>
                  <Muted style={st.body}>{u.check}</Muted>
                </View>
              ))}
            </Fold>
            <Fold title="Data check" note={`${r.total} records checked, ${aside ? `${aside} with something to set aside` : "nothing wrong found"}.`}>
              {r.checks.map((c) => <Muted key={c.problem} style={st.body}><Text style={st.n}>{c.n}</Text> with {c.problem}: {c.done}.</Muted>)}
              <Muted style={st.body}><Text style={st.n}>{r.total - r.settled}</Text> not counted in total, mostly because they are too new and could still get a reply.</Muted>
            </Fold>
          </View>
          <Muted style={st.note}>{r.note}</Muted>
        </>
      ) : null}
    </Card>
  );
}

/** What LinkedIn, Naukri and the other platforms are each bringing in, and what to change on them. */
export function PlatformReportCards({ report: r, onSaved }: { report: PlatformReport; onSaved: () => Promise<void> }) {
  return (
    <View style={{ gap: 10 }}>
      <Card><Heading title={r.title} headline={r.cards.length ? r.headline : null} basis={r.basis} /></Card>
      {r.cards.map((c) => <PlatformCard key={c.name} card={c} onSaved={onSaved} />)}
      {r.cards.length ? <Muted style={[st.note, { marginHorizontal: 4 }]}>{r.note}</Muted> : null}
    </View>
  );
}

function PlatformCard({ card: c, onSaved }: { card: Platform; onSaved: () => Promise<void> }) {
  // The app can be older than the server, so a word it doesn't know must not crash it.
  const v = VERDICTS[c.verdict] ?? VERDICTS.unknown;
  return (
    <Card style={{ gap: 12 }}>
      <View style={{ gap: 2 }}>
        <View style={st.row}>
          <Text style={[st.headline, { flex: 1 }]} accessibilityRole="header">{c.name}</Text>
          <Text style={{ color: C[v.color], fontSize: 12, fontWeight: "600" }}>{v.label}</Text>
        </View>
        <Text style={st.strong}>{c.summary}</Text>
      </View>
      {c.counted ? (
        <View style={{ gap: 6 }}>
          <Figures
            rows={[
              { label: "Called back", n: c.callbacks }, { label: "Interviews", n: c.interviews },
              { label: "Rejected", n: c.rejected }, { label: "No answer", n: c.silent },
            ]}
          />
          <Muted style={{ fontSize: 12 }}>{c.sent} sent in all, {c.counted === c.sent ? "all" : c.counted} counted here.</Muted>
        </View>
      ) : null}
      {c.comparison ? <Text style={st.text}>{c.comparison}</Text> : null}
      <View style={{ gap: 10 }}>
        {c.facts.map((f) => {
          const t = TONES[f.tone] ?? TONES.info;
          return (
            <View key={f.text} style={st.line} accessible accessibilityLabel={`${t.label}: ${f.text}`}>
              <BrandIcon name={t.icon} size={22} color={C[t.color]} dot="transparent" strokeWidth={1.7} />
              <Muted style={[st.body, { flex: 1 }]}>{f.text}</Muted>
            </View>
          );
        })}
      </View>
      {c.visibility ? <VisibilityBlock view={c.visibility} onSaved={onSaved} /> : null}
      {c.todo.length ? <Todo items={c.todo} /> : null}
    </Card>
  );
}

/** The counts only that site shows, how they moved, and the form to add new ones. */
function VisibilityBlock({ view: v, onSaved }: { view: Visibility; onSaved: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const button = <Button small variant="outline" title={!v.read ? "Add numbers" : v.due ? "Add this week's" : "Update"} onPress={() => setOpen(true)} style={{ alignSelf: "flex-start" }} />;
  return (
    <View style={st.counts}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
        <View style={{ flex: 1, gap: 1 }}>
          <Text style={st.strong} accessibilityRole="header">{v.title}</Text>
          {v.read ? <Muted style={{ fontSize: 12 }}>{v.read}</Muted> : null}
        </View>
        {v.read ? button : null}
      </View>
      {v.read ? v.rows.map((r) => (
        <CountLine key={r.key} row={r} points={v.entries.flatMap((e) => (r.key in e.values ? [{ day: e.day, value: e.values[r.key] }] : [])).slice(0, 12).reverse()} />
      )) : null}
      <Muted style={st.body}>{v.text}</Muted>
      {v.read ? null : button}
      <Sheet visible={open} onClose={() => setOpen(false)} title={`Your ${v.site} numbers`}>
        {open ? <NumbersForm view={v} onSaved={onSaved} onDone={() => setOpen(false)} /> : null}
      </Sheet>
    </View>
  );
}

function CountLine({ row: r, points }: { row: CountRow; points: { day: string; value: number }[] }) {
  const color = r.trend === "up" ? C.primary : r.trend === "down" ? C.warn : C.muted;
  return (
    <View style={st.countLine} accessible accessibilityLabel={[r.label, r.period, r.value ?? "not added", r.change].filter(Boolean).join(", ")}>
      <View style={{ flex: 1 }}>
        <Text style={st.text}>{r.label}</Text>
        {r.period ? <Muted style={{ fontSize: 12 }}>{r.period}</Muted> : null}
      </View>
      {points.length > 2 ? <Trend points={points} /> : null}
      <View style={{ minWidth: 68, alignItems: "flex-end" }}>
        {r.value ? <Text style={[st.tab, { color: C.text, fontSize: 16, fontWeight: "700" }]}>{r.value}</Text> : <Muted>Not added</Muted>}
        {r.change ? <Text style={[st.tab, { color, fontSize: 12 }]}>{r.change}</Text> : null}
      </View>
    </View>
  );
}

const W = 64, H = 26, PAD = 4;

/** The last entries as a line, spaced by date: grey, with the newest in the accent colour. */
function Trend({ points }: { points: { day: string; value: number }[] }) {
  const first = Date.parse(points[0].day), span = Date.parse(points[points.length - 1].day) - first;
  const top = Math.max(...points.map((p) => p.value));
  // The scale covers at least a fifth of the number, so a tiny change doesn't look like a big one.
  const low = Math.min(top * 0.8, ...points.map((p) => p.value));
  const xy = points.map((p) => ({
    x: PAD + ((Date.parse(p.day) - first) / span) * (W - 2 * PAD),
    y: top === low ? H / 2 : H - PAD - ((p.value - low) / (top - low)) * (H - 2 * PAD),
  }));
  const newest = xy[xy.length - 1];
  return (
    <Svg width={W} height={H}>
      <Polyline points={xy.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke={C.muted} strokeOpacity={0.6} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      <Circle cx={newest.x} cy={newest.y} r={3.5} fill={C.primary} stroke={C.surface} strokeWidth={1.5} />
    </Svg>
  );
}

/** 0 while the keyboard is closed. */
function useKeyboardHeight() {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", (e) => setHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener("keyboardDidHide", () => setHeight(0));
    return () => { show.remove(); hide.remove(); };
  }, []);
  return height;
}

function NumbersForm({ view: v, onSaved, onDone }: { view: Visibility; onSaved: () => Promise<void>; onDone: () => void }) {
  const toast = useToast();
  const insets = useSafeAreaInsets();
  // The fields scroll in what is left between the sheet's title and the Save button, also above the keyboard.
  const room = useWindowDimensions().height - useKeyboardHeight() - insets.top - insets.bottom - 200;
  const [day, setDay] = useState(v.today);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [problem, setProblem] = useState("");
  const [saving, setSaving] = useState(false);
  const saved = v.entries.find((e) => e.day === day)?.values ?? {};
  const was = (key: string) => (key in saved ? String(saved[key]) : "");
  // Only what differs from that day's saved numbers is sent. An emptied box removes its number.
  const changed = Object.fromEntries(v.rows.map((r) => [r.key, (typed[r.key] ?? was(r.key)).trim()]).filter(([key, text]) => text !== was(key)));

  const type = (key: string, text: string) => {
    setTyped((t) => ({ ...t, [key]: text }));
    setErrors((e) => ({ ...e, [key]: undefined }));
    setProblem("");
  };
  const save = async () => {
    setSaving(true);
    try {
      await api("/visibility", { method: "PUT", body: { day, values: changed } });
      await onSaved();
      onDone();
      toast("Numbers saved");
    } catch (e) {
      setErrors((e instanceof ApiError && e.fieldErrors) || {});
      setProblem(errorMessage(e, "Couldn't save the numbers. Try again."));
      setSaving(false);
    }
  };

  return (
    <View style={{ gap: 14 }}>
      <ScrollView style={{ maxHeight: problem ? room - 60 : room }} contentContainerStyle={{ gap: 14 }} keyboardShouldPersistTaps="handled">
        <Muted style={st.body}>{v.where}</Muted>
        <Button small variant="outline" icon="globe" title={`Open ${v.site}`} style={{ alignSelf: "flex-start" }}
          onPress={() => Linking.openURL(v.url).catch(() => setProblem("Couldn't open the link."))} />
        <View style={{ gap: 6 }}>
          <Muted style={{ fontSize: 12 }}>Day you read them</Muted>
          <DateStepper value={day} onChange={setDay} today={v.today} quick={[]} />
        </View>
        {v.rows.map((r) => (
          <Field key={r.key} label={r.label} value={typed[r.key] ?? was(r.key)} onChangeText={(text) => type(r.key, text)}
            keyboardType="number-pad" maxLength={14} error={errors[r.key]?.[0]} hint={r.value && !was(r.key) ? `Last time ${r.value}. ${r.hint}` : r.hint} />
        ))}
        <Muted style={{ fontSize: 12 }}>{Object.keys(saved).length ? "Already saved for this day. Clear a box to remove its number." : "Leave a box empty if you don't have it."}</Muted>
      </ScrollView>
      {problem ? <ErrorBox message={problem} /> : null}
      <Button title="Save" loading={saving} disabled={!Object.keys(changed).length} onPress={save} />
    </View>
  );
}

function CauseBlock({ cause: c, suspect }: { cause: Cause; suspect?: boolean }) {
  const groups = c.groups.filter((g) => g.n > 0);
  const top = Math.max(0, ...groups.map((g) => g.callbacks / g.n));
  const likely = c.verdict === "likely";
  const color = likely ? C.danger : C.warn;
  return (
    <View style={{ gap: 8 }}>
      <View style={{ gap: 3 }}>
        <Text style={st.strong}>{c.question}</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 8 }}>
          {suspect ? <Text style={{ color, fontSize: 12, fontWeight: "600" }}>{likely ? "Likely cause" : "Possible cause"}</Text> : null}
          <Muted style={[st.tab, { fontSize: 12 }]}>{c.summary}</Muted>
        </View>
      </View>
      <Muted style={st.body}>{c.finding}</Muted>
      {groups.length > 1 ? (
        <View style={{ gap: 8 }}>
          {groups.map((g) => (
            <View key={g.label} style={{ gap: 4 }}>
              <View style={st.row}>
                <Text style={{ color: C.text, fontSize: 12, flex: 1 }}>{g.label}</Text>
                <Text style={[st.tab, { color: C.muted, fontSize: 12 }]}>{g.callbacks} of {g.n} called back</Text>
              </View>
              <View style={st.track}><View style={[st.fill, { width: `${top ? (g.callbacks / g.n / top) * 100 : 0}%` }]} /></View>
            </View>
          ))}
        </View>
      ) : null}
      {c.verdict === "unlikely" ? null : <Text style={st.text}><Text style={st.strong}>What to do:</Text> {c.action}</Text>}
    </View>
  );
}

export function Heading({ title, headline, basis }: { title: string; headline: string | null; basis: string }) {
  return (
    <View style={{ gap: 5 }}>
      <Text style={st.title} accessibilityRole="header">{title}</Text>
      {headline ? <Text style={[st.headline, { marginTop: 5 }]}>{headline}</Text> : null}
      <Muted style={st.body}>{basis}</Muted>
    </View>
  );
}

export function Figures({ rows }: { rows: { label: string; n: number; share?: string }[] }) {
  return (
    <View style={st.figures}>
      {rows.map((x) => (
        <View key={x.label} style={{ flex: 1, gap: 1 }} accessible accessibilityLabel={`${x.label}: ${x.n}${x.share ? `, ${x.share}` : ""}`}>
          <Text style={[st.tab, { color: C.text, fontSize: 18, fontWeight: "700" }]}>
            {x.n}{x.share ? <Text style={[st.tab, { color: C.muted, fontSize: 12 }]}> {x.share}</Text> : null}
          </Text>
          <Muted style={{ fontSize: 11.5, lineHeight: 15 }}>{x.label}</Muted>
        </View>
      ))}
    </View>
  );
}

function Todo({ items }: { items: string[] }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={st.strong}>What to do</Text>
      {items.map((t) => (
        <View key={t} style={st.line}>
          <View style={st.bullet} />
          <Text style={[st.text, { flex: 1 }]}>{t}</Text>
        </View>
      ))}
    </View>
  );
}

/** A row that opens to show more. */
export function Fold({ title, count, note, children }: { title: string; count?: number; note: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={st.fold}>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => [st.foldHead, pressed && { opacity: 0.7 }]}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={st.strong}>{title}{count === undefined ? null : <Text style={st.count}> {count}</Text>}</Text>
          <Muted style={{ fontSize: 12, lineHeight: 16 }}>{note}</Muted>
        </View>
        <View style={{ transform: [{ rotate: open ? "270deg" : "90deg" }] }}>
          <BrandIcon name="chevron" size={18} color={C.muted} dot="transparent" />
        </View>
      </Pressable>
      {open ? <View style={{ gap: 18, paddingTop: 2, paddingBottom: 16 }}>{children}</View> : null}
    </View>
  );
}

export const st = themed(() => ({
  tab: { fontVariant: ["tabular-nums"] },
  title: { color: C.text, fontSize: 15, fontWeight: "700" },
  headline: { color: C.text, fontSize: 17, fontWeight: "700", lineHeight: 23 },
  strong: { color: C.text, fontSize: 14, fontWeight: "600", lineHeight: 19 },
  count: { color: C.muted, fontSize: 14 },
  text: { color: C.text, fontSize: 14, lineHeight: 20 },
  body: { lineHeight: 19 },
  n: { color: C.text, fontSize: 13, fontWeight: "600" },
  note: { fontSize: 12, lineHeight: 17 },
  row: { flexDirection: "row", alignItems: "baseline", gap: 8 },
  line: { flexDirection: "row", gap: 6 },
  bullet: { width: 5, height: 5, borderRadius: 3, backgroundColor: C.muted, marginTop: 8, marginHorizontal: 4 },
  figures: {
    flexDirection: "row", gap: 10, paddingVertical: 10, borderColor: C.border,
    borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth,
  },
  counts: { gap: 8, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
  countLine: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 3 },
  fold: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
  foldHead: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12 },
  track: { height: 6, borderRadius: 3, backgroundColor: C.surface2, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 3, backgroundColor: C.primary },
}));
