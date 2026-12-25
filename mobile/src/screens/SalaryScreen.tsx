// Salary: current and expected CTC, how they compare with the market, and every pay negotiation
// (same as the web Salary page). The forms are in SalaryForms.tsx.
import { useMemo, useState } from "react";
import { Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Line, Rect } from "react-native-svg";
import { api } from "../api";
import { Text } from "../components/Typography";
import { Button, Card, ErrorBox, ErrorState, Field, Loading, Muted, SectionTitle, Sheet, StatusBadge, useToast } from "../components/ui";
import { useNav } from "../nav";
import {
  MIN_POSTED, OUTCOME_LABEL, bestOffer, hike, hikeText, isStale, lpaText, negotiations, placeIn, postedPay, rangeRows, salaryFindings, talkLabel,
  type Benchmark, type Negotiation, type Outcome, type RangeRow, type SalaryData, type Talk,
} from "../salary";
import { C, fmtDate, getScheme, themed } from "../theme";
import { useLoad } from "../useLoad";
import { useSave } from "../useSave";

const span = (low: number, high: number) => (low === high ? lpaText(low) : `₹${low}–${high} LPA`);
// Offers against the market: two hues that stay apart for colour-blind readers in both themes (same as the web).
const offerColor = () => (getScheme() === "light" ? "#0b7f49" : "#22b262");
const marketColor = () => (getScheme() === "light" ? "#2566c8" : "#3f8fe8");

export function SalaryScreen() {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const { data: d, error, reload, refreshing, onRefresh } = useLoad(() => api<SalaryData>("/salary"), "Couldn't load your salary page.");
  const [numbers, setNumbers] = useState(false);
  const view = useMemo(() => {
    if (!d) return null;
    const ns = negotiations(d);
    return { ns, posted: postedPay(d.apps, d.expected), best: bestOffer(ns), rows: rangeRows(d), findings: salaryFindings(d) };
  }, [d]);

  if (!d && error) return <ErrorState message={error} onRetry={reload} />;
  if (!d || !view) return <Loading />;
  const { ns, posted, best, rows, findings } = view;
  const wanted = hike(d.current, d.expected);
  const thanNow = (pct: number) => (pct === 0 ? "same as now" : `${hikeText(pct)} than now`);
  const edit = (text: string) => (
    <Pressable onPress={() => setNumbers(true)} hitSlop={12} accessibilityRole="button" accessibilityLabel={`${text} current and expected CTC`}>
      <Text style={st.link}>{text}</Text>
    </Pressable>
  );

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 32 }}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.primary} colors={[C.primaryText]} progressBackgroundColor={C.primary} onRefresh={onRefresh} />}
      >
        <Muted>What you earn, what you want, and what companies offer. Only you can see this.</Muted>

        <View style={st.tiles}>
          <Tile label="Current CTC" value={d.current} note={edit(d.current === null ? "Add it" : "Edit")} />
          <Tile label="Expected CTC" value={d.expected}
            note={d.expected === null ? edit("Add it") : d.current === 0 ? "Your first salary" : wanted === null ? "Add your current CTC to see the hike" : capital(thanNow(wanted))} />
          <Tile label="Best offer" value={best?.offer?.ctc ?? null}
            note={best ? [best.app.company, best.hike === null ? null : thanNow(best.hike)].filter(Boolean).join(", ") : "No offer added yet"} />
          <Tile label="Typical posted maximum" value={posted?.typical ?? null}
            note={posted ? `Median of ${posted.count} jobs you track` : `Needs ${MIN_POSTED} jobs with posted pay`} />
        </View>

        <SectionTitle>How your number compares</SectionTitle>
        <Card style={{ gap: 14 }}>
          {findings.length ? (
            <View style={{ gap: 8 }}>
              {findings.map((f) => (
                <View key={f} style={{ flexDirection: "row", gap: 8 }}>
                  <Text style={{ color: C.muted, lineHeight: 20 }}>•</Text>
                  <Text style={{ color: C.text, flex: 1, fontSize: 14, lineHeight: 20 }}>{f}</Text>
                </View>
              ))}
            </View>
          ) : null}
          {rows.length ? <RangeChart rows={rows} current={d.current} expected={d.expected} />
            : <Muted>Add an offer or a benchmark to compare your expected CTC with it.</Muted>}
        </Card>

        <SectionTitle right={<AddLink label="+ Add offer or ask" onPress={() => nav.navigate("SalaryStep")} />}>Offers and negotiations</SectionTitle>
        {ns.length ? ns.map((n) => <NegotiationCard key={n.app.id} n={n} />) : (
          <Card><Muted>Nothing yet. When a recruiter asks for your number or makes an offer, add it here so the whole negotiation stays in one place.</Muted></Card>
        )}

        <SectionTitle right={<AddLink label="+ Add benchmark" onPress={() => nav.navigate("SalaryBenchmark")} />}>Benchmarks</SectionTitle>
        <Muted style={{ marginTop: -8 }}>Pay figures you looked up on sites like AmbitionBox, Glassdoor or Levels.fyi, or heard from someone inside.</Muted>
        {d.benchmarks.length ? (
          <View style={st.list}>
            {d.benchmarks.map((b, i) => <BenchmarkRow key={b.id} b={b} d={d} last={i === d.benchmarks.length - 1} />)}
          </View>
        ) : null}
      </ScrollView>
      {numbers ? <NumbersSheet d={d} onClose={() => setNumbers(false)} onSaved={() => { setNumbers(false); reload(); }} /> : null}
    </View>
  );
}

const capital = (s: string) => s[0].toUpperCase() + s.slice(1);

function AddLink({ label, onPress }: { label: string; onPress: () => void }) {
  return <Pressable onPress={onPress} hitSlop={12} accessibilityRole="button"><Text style={st.link}>{label}</Text></Pressable>;
}

function Tile({ label, value, note }: { label: string; value: number | null; note: React.ReactNode }) {
  return (
    <View style={st.tile}>
      <Muted style={{ fontSize: 12 }}>{label}</Muted>
      <Text style={{ color: C.text, fontSize: 20, fontWeight: "700" }} numberOfLines={1} adjustsFontSizeToFit>{value === null ? "—" : lpaText(value)}</Text>
      {typeof note === "string" ? <Muted style={{ fontSize: 12 }}>{note}</Muted> : note}
    </View>
  );
}

// ---------------------------------------------------------------- comparison chart

/** Pay ranges on one scale from zero, with lines for the student's current and expected CTC. */
function RangeChart({ rows, current, expected }: { rows: RangeRow[]; current: number | null; expected: number | null }) {
  const top = Math.max(...rows.map((r) => r.high), current ?? 0, expected ?? 0) * 1.05;
  const step = [1, 2, 5, 10, 20, 50, 100, 200].find((s) => top / s <= 6) ?? 500;
  const ticks = Array.from({ length: Math.floor(top / step) + 1 }, (_, i) => i * step);
  const at = (n: number) => `${(n / top) * 100}%`;
  const offer = offerColor(), market = marketColor();
  return (
    <View>
      <View style={st.legend}>
        {rows.some((r) => r.kind === "offer") ? <Key text="Offer"><Circle cx={8} cy={7} r={5} fill={offer} /></Key> : null}
        {rows.some((r) => r.kind !== "offer") ? <Key text="Market range, notch at the typical figure"><Rect x={0} y={3} width={16} height={8} rx={2} fill={market} /></Key> : null}
        {current !== null ? <Key text={`Current ${lpaText(current)}`}><Line x1={8} x2={8} y1={0} y2={14} stroke={C.muted} strokeWidth={2} strokeDasharray="4 3" /></Key> : null}
        {expected !== null ? <Key text={`Expected ${lpaText(expected)}`}><Line x1={8} x2={8} y1={0} y2={14} stroke={C.text} strokeWidth={2} /></Key> : null}
      </View>
      {rows.map((r) => {
        const point = r.low === r.high;
        const typical = !point && r.typical !== null ? `Typical ${lpaText(r.typical)}` : null;
        const color = r.kind === "offer" ? offer : market;
        return (
          <View key={r.key} style={{ marginTop: 12 }} accessible accessibilityLabel={[r.label, span(r.low, r.high), typical, r.detail].filter(Boolean).join(", ")}>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Text style={{ color: C.text, fontWeight: "600", fontSize: 14, flex: 1 }} numberOfLines={1}>{r.label}</Text>
              <Text style={{ color: C.text, fontSize: 14 }}>{span(r.low, r.high)}</Text>
            </View>
            <Muted style={{ fontSize: 12 }} numberOfLines={2}>{[typical, r.detail].filter(Boolean).join(" · ")}</Muted>
            <Svg width="100%" height={30} style={{ marginTop: 4 }}>
              {ticks.map((t) => <Line key={t} x1={at(t)} x2={at(t)} y1={0} y2={30} stroke={C.border} strokeWidth={1} />)}
              {point ? null : <Rect x={at(r.low)} y={9} width={at(r.high - r.low)} height={12} rx={3} fill={color} />}
              {current !== null ? <Line x1={at(current)} x2={at(current)} y1={0} y2={30} stroke={C.muted} strokeWidth={2} strokeDasharray="4 3" /> : null}
              {expected !== null ? <Line x1={at(expected)} x2={at(expected)} y1={0} y2={30} stroke={C.text} strokeWidth={2} /> : null}
              {typical ? <Line x1={at(r.typical!)} x2={at(r.typical!)} y1={3} y2={27} stroke={C.surface} strokeWidth={8} /> : null}
              {typical ? <Line x1={at(r.typical!)} x2={at(r.typical!)} y1={5} y2={25} stroke={color} strokeWidth={4} /> : null}
              {point ? <Circle cx={at(r.low)} cy={15} r={6} fill={color} stroke={C.surface} strokeWidth={2} /> : null}
            </Svg>
          </View>
        );
      })}
      <View style={{ height: 18 }} importantForAccessibility="no-hide-descendants">
        {ticks.map((t) => (
          <Text key={t} style={[st.tick, { left: at(t) as `${number}%` }, t === 0 && { marginLeft: 0, textAlign: "left" }]}>{t === 0 ? "0 LPA" : t}</Text>
        ))}
      </View>
    </View>
  );
}

function Key({ text, children }: { text: string; children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <Svg width={16} height={14}>{children}</Svg>
      <Muted style={{ fontSize: 12 }}>{text}</Muted>
    </View>
  );
}

// ---------------------------------------------------------------- negotiations

const outcomeColor = (o: Outcome) => (o === "offer" || o === "accepted" ? C.primary : o === "talking" ? C.warn : C.muted);

/** "₹18 LPA (₹15 LPA fixed), ₹1 lakh joining bonus" */
function amounts(t: Talk) {
  const joining = t.joining ? `₹${t.joining} lakh joining bonus` : null;
  return [t.ctc === null ? null : `${lpaText(t.ctc)}${t.fixed === null ? "" : ` (${lpaText(t.fixed)} fixed)`}`, joining].filter(Boolean).join(", ");
}

function NegotiationCard({ n }: { n: Negotiation }) {
  const nav = useNav();
  const { app } = n;
  const facts = [
    n.hike !== null && (n.hike === 0 ? "Same as you earn now" : `${hikeText(n.hike)} than now`),
    n.vsExpected !== null && (n.vsExpected === 0 ? "Exactly what you expect" : `${lpaText(Math.abs(n.vsExpected))} ${n.vsExpected > 0 ? "above" : "below"} what you expect`),
    n.gained !== null && n.gained !== 0 && `${n.gained > 0 ? "Up" : "Down"} ${lpaText(Math.abs(n.gained))} since the first offer`,
    app.postedMax !== null && `Posted ${span(app.postedMin ?? app.postedMax, app.postedMax)}`,
  ].filter(Boolean);
  return (
    <Card style={{ gap: 10 }}>
      <Pressable onPress={() => nav.navigate("ApplicationDetail", { id: app.id })} accessibilityRole="button" accessibilityHint="Opens the application"
        style={({ pressed }) => [{ flexDirection: "row", gap: 10 }, pressed && { opacity: 0.7 }]}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: C.text, fontSize: 16, fontWeight: "700" }} numberOfLines={1}>{app.company}</Text>
          <Muted numberOfLines={1}>{app.title}</Muted>
        </View>
        <Text style={{ color: outcomeColor(n.outcome), fontSize: 12, fontWeight: "600", marginTop: 3 }}>{OUTCOME_LABEL[n.outcome]}</Text>
      </Pressable>
      {facts.length ? <Muted style={{ lineHeight: 19 }}>{facts.join(" · ")}</Muted> : null}
      <View style={st.steps}>
        {n.talks.map((t) => (
          <Pressable key={t.id} onPress={() => nav.navigate("SalaryStep", { id: t.id })} accessibilityRole="button" accessibilityHint="Edits this step"
            style={({ pressed }) => [st.step, pressed && { backgroundColor: C.surface2 }]}>
            <View style={[st.stepDot, { backgroundColor: t.kind === "offered" || t.kind === "accepted" ? offerColor() : C.muted }]} />
            <Text style={{ color: C.text, fontSize: 14 }}>
              {talkLabel(t.kind)}{amounts(t) ? <Text style={{ color: C.text, fontSize: 14, fontWeight: "700" }}> {amounts(t)}</Text> : null}
            </Text>
            {t.note ? <Muted style={{ lineHeight: 18 }}>{t.note}</Muted> : null}
            <Muted style={{ fontSize: 12 }}>{fmtDate(t.day, true)}</Muted>
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <StatusBadge status={app.status} />
        <Button title="Add next step" icon="plus" variant="outline" small onPress={() => nav.navigate("SalaryStep", { applicationId: app.id })} />
      </View>
    </Card>
  );
}

function BenchmarkRow({ b, d, last }: { b: Benchmark; d: SalaryData; last: boolean }) {
  const nav = useNav();
  const toast = useToast();
  const known = [b.low, b.typical, b.high].filter((x) => x !== null);
  const place = d.expected === null ? null : placeIn(b, d.expected);
  return (
    <View style={[st.bench, last && { borderBottomWidth: 0 }]}>
      <Pressable onPress={() => nav.navigate("SalaryBenchmark", { id: b.id })} accessibilityRole="button" accessibilityHint="Edits this benchmark"
        style={({ pressed }) => [{ gap: 2 }, pressed && { opacity: 0.7 }]}>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Text style={{ color: C.text, fontWeight: "600", flex: 1 }}>{[b.role, b.company].filter(Boolean).join(", ")}</Text>
          <Text style={{ color: C.text, fontWeight: "600" }}>{span(Math.min(...known), Math.max(...known))}</Text>
        </View>
        <Muted style={{ fontSize: 12 }}>{[b.experience, b.location, b.source, fmtDate(b.checkedOn, true)].filter(Boolean).join(" · ")}</Muted>
        {isStale(b, d.today) ? <Text style={{ color: C.warn, fontSize: 12 }}>Over a year old, check it again</Text> : null}
        {place ? <Muted style={{ fontSize: 12 }}>Your expected CTC is {place === "within" ? (known.length === 1 ? "the same" : "within this") : place === "above" ? "higher" : "lower"}</Muted> : null}
      </Pressable>
      {b.sourceUrl ? (
        <Pressable onPress={() => Linking.openURL(b.sourceUrl!).catch(() => toast("Couldn't open the link.", "error"))} hitSlop={8} accessibilityRole="link" style={{ alignSelf: "flex-start" }}>
          <Text style={[st.link, { fontSize: 12 }]} numberOfLines={1}>Open {b.source}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Edits the two profile fields every application form asks for. */
function NumbersSheet({ d, onClose, onSaved }: { d: SalaryData; onClose: () => void; onSaved: () => void }) {
  const [current, setCurrent] = useState(String(d.current ?? ""));
  const [expected, setExpected] = useState(String(d.expected ?? ""));
  const { saving, message, err, run } = useSave(onSaved);
  return (
    <Sheet visible onClose={onClose} title="Current and expected CTC">
      <View style={{ gap: 14 }}>
        <Muted>Also updates your profile, which application forms are filled from.</Muted>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1 }}><Field label="Current (LPA)" value={current} onChangeText={setCurrent} error={err("currentCtcLpa")} keyboardType="decimal-pad" /></View>
          <View style={{ flex: 1 }}><Field label="Expected (LPA)" value={expected} onChangeText={setExpected} error={err("expectedCtcLpa")} keyboardType="decimal-pad" /></View>
        </View>
        {message ? <ErrorBox message={message} /> : null}
        <Button title="Save" loading={saving}
          onPress={() => run(() => api("/profile", { method: "PATCH", body: { profile: { currentCtcLpa: current.trim(), expectedCtcLpa: expected.trim() } } }), "Saved")} />
      </View>
    </Sheet>
  );
}

const st = themed(() => ({
  link: { color: C.primary, fontSize: 13, fontWeight: "600" },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: {
    flexGrow: 1, flexBasis: "45%", gap: 3, backgroundColor: C.surface, borderRadius: 14, borderWidth: 1, borderColor: C.border, padding: 12,
  },
  legend: { flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 4 },
  tick: { position: "absolute", top: 2, width: 40, marginLeft: -20, textAlign: "center", color: C.muted, fontSize: 11 },
  steps: { borderLeftWidth: 1, borderLeftColor: C.border, marginLeft: 5, gap: 4 },
  step: { paddingLeft: 14, paddingVertical: 5, borderRadius: 8, gap: 1 },
  stepDot: { position: "absolute", left: -5.5, top: 10, width: 10, height: 10, borderRadius: 5 },
  list: { backgroundColor: C.surface, borderRadius: 16, borderWidth: 1, borderColor: C.border, overflow: "hidden" },
  bench: { padding: 14, gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
}));
