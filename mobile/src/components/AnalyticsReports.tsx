// Analytics: why applications aren't being shortlisted, and what each platform brings in. The server works
// both out and writes the sentences (src/lib/shortlist.ts and platforms.ts in the web app); this lays them out.
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { C, themed } from "../theme";
import { BrandIcon, type IconName } from "./BrandIcon";
import { Text } from "./Typography";
import { Card, Muted } from "./ui";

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
type Platform = {
  name: string; sent: number; counted: number; callbacks: number; interviews: number; rejected: number; silent: number; summary: string;
  verdict: "better" | "maybe-better" | "same" | "maybe-worse" | "worse" | "unknown"; comparison: string | null;
  facts: { tone: "good" | "bad" | "info" | "missing"; text: string }[]; todo: string[];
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
export function PlatformReportCards({ report: r }: { report: PlatformReport }) {
  return (
    <View style={{ gap: 10 }}>
      <Card><Heading title={r.title} headline={r.cards.length ? r.headline : null} basis={r.basis} /></Card>
      {r.cards.map((c) => <PlatformCard key={c.name} card={c} />)}
      {r.cards.length ? <Muted style={[st.note, { marginHorizontal: 4 }]}>{r.note}</Muted> : null}
    </View>
  );
}

function PlatformCard({ card: c }: { card: Platform }) {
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
      {c.todo.length ? <Todo items={c.todo} /> : null}
    </Card>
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
  fold: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
  foldHead: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12 },
  track: { height: 6, borderRadius: 3, backgroundColor: C.surface2, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 3, backgroundColor: C.primary },
}));
