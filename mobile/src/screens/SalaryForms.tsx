// The Salary screen's two forms: a step of a negotiation, and a pay benchmark.
import { useRoute, type RouteProp } from "@react-navigation/native";
import { useMemo, useState } from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import { api } from "../api";
import { Text } from "../components/Typography";
import { Button, Card, Chip, DateStepper, ErrorBox, ErrorState, Field, FormScroll, Loading, Muted, StatusBadge, Toggle } from "../components/ui";
import { useNav, type RootStackParams } from "../nav";
import { TALK_KINDS, type Benchmark, type SalaryApp, type SalaryData, type Talk, type TalkKind } from "../salary";
import { C, themed } from "../theme";
import { useLoad } from "../useLoad";
import { useSave } from "../useSave";

const loadSalary = () => api<SalaryData>("/salary");
const confirmDelete = (title: string, onDelete: () => void) =>
  Alert.alert(title, undefined, [{ text: "Cancel", style: "cancel" }, { text: "Delete", style: "destructive", onPress: onDelete }]);

/** Adds a step to an application's negotiation, or edits one when `id` is given. */
export function SalaryStepScreen() {
  const params = useRoute<RouteProp<RootStackParams, "SalaryStep">>().params;
  const { data: d, error, reload } = useLoad(loadSalary, "Couldn't load your applications.");
  const [picked, setPicked] = useState<string | null>(null);
  if (!d) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />;
  const talk = params?.id ? d.talks.find((t) => t.id === params.id) : undefined;
  if (params?.id && !talk) return <ErrorState message="This entry no longer exists." onRetry={reload} />;
  const app = d.apps.find((a) => a.id === (talk?.applicationId ?? params?.applicationId ?? picked));
  return app ? <StepForm app={app} talk={talk ?? null} today={d.today} /> : <AppPicker apps={d.apps} onPick={setPicked} />;
}

function StepForm({ app, talk: t, today }: { app: SalaryApp; talk: Talk | null; today: string }) {
  const nav = useNav();
  const [kind, setKind] = useState<TalkKind>(t?.kind ?? "offered");
  const [day, setDay] = useState(t?.day ?? today);
  const [ctc, setCtc] = useState(String(t?.ctc ?? ""));
  const [fixed, setFixed] = useState(String(t?.fixed ?? ""));
  const [joining, setJoining] = useState(String(t?.joining ?? ""));
  const [note, setNote] = useState(t?.note ?? "");
  const [markOffer, setMarkOffer] = useState(!t);
  const { saving, message, err, run } = useSave(() => nav.goBack());
  const money = kind !== "note" && kind !== "declined";
  const canMark = (kind === "offered" || kind === "accepted") && app.status !== "offer";

  const save = () => run(() => api(t ? `/salary/talks/${t.id}` : "/salary/talks", {
    method: t ? "PATCH" : "POST",
    body: {
      applicationId: app.id, kind, day, note, markOffer: canMark && markOffer,
      ...(money ? { ctc: ctc.trim(), fixed: fixed.trim(), joining: kind === "asked" ? "" : joining.trim() } : {}),
    },
  }), t ? "Step saved" : "Step added");

  return (
    <FormScroll>
      <View>
        <Text style={{ color: C.text, fontSize: 17, fontWeight: "700" }}>{app.company}</Text>
        <Muted>{app.title}</Muted>
      </View>
      <Card style={{ gap: 10 }}>
        <Text style={{ color: C.text, fontWeight: "600" }}>What happened</Text>
        <View style={st.chips}>{TALK_KINDS.map((k) => <Chip key={k.key} label={k.label} active={kind === k.key} onPress={() => setKind(k.key)} />)}</View>
      </Card>
      {money ? (
        <>
          <Field label={kind === "accepted" ? "Final CTC (LPA), if it changed" : "Total CTC (LPA)"} value={ctc} onChangeText={setCtc} error={err("ctc")} keyboardType="decimal-pad" autoFocus={!t} />
          <View style={{ flexDirection: "row", gap: 10 }}>
            <View style={{ flex: 1 }}><Field label="Of which fixed (LPA)" value={fixed} onChangeText={setFixed} error={err("fixed")} keyboardType="decimal-pad" /></View>
            {kind !== "asked" ? <View style={{ flex: 1 }}><Field label="Joining bonus (lakhs)" value={joining} onChangeText={setJoining} error={err("joining")} keyboardType="decimal-pad" /></View> : null}
          </View>
        </>
      ) : null}
      <View style={{ gap: 6 }}>
        <Muted style={{ fontSize: 12 }}>Date</Muted>
        <DateStepper value={day} onChange={setDay} today={today} />
      </View>
      <Field label={kind === "note" ? "Note" : "Note (optional)"} value={note} onChangeText={setNote} error={err("note")} maxLength={2000} multiline
        placeholder="Who said it, what else was discussed, deadline to reply" />
      {canMark ? <Toggle label="Move to Offer Received" sub="Changes this application's status" value={markOffer} onChange={setMarkOffer} /> : null}
      {message ? <ErrorBox message={message} /> : null}
      <Button title={t ? "Save" : "Add"} loading={saving} disabled={(kind === "asked" || kind === "offered") ? !ctc.trim() : kind === "note" && !note.trim()} onPress={save} />
      {t ? <Button title="Delete step" variant="dangerOutline" small disabled={saving}
        onPress={() => confirmDelete("Delete this step?", () => run(() => api(`/salary/talks/${t.id}`, { method: "DELETE" }), "Step deleted"))} /> : null}
    </FormScroll>
  );
}

/** Finds an application by company or role. Those with interviews or offers come first. */
function AppPicker({ apps, onPick }: { apps: SalaryApp[]; onPick: (id: string) => void }) {
  const [q, setQ] = useState("");
  const found = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const rank = (a: SalaryApp) => (a.status === "offer" ? 0 : a.status.startsWith("interview") ? 1 : a.status === "recruiter_contacted" ? 2 : 3);
    return apps.filter((a) => words.every((w) => `${a.company} ${a.title}`.toLowerCase().includes(w)))
      .sort((x, y) => rank(x) - rank(y)).slice(0, 12);
  }, [apps, q]);
  return (
    <FormScroll>
      <Muted>{apps.length ? "Which application is this about?" : "Add an application first, then record its pay here."}</Muted>
      {apps.length ? <Field label="Search company or role" value={q} onChangeText={setQ} autoCorrect={false} /> : null}
      {found.length ? (
        <View style={st.list}>
          {found.map((a, i) => (
            <Pressable key={a.id} onPress={() => onPick(a.id)} accessibilityRole="button"
              style={({ pressed }) => [st.app, i === found.length - 1 && { borderBottomWidth: 0 }, pressed && { backgroundColor: C.surface2 }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: C.text, fontWeight: "600" }} numberOfLines={1}>{a.company}</Text>
                <Muted style={{ fontSize: 12 }} numberOfLines={1}>{a.title}</Muted>
              </View>
              <StatusBadge status={a.status} />
            </Pressable>
          ))}
        </View>
      ) : apps.length ? <Muted>No application matches.</Muted> : null}
    </FormScroll>
  );
}

/** Adds a pay benchmark, or edits one when `id` is given. */
export function SalaryBenchmarkScreen() {
  const id = useRoute<RouteProp<RootStackParams, "SalaryBenchmark">>().params?.id;
  const { data: d, error, reload } = useLoad(loadSalary, "Couldn't load this benchmark.");
  if (!d) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />;
  const b = id ? d.benchmarks.find((x) => x.id === id) : undefined;
  if (id && !b) return <ErrorState message="This benchmark no longer exists." onRetry={reload} />;
  return <BenchmarkForm b={b ?? null} today={d.today} />;
}

function BenchmarkForm({ b, today }: { b: Benchmark | null; today: string }) {
  const nav = useNav();
  const [v, setV] = useState({
    role: b?.role ?? "", company: b?.company ?? "", location: b?.location ?? "", experience: b?.experience ?? "",
    low: String(b?.low ?? ""), typical: String(b?.typical ?? ""), high: String(b?.high ?? ""),
    source: b?.source ?? "", sourceUrl: b?.sourceUrl ?? "", checkedOn: b?.checkedOn ?? today,
  });
  const { saving, message, err, run } = useSave(() => nav.goBack());
  const field = (k: keyof typeof v, label: string, props: Partial<React.ComponentProps<typeof Field>> = {}) => (
    <View style={{ flex: 1 }}><Field label={label} value={v[k]} onChangeText={(x) => setV((s) => ({ ...s, [k]: x }))} error={err(k)} {...props} /></View>
  );
  const amount = { keyboardType: "decimal-pad" } as const;
  const save = () => {
    const url = v.sourceUrl.trim();
    const body = { ...v, low: v.low.trim(), typical: v.typical.trim(), high: v.high.trim(), sourceUrl: url && !/^[a-z][a-z0-9+.-]*:/i.test(url) ? `https://${url}` : url };
    return run(() => api(b ? `/salary/benchmarks/${b.id}` : "/salary/benchmarks", { method: b ? "PATCH" : "POST", body }), b ? "Benchmark saved" : "Benchmark added");
  };
  return (
    <FormScroll>
      <Muted>Fill in the amounts the source gives. One is enough.</Muted>
      {field("role", "Role", { maxLength: 120, placeholder: "Software Engineer II", autoFocus: !b })}
      <View style={st.row}>{field("low", "Low (LPA)", amount)}{field("typical", "Typical (LPA)", amount)}{field("high", "High (LPA)", amount)}</View>
      {field("source", "Source", { maxLength: 120, placeholder: "AmbitionBox" })}
      {field("company", "Company (optional)", { maxLength: 120 })}
      <View style={st.row}>{field("experience", "Experience (optional)", { maxLength: 40, placeholder: "3–5 years" })}{field("location", "Location (optional)", { maxLength: 120 })}</View>
      {field("sourceUrl", "Link (optional)", { maxLength: 2000, placeholder: "https://", keyboardType: "url", autoCapitalize: "none", autoCorrect: false })}
      <View style={{ gap: 6 }}>
        <Muted style={{ fontSize: 12 }}>Checked on</Muted>
        <DateStepper value={v.checkedOn} onChange={(checkedOn) => setV((s) => ({ ...s, checkedOn }))} today={today} quick={[0, -7, -30]} />
      </View>
      {message ? <ErrorBox message={message} /> : null}
      <Button title={b ? "Save" : "Add benchmark"} loading={saving} disabled={!v.role.trim() || !v.source.trim() || !(v.low.trim() || v.typical.trim() || v.high.trim())} onPress={save} />
      {b ? <Button title="Delete benchmark" variant="dangerOutline" small disabled={saving}
        onPress={() => confirmDelete("Delete this benchmark?", () => run(() => api(`/salary/benchmarks/${b.id}`, { method: "DELETE" }), "Benchmark deleted"))} /> : null}
    </FormScroll>
  );
}

const st = themed(() => ({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  row: { flexDirection: "row", gap: 10 },
  list: { backgroundColor: C.surface, borderRadius: 16, borderWidth: 1, borderColor: C.border, overflow: "hidden" },
  app: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
}));
