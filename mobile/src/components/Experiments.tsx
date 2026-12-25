// Analytics: application experiments. Set one up, see which way of applying brings more callbacks. The server
// works out the results and writes the sentences (src/lib/experiments.ts in the web app); this lays them out.
import { useState } from "react";
import { Alert, ScrollView, StyleSheet, View } from "react-native";
import Svg, { Circle, Line, Path, Text as SvgText } from "react-native-svg";
import { api, errorMessage } from "../api";
import { useAuth } from "../auth";
import { MAX_GROUPS, targetAdvice, TEMPLATES } from "../experiments";
import { C, F, fmtDate, getScheme, themed } from "../theme";
import { Fold, st } from "./AnalyticsReports";
import { BrandIcon } from "./BrandIcon";
import { one } from "./ConversionReport";
import { Text } from "./Typography";
import { Button, Card, Chip, ErrorBox, Field, Muted, Sheet, useToast } from "./ui";

// ---- Types (GET /analytics)
type Group = {
  id: string; label: string; details: string | null; assigned: number; counted: number; waiting: number;
  callbacks: number; interviews: number; rate: number | null; low: number | null; high: number | null;
};
type Experiment = {
  id: string; name: string; status: "running" | "ended"; target: number; startedOn: string; endedOn: string | null; conclusion: string | null;
  groups: Group[]; verdict: "early" | "ahead" | "winner" | "even"; headline: string; detail: string;
  next: { id: string; label: string } | null; trend: { week: string; rates: (number | null)[] }[];
};
export type ExperimentsReport = { usual: number | null; running: number; experiments: Experiment[] };

/** The web's chart colours, by group. */
const colors = () => (getScheme() === "light" ? ["#0b7f49", "#2566c8", "#b36b00", "#7c4dcc"] : ["#2bff88", "#5aa9ff", "#ffb020", "#c084fc"]);
const VERDICTS: Record<Experiment["verdict"], { label: string; color: "muted" | "warn" | "primary" }> = {
  early: { label: "Too early to tell", color: "muted" },
  ahead: { label: "Ahead, not proven", color: "warn" },
  winner: { label: "Clear winner", color: "primary" },
  even: { label: "No clear difference", color: "muted" },
};

export function ExperimentsCard({ report: r, onChanged }: { report: ExperimentsReport; onChanged: () => Promise<void> }) {
  const [creating, setCreating] = useState(false);
  const { refreshMe } = useAuth();
  // The application form's group list comes with /me.
  const changed = async () => { await Promise.all([onChanged(), refreshMe().catch(() => {})]); };
  return (
    <Card style={{ gap: 14 }}>
      <View style={{ gap: 5 }}>
        <Text style={st.title} accessibilityRole="header">Application experiments</Text>
        <Muted style={st.body}>
          Apply one way for some jobs and another way for others, then see which brings more callbacks.
          {r.usual !== null ? ` Your usual rate is ${one(r.usual)}%.` : ""}
        </Muted>
      </View>
      {r.experiments.map((e) => <ExperimentBlock key={e.id} e={e} usual={r.usual} onChanged={changed} />)}
      <Button title="New experiment" icon="plus" small variant={r.experiments.length ? "outline" : "primary"} onPress={() => setCreating(true)} style={{ alignSelf: "flex-start" }} />
      <Sheet visible={creating} onClose={() => setCreating(false)} title="New experiment">
        {creating ? <NewExperiment usual={r.usual} running={r.running} onDone={async () => { await changed(); setCreating(false); }} /> : null}
      </Sheet>
    </Card>
  );
}

function ExperimentBlock({ e, usual, onChanged }: { e: Experiment; usual: number | null; onChanged: () => Promise<void> }) {
  const toast = useToast();
  const [ending, setEnding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const v = VERDICTS[e.verdict] ?? VERDICTS.early;
  const tint = colors();
  const running = e.status === "running";
  // One scale for every group, so the ranges can be compared by eye.
  const max = Math.min(100, Math.max(10, usual ?? 0, ...e.groups.map((g) => (g.high ?? 0) * 1.05)));

  const send = async (method: "PATCH" | "DELETE", body: unknown, done: string) => {
    setBusy(true);
    setProblem("");
    try {
      await api(`/experiments/${e.id}`, { method, body });
      await onChanged();
      setEnding(false);
      toast(done);
    } catch (err) {
      const text = errorMessage(err, "That didn't save. Try again.");
      if (ending) setProblem(text); // a toast would be hidden behind the open sheet
      else toast(text, "error");
    } finally {
      setBusy(false);
    }
  };
  const remove = () => Alert.alert("Delete this experiment?", `Its groups and result are removed for good. The applications in it stay.${e.status === "running" ? " To keep the result, end it instead." : ""}`, [
    { text: "Cancel", style: "cancel" },
    { text: "Delete", style: "destructive", onPress: () => send("DELETE", undefined, "Experiment deleted") },
  ]);

  return (
    <View style={es.block}>
      <View style={{ gap: 2 }}>
        <Text style={[st.strong, { fontSize: 15, lineHeight: 21 }]} accessibilityRole="header">{e.name}</Text>
        <Text style={{ color: C[v.color], fontSize: 12, fontWeight: "600" }}>{v.label}</Text>
        <Muted style={{ fontSize: 12 }}>
          {running ? `Running since ${fmtDate(e.startedOn)}` : `Ran ${fmtDate(e.startedOn)}${e.endedOn ? ` to ${fmtDate(e.endedOn)}` : ""}`}, aiming for {e.target} in each group
        </Muted>
      </View>
      {e.next ? (
        <View style={es.next}>
          <BrandIcon name="chevron" size={16} color={C.primary} dot="transparent" />
          <Text style={[st.text, { flex: 1 }]}><Text style={st.strong}>Next application: {e.next.label}.</Text> Taking the emptiest group each time keeps the comparison fair.</Text>
        </View>
      ) : null}
      <View style={{ gap: 16 }}>
        {e.groups.map((g, i) => {
          const range = g.counted && g.low !== null && g.high !== null ? { low: g.low, high: g.high, rate: g.rate ?? 0 } : null;
          return (
            <View key={g.id} style={{ gap: 4 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <View style={[es.dot, { backgroundColor: tint[i] }]} />
                <Text style={[st.strong, { flex: 1 }]}>{g.label}</Text>
              </View>
              {g.details ? <Muted style={{ fontSize: 12 }}>{g.details}</Muted> : null}
              <Text style={[st.tab, { color: C.muted, fontSize: 12 }]}>
                {range ? <><Text style={[st.tab, st.strong]}>{one(range.rate)}%</Text> called back ({g.callbacks} of {g.counted})</> : "Nothing counted yet"}
              </Text>
              {range ? (
                <View style={es.range} accessible accessibilityLabel={`The true rate is probably between ${one(range.low)}% and ${one(range.high)}%`}>
                  <View style={es.axis} />
                  <View style={[es.bar, { left: `${(range.low / max) * 100}%`, width: `${((range.high - range.low) / max) * 100}%`, backgroundColor: tint[i] }]} />
                  <View style={[es.point, { left: `${(range.rate / max) * 100}%`, backgroundColor: tint[i] }]} />
                </View>
              ) : null}
              <Muted style={[st.tab, { fontSize: 12, lineHeight: 17 }]}>
                {g.assigned > e.target ? `${g.assigned} added` : `${g.assigned} of ${e.target} added`}
                {g.waiting ? `, ${g.waiting} too new to count` : ""}{g.interviews ? `, ${g.interviews} reached an interview` : ""}
                {range ? `. Probably between ${one(range.low)}% and ${one(range.high)}%` : ""}
              </Muted>
            </View>
          );
        })}
      </View>
      <View style={{ gap: 3 }}>
        <Text style={st.strong}>{e.headline}</Text>
        <Muted style={st.body}>{e.detail}</Muted>
      </View>
      {e.trend.length > 1 ? <Trend e={e} /> : null}
      {e.conclusion ? <Text style={[st.text, es.conclusion]}>{e.conclusion}</Text> : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {running
          ? <Button small variant="outline" title="End experiment" disabled={busy} onPress={() => setEnding(true)} />
          : <Button small variant="outline" title="Run it again" disabled={busy} onPress={() => send("PATCH", { status: "running" }, "Experiment running again")} />}
        <Button small variant="ghost" title="Delete" disabled={busy} onPress={remove} />
      </View>
      <Sheet visible={ending} onClose={() => setEnding(false)} title="End this experiment?">
        {ending ? <EndExperiment was={e.conclusion} busy={busy} problem={problem} onEnd={(conclusion) => send("PATCH", { status: "ended", conclusion }, "Experiment ended")} /> : null}
      </Sheet>
    </View>
  );
}

function EndExperiment({ was, busy, problem, onEnd }: { was: string | null; busy: boolean; problem: string; onEnd: (conclusion: string) => void }) {
  const [text, setText] = useState(was ?? "");
  return (
    <View style={{ gap: 14, flexShrink: 1 }}>
      <Muted style={st.body}>The result stays here, and applications still waiting for a reply keep counting. New ones can't be added.</Muted>
      <Field label="What did you learn? (optional)" value={text} onChangeText={setText} multiline maxLength={1000} placeholder="Matching the resume was worth the extra time" />
      {problem ? <ErrorBox message={problem} /> : null}
      <Button title="End experiment" loading={busy} onPress={() => onEnd(text)} />
    </View>
  );
}

const H = 130, LEFT = 34, RIGHT = 8, TOP = 8, BOTTOM = 20;

/** The callback rate so far, week by week. The figures are also in the table under it. */
function Trend({ e }: { e: Experiment }) {
  const [width, setWidth] = useState(0);
  const tint = colors();
  const last = e.trend.length - 1;
  const top = Math.max(5, ...e.trend.flatMap((t) => t.rates.map((r) => r ?? 0)));
  const x = (i: number) => LEFT + (i / last) * (width - LEFT - RIGHT);
  const y = (v: number) => TOP + (1 - v / top) * (H - TOP - BOTTOM);
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: C.text, fontSize: 12, fontWeight: "600" }}>Callback rate so far, by week applied</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 4 }}>
        {e.groups.map((g, i) => (
          <View key={g.id} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <View style={{ width: 12, height: 3, borderRadius: 2, backgroundColor: tint[i] }} /><Muted style={{ fontSize: 12 }}>{g.label}</Muted>
          </View>
        ))}
      </View>
      <View style={{ height: H }} onLayout={(ev) => setWidth(ev.nativeEvent.layout.width)} accessible accessibilityLabel="Callback rate by week. The figures are in the table below.">
        {width ? (
          <Svg width={width} height={H}>
            {[0, top / 2, top].map((v) => (
              <Line key={v} x1={LEFT} x2={width - RIGHT} y1={y(v)} y2={y(v)} stroke={C.border} strokeWidth={1} />
            ))}
            {[0, top / 2, top].map((v) => (
              <SvgText key={v} x={LEFT - 6} y={y(v) + 4} fontSize={10} fontFamily={F.regular} fill={C.muted} textAnchor="end">{`${one(v)}%`}</SvgText>
            ))}
            <SvgText x={LEFT} y={H - 4} fontSize={10} fontFamily={F.regular} fill={C.muted}>{fmtDate(e.trend[0].week)}</SvgText>
            <SvgText x={width - RIGHT} y={H - 4} fontSize={10} fontFamily={F.regular} fill={C.muted} textAnchor="end">{fmtDate(e.trend[last].week)}</SvgText>
            {e.groups.map((g, i) => {
              const points = e.trend.flatMap((t, k) => (t.rates[i] === null || t.rates[i] === undefined ? [] : [{ x: x(k), y: y(t.rates[i]!) }]));
              if (points.length === 1) return <Circle key={g.id} cx={points[0].x} cy={points[0].y} r={3} fill={tint[i]} />;
              return points.length ? <Path key={g.id} d={points.map((p, k) => `${k ? "L" : "M"}${p.x} ${p.y}`).join(" ")} stroke={tint[i]} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" /> : null;
            })}
          </Svg>
        ) : null}
      </View>
      <Fold title="Show as a table" note="The same figures, week by week">
        <View style={{ gap: 12 }}>
          {e.trend.map((t) => (
            <View key={t.week} style={{ gap: 2 }}>
              <Text style={{ color: C.text, fontSize: 12, fontWeight: "600" }}>Week of {fmtDate(t.week)}</Text>
              {e.groups.map((g, i) => <Muted key={g.id} style={[st.tab, { fontSize: 12 }]}>{g.label}: {t.rates[i] === null || t.rates[i] === undefined ? "None yet" : `${one(t.rates[i]!)}%`}</Muted>)}
            </View>
          ))}
        </View>
      </Fold>
    </View>
  );
}

function NewExperiment({ usual, running, onDone }: { usual: number | null; running: number; onDone: () => Promise<void> }) {
  const toast = useToast();
  const [picked, setPicked] = useState(0);
  const [name, setName] = useState(TEMPLATES[0].name);
  const [groups, setGroups] = useState(TEMPLATES[0].groups.map((g) => ({ ...g })));
  const [target, setTarget] = useState("50");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pick = (i: number) => { setPicked(i); setName(TEMPLATES[i].name); setGroups(TEMPLATES[i].groups.map((g) => ({ ...g }))); setError(""); };
  const edit = (i: number, part: Partial<(typeof groups)[number]>) => setGroups(groups.map((g, j) => (j === i ? { ...g, ...part } : g)));
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await api("/experiments", { method: "POST", body: { name, target, groups } });
      await onDone();
      toast("Started. Pick its group on each application you add.");
    } catch (e) {
      setError(errorMessage(e, "Couldn't start the experiment. Try again."));
      setBusy(false);
    }
  };
  return (
    <>
      <ScrollView style={{ maxHeight: 600 }} contentContainerStyle={{ gap: 14, paddingBottom: 14 }} keyboardShouldPersistTaps="handled">
        <Muted style={st.body}>Change one thing only, so you know what made the difference.</Muted>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {TEMPLATES.map((t, i) => <Chip key={t.title} label={t.title} active={i === picked} onPress={() => pick(i)} />)}
        </View>
        <Field label="What are you comparing?" value={name} onChangeText={setName} maxLength={120} placeholder="Short cover note or none" />
        {groups.map((g, i) => (
          <View key={i} style={{ gap: 8 }}>
            <Field label={`Group ${i + 1}`} value={g.label} onChangeText={(label) => edit(i, { label })} maxLength={80} placeholder="Name" />
            <Field label={`How you apply in group ${i + 1} (optional)`} value={g.details} onChangeText={(details) => edit(i, { details })} maxLength={300} />
            {groups.length > 2 ? <Button small variant="ghost" icon="close" title={`Remove group ${i + 1}`} onPress={() => setGroups(groups.filter((_, j) => j !== i))} style={{ alignSelf: "flex-start", paddingHorizontal: 0 }} /> : null}
          </View>
        ))}
        {groups.length < MAX_GROUPS ? <Button small variant="outline" icon="plus" title="Add a group" onPress={() => setGroups([...groups, { label: "", details: "" }])} style={{ alignSelf: "flex-start" }} /> : null}
        <Field label="Applications in each group" value={target} onChangeText={setTarget} keyboardType="number-pad" maxLength={4} hint={targetAdvice(usual, Number(target))} />
        {running > 0 ? <Muted style={{ fontSize: 12 }}>You already have {running} running. Each application can be in only one, so they will share your applications.</Muted> : null}
      </ScrollView>
      {error ? <View style={{ marginBottom: 12 }}><ErrorBox message={error} /></View> : null}
      <Button title="Start experiment" loading={busy} disabled={!name.trim() || groups.some((g) => !g.label.trim())} onPress={save} />
    </>
  );
}

const es = themed(() => ({
  block: { gap: 14, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
  next: { flexDirection: "row", gap: 8, backgroundColor: C.surface2, borderRadius: 10, padding: 12 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  range: { height: 14, justifyContent: "center" },
  axis: { height: 1, backgroundColor: C.border },
  bar: { position: "absolute", height: 3, borderRadius: 2 },
  point: { position: "absolute", width: 10, height: 10, borderRadius: 5, marginLeft: -5 },
  conclusion: { borderLeftWidth: 2, borderLeftColor: C.border, paddingLeft: 12 },
}));
