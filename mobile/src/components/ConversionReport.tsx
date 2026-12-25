// Analytics: which companies, roles, levels, skills, resumes and habits bring callbacks. The server works it
// out and writes the sentences (src/lib/conversion.ts in the web app); this lays them out.
import { View } from "react-native";
import { C } from "../theme";
import { Heading, st } from "./AnalyticsReports";
import { BrandIcon, type IconName } from "./BrandIcon";
import { Text } from "./Typography";
import { Card, Muted } from "./ui";

// ---- Types (GET /analytics)
type Answer = {
  key: string; question: string; verdict: "clear" | "lead" | "even" | "unknown" | "record"; answer: string; detail: string;
  groups: { label: string; n: number; callbacks: number }[]; todo: string | null;
};
export type ConversionReport = {
  headline: string; basis: string; note: string; sent: number; settled: number; callbacks: number;
  rate: number; low: number; high: number; enough: boolean; answers: Answer[];
};

const VERDICTS: Record<Answer["verdict"], { label: string; icon: IconName; color: "primary" | "warn" | "muted" }> = {
  clear: { label: "Clear result", icon: "offer", color: "primary" },
  lead: { label: "A lead, not proven", icon: "stats", color: "warn" },
  even: { label: "No clear difference", icon: "info", color: "muted" },
  unknown: { label: "Can't tell yet", icon: "help", color: "muted" },
  record: { label: "From your records", icon: "notes", color: "muted" },
};
/** One decimal under 10%, whole numbers above. */
export const one = (v: number) => (v > 0 && v < 10 ? v.toFixed(1).replace(/\.0$/, "") : String(Math.round(v)));

export function ConversionReportCard({ report: r }: { report: ConversionReport }) {
  const figures = [
    { label: "Callback rate", value: `${one(r.rate)}%`, hint: `Probably ${one(r.low)}% to ${one(r.high)}%` },
    { label: "Callbacks", value: String(r.callbacks), hint: r.callbacks ? `About 1 in every ${Math.round(r.settled / r.callbacks)}` : "None yet" },
    { label: "Counted", value: String(r.settled), hint: `of ${r.sent} sent` },
  ];
  return (
    <Card style={{ gap: 14 }}>
      <Heading title="What gets me callbacks?" headline={r.enough ? r.headline : null} basis={r.basis} />
      {r.enough ? (
        <>
          <View style={st.figures}>
            {figures.map((x) => (
              <View key={x.label} style={{ flex: 1, gap: 1 }} accessible accessibilityLabel={`${x.label}: ${x.value}. ${x.hint}`}>
                <Muted style={{ fontSize: 11.5, lineHeight: 15 }}>{x.label}</Muted>
                <Text style={[st.tab, { color: C.text, fontSize: 18, fontWeight: "700" }]}>{x.value}</Text>
                <Muted style={{ fontSize: 11.5, lineHeight: 15 }}>{x.hint}</Muted>
              </View>
            ))}
          </View>
          <View style={{ gap: 20 }}>{r.answers.map((a) => <AnswerBlock key={a.key} answer={a} />)}</View>
          <Muted style={st.note}>{r.note}</Muted>
        </>
      ) : null}
    </Card>
  );
}

function AnswerBlock({ answer: a }: { answer: Answer }) {
  // The app can be older than the server, so a word it doesn't know must not crash it.
  const v = VERDICTS[a.verdict] ?? VERDICTS.unknown;
  const groups = a.groups.filter((g) => g.n > 0);
  const top = Math.max(0, ...groups.map((g) => g.callbacks / g.n));
  return (
    <View style={{ gap: 8 }}>
      <View style={{ gap: 3 }}>
        <Muted style={st.body}>{a.question}</Muted>
        <Text style={[st.strong, { fontSize: 15, lineHeight: 21 }]}>{a.answer}</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
          <BrandIcon name={v.icon} size={14} color={C[v.color]} dot="transparent" />
          <Text style={{ color: C[v.color], fontSize: 12, fontWeight: "600" }}>{v.label}</Text>
        </View>
      </View>
      {top > 0 && groups.length > 1 ? (
        <View style={{ gap: 8 }}>
          {groups.map((g) => (
            <View key={g.label} style={{ gap: 4 }}>
              <View style={st.row}>
                <Text style={{ color: C.text, fontSize: 12, flex: 1 }}>{g.label}</Text>
                <Text style={[st.tab, { color: C.muted, fontSize: 12 }]}>{g.callbacks} of {g.n}</Text>
              </View>
              <View style={st.track}><View style={[st.fill, { width: `${(g.callbacks / g.n / top) * 100}%` }]} /></View>
            </View>
          ))}
        </View>
      ) : null}
      <Muted style={st.body}>{a.detail}</Muted>
      {a.todo ? <Text style={st.text}><Text style={st.strong}>What to do:</Text> {a.todo}</Text> : null}
    </View>
  );
}
