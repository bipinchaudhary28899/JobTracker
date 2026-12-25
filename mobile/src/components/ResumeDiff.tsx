// The lines that differ between two resume texts, with what changed and the recorded reason (the web app's
// src/components/resume-diff.tsx on a phone).
import { View } from "react-native";
import { C, themed } from "../theme";
import { Text } from "./Typography";
import { Muted } from "./ui";

export type Evidence = { source: string; quote: string };
type Row = {
  op: "same" | "added" | "removed" | "changed" | "moved"; label: string | null; what: string;
  words: { text: string; op: "same" | "added" | "removed" }[]; why: { reason: string; evidence: Evidence[]; by?: string | null }[]; unbacked: string[];
};
export type ResumeDiff = {
  groups: { section: string; entry: string | null; rows: Row[] }[];
  counts: { added: number; removed: number; changed: number; moved: number }; same: number; layoutOnly: boolean;
};

const OPS: Record<Row["op"], { label: string; color: "primary" | "danger" | "text" | "muted" }> = {
  added: { label: "Added", color: "primary" }, removed: { label: "Removed", color: "danger" },
  changed: { label: "Changed", color: "text" }, moved: { label: "Moved", color: "muted" }, same: { label: "Same", color: "muted" },
};

export function DiffView({ diff }: { diff: ResumeDiff }) {
  const groups = diff.groups.map((g) => ({ ...g, rows: g.rows.filter((r) => r.op !== "same") })).filter((g) => g.rows.length);
  if (!groups.length) return <Muted style={st.body}>{diff.layoutOnly ? "The wording is the same. Only spacing, formatting or comments in the LaTeX differ." : "These two texts are the same."}</Muted>;
  const c = diff.counts;
  const counts = ([[c.changed, "changed"], [c.added, "added"], [c.removed, "removed"], [c.moved, "moved"]] as const).filter(([n]) => n).map(([n, w]) => `${n} ${w}`).join(", ");
  return (
    <View style={{ gap: 18 }}>
      <Muted style={st.body}>{counts}. {diff.same} {diff.same === 1 ? "line is" : "lines are"} the same.</Muted>
      {groups.map((g) => (
        <View key={`${g.section}|${g.entry}`} style={{ gap: 8 }}>
          <Text style={st.strong} accessibilityRole="header">{g.entry ?? g.section}</Text>
          {g.rows.map((r, i) => {
            const op = OPS[r.op] ?? OPS.changed;
            return (
              <View key={i} style={st.row}>
                <Muted style={{ fontSize: 12, lineHeight: 17 }}><Text style={{ color: C[op.color], fontSize: 12, fontWeight: "600" }}>{op.label}</Text>{r.label ? `  ${r.label}` : ""}{r.what ? `  ${r.what}` : ""}</Muted>
                <Text style={st.text}>
                  {r.words.map((w, k) => (
                    <Text key={k} style={w.op === "added" ? st.added : w.op === "removed" ? st.removed : undefined}>{k ? " " : ""}{w.text}</Text>
                  ))}
                </Text>
                {r.why.map((w, k) => (
                  <View key={k} style={st.why}>
                    <Text style={st.small}><Text style={[st.small, { fontWeight: "600" }]}>Why:</Text> {w.reason}{w.by ? ` (${w.by})` : ""}</Text>
                    <EvidenceList evidence={w.evidence} />
                  </View>
                ))}
                {r.why.length ? null : <Muted style={{ fontSize: 12 }}>No reason was recorded for this line.</Muted>}
                {r.unbacked.length ? <Text style={[st.small, { color: C.danger }]}>Not in your profile or base resume: {r.unbacked.join(", ")}. Remove it unless it's true.</Text> : null}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

export function EvidenceList({ evidence }: { evidence: Evidence[] }) {
  return <>{evidence.map((e, i) => <Muted key={i} style={{ fontSize: 12, lineHeight: 17 }} numberOfLines={3}>{e.source}: “{e.quote}”</Muted>)}</>;
}

const st = themed(() => ({
  body: { lineHeight: 19 },
  strong: { color: C.text, fontSize: 14, fontWeight: "600" },
  text: { color: C.text, fontSize: 14, lineHeight: 21 },
  small: { color: C.text, fontSize: 12, lineHeight: 17 },
  row: { gap: 8, borderWidth: 1, borderColor: C.border, borderRadius: 12, padding: 12 },
  why: { gap: 3, backgroundColor: C.surface2, borderRadius: 8, padding: 10 },
  added: { backgroundColor: C.primary + "2e" },
  removed: { color: C.muted, textDecorationLine: "line-through" },
}));
