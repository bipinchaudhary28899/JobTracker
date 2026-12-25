// Analytics: what the rejections have in common, and which cause they point to. The server works it out and
// writes the sentences (src/lib/rejections.ts in the web app); this lays them out.
import { View } from "react-native";
import { C } from "../theme";
import { Figures, Fold, Heading, st } from "./AnalyticsReports";
import { Text } from "./Typography";
import { Card, Muted } from "./ui";

// ---- Types (GET /analytics)
type Cause = {
  key: string; name: string; verdict: "likely" | "possible" | "unlikely" | "unknown"; summary: string; finding: string; action: string;
  parts: { label: string; n: number }[]; n: number; checked: number; examples: string[];
};
export type RejectionReport = {
  headline: string; basis: string; note: string; enough: boolean; total: number; unclear: number;
  stages: { label: string; n: number }[]; concentration: string | null; causes: Cause[];
};

const FOLDED: { verdict: Cause["verdict"]; title: string; note: string }[] = [
  { verdict: "unknown", title: "Can't tell yet", note: "Could matter, but the details needed to check aren't recorded." },
  { verdict: "unlikely", title: "No clear sign", note: "Your rejections don't point here." },
];

/** The causes the rejections point to in full, the rest behind a tap. */
export function RejectionReportCard({ report: r }: { report: RejectionReport }) {
  const suspects = r.causes.filter((c) => c.verdict === "likely" || c.verdict === "possible");
  return (
    <Card style={{ gap: 14 }}>
      <Heading title="Why am I getting rejected?" headline={r.enough ? r.headline : null} basis={r.basis} />
      {r.enough ? (
        <>
          <Figures rows={r.stages.map((x) => ({ ...x, share: `${Math.round((x.n / r.total) * 100)}%` }))} />
          {r.concentration ? <Text style={st.text}>{r.concentration}</Text> : null}
          {suspects.map((c) => <CauseBlock key={c.key} cause={c} />)}
          <View style={{ marginBottom: -4 }}>
            {FOLDED.map((x) => {
              const causes = r.causes.filter((c) => c.verdict === x.verdict);
              return causes.length ? (
                <Fold key={x.title} title={x.title} count={causes.length} note={x.note}>
                  {causes.map((c) => <CauseBlock key={c.key} cause={c} />)}
                </Fold>
              ) : null;
            })}
          </View>
          <Muted style={st.note}>
            {r.unclear ? `${r.unclear} of ${r.total} rejections have no level, experience range or skills recorded, so they can't be checked for job fit. ` : ""}{r.note}
          </Muted>
        </>
      ) : null}
    </Card>
  );
}

function CauseBlock({ cause: c }: { cause: Cause }) {
  const parts = c.parts.filter((p) => p.n > 0);
  const verdict = c.verdict === "likely" ? { label: "Likely cause", color: C.danger } : c.verdict === "possible" ? { label: "Possible cause", color: C.warn } : null;
  return (
    <View style={{ gap: 8 }}>
      <View style={{ gap: 3 }}>
        <Text style={st.strong}>{c.name}</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 8 }}>
          {verdict ? <Text style={{ color: verdict.color, fontSize: 12, fontWeight: "600" }}>{verdict.label}</Text> : null}
          <Muted style={[st.tab, { fontSize: 12 }]}>{c.summary}</Muted>
        </View>
      </View>
      <Muted style={st.body}>{c.finding}</Muted>
      {parts.length ? (
        <View style={{ gap: 8 }}>
          {parts.map((p) => (
            <View key={p.label} style={{ gap: 4 }}>
              <View style={st.row}>
                <Text style={{ color: C.text, fontSize: 12, flex: 1 }}>{p.label}</Text>
                <Text style={[st.tab, { color: C.muted, fontSize: 12 }]}>{p.n} of {c.checked}</Text>
              </View>
              <View style={st.track}><View style={[st.fill, { width: `${(p.n / c.checked) * 100}%` }]} /></View>
            </View>
          ))}
        </View>
      ) : null}
      {c.examples.length ? (
        <View style={{ gap: 2 }}>
          <Text style={{ color: C.text, fontSize: 12, fontWeight: "600" }}>For example</Text>
          {c.examples.map((x, i) => <Muted key={i} style={st.note}>{x}</Muted>)}
        </View>
      ) : null}
      {c.verdict === "unlikely" ? null : <Text style={st.text}><Text style={st.strong}>What to do:</Text> {c.action}</Text>}
    </View>
  );
}
