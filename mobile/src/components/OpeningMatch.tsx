// Job Finder: how well a job fits, what to do about it, and everything behind the score. The server works it
// out and writes the sentences (src/lib/job-match.ts and opening-scores.ts in the web app); this lays them out.
import { Linking, Pressable, View } from "react-native";
import { C, themed } from "../theme";
import { BrandIcon, type IconName } from "./BrandIcon";
import { Text } from "./Typography";
import { Muted } from "./ui";

// ---- Types (GET /openings). Older servers don't send them.
export type OpeningMatch = {
  score: number; titleOnly: boolean; advice: string; why: string; ageDays: number | null;
  parts: { key: string; label: string; value: number | null; note: string }[];
  checks: { status: "met" | "gap" | "check"; text: string }[];
  have: string[];
  resume: { name: string; percent: number | null; add: string[]; versions: number } | null;
  copies: { location: string | null; url: string }[];
};

/** Older postings are Low priority on the server too: most people who apply have done so by then. */
export const MAX_AGE_DAYS = 7;
export const isWorth = (m: Partial<OpeningMatch>) => m.advice === "now" || m.advice === "apply";
export const hasMatch = (m: Partial<OpeningMatch>): m is OpeningMatch => typeof m.score === "number" && !!m.advice && !!m.parts;

/** Why a job was dismissed. Same keys and wording as DISMISS_REASONS on the server (src/lib/job-advice.ts). */
export const DISMISS_REASONS: Record<string, string> = {
  too_senior: "Too senior", too_junior: "Too junior", wrong_stack: "Wrong tech stack", low_pay: "Low pay",
  location: "Location", company: "Company", not_a_match: "Not a real match", other: "Other",
};
/** "Too senior 4 · Low pay 1", most common first; null when no reason was given. */
export function reasonSummary(jobs: { dismissReason?: string | null }[]) {
  const n = new Map<string, number>();
  for (const { dismissReason: r } of jobs) if (r && DISMISS_REASONS[r]) n.set(r, (n.get(r) ?? 0) + 1);
  return n.size ? [...n].sort((a, b) => b[1] - a[1]).map(([r, c]) => `${DISMISS_REASONS[r]} ${c}`).join(" · ") : null;
}

const ADVICE: Record<string, string> = {
  now: "Apply immediately", apply: "Apply", read: "Read it first", low: "Low priority", skip: "Skip", done: "Already applied",
};
const POINT: Record<string, { icon: IconName; color: "primary" | "danger" | "muted"; label: string }> = {
  met: { icon: "offer", color: "primary", label: "Met" },
  gap: { icon: "close", color: "danger", label: "Not met" },
  check: { icon: "help", color: "muted", label: "To check" },
};

export function Score({ match: m }: { match: OpeningMatch }) {
  return (
    <View style={{ minWidth: 52, alignItems: "center" }} accessible accessibilityLabel={m.titleOnly ? "No score yet, only the title could be read" : `${m.score}% match`}>
      <Text numberOfLines={1} style={[st.score, { color: isWorth(m) ? C.primary : C.muted }]}>{m.titleOnly ? "?" : `${m.score}%`}</Text>
      <Muted numberOfLines={1} style={{ fontSize: 11 }}>{m.titleOnly ? "no score" : "match"}</Muted>
    </View>
  );
}

/** The advice, the reason for it in a sentence, and the way in to the details. */
export function AdviceLine({ match: m, open, onToggle }: { match: OpeningMatch; open: boolean; onToggle: () => void }) {
  const tone = m.advice === "now" ? { backgroundColor: C.primary, borderColor: C.primary } : m.advice === "apply" ? { borderColor: C.primary } : null;
  const color = m.advice === "now" ? C.primaryText : m.advice === "apply" ? C.primary : m.advice === "read" ? C.text : C.muted;
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <View style={[st.pill, tone]}><Text style={{ color, fontSize: 12, fontWeight: "600" }}>{ADVICE[m.advice] ?? "Read it first"}</Text></View>
        <Pressable onPress={onToggle} hitSlop={10} accessibilityRole="button" accessibilityState={{ expanded: open }} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Text style={{ color: C.text, fontSize: 13, fontWeight: "600" }}>Details</Text>
          <View style={{ transform: [{ rotate: open ? "270deg" : "90deg" }] }}><BrandIcon name="chevron" size={14} color={C.muted} dot="transparent" /></View>
        </Pressable>
      </View>
      {m.why ? <Muted style={{ lineHeight: 18 }}>{m.why}</Muted> : null}
    </View>
  );
}

/** Everything behind the score, so the student can disagree with it. */
export function Reasons({ match: m }: { match: OpeningMatch }) {
  const r = m.resume;
  return (
    <View style={st.reasons}>
      {m.titleOnly ? <Muted style={st.body}>The description couldn't be read yet, so this goes by the title alone. Open the posting before deciding.</Muted> : null}
      <View style={{ gap: 12 }}>
        {m.parts.map((p) => {
          const percent = p.value === null ? null : Math.round(p.value * 100);
          return (
            <View key={p.key} style={{ gap: 4 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 10 }}>
                <Text style={st.strong}>{p.label}</Text>
                <Muted style={{ fontSize: 12 }}>{percent === null ? "Not stated" : `${percent}%`}</Muted>
              </View>
              <View style={st.track}>{percent === null ? null : <View style={[st.fill, { width: `${percent}%` }]} />}</View>
              <Muted style={{ fontSize: 12, lineHeight: 17 }}>{p.note}</Muted>
            </View>
          );
        })}
      </View>
      {m.checks.length ? (
        <Block title="Requirements">
          {m.checks.map((c) => {
            const p = POINT[c.status] ?? POINT.check;
            return (
              <View key={c.text} style={{ flexDirection: "row", gap: 8 }} accessible accessibilityLabel={`${p.label}: ${c.text}`}>
                <BrandIcon name={p.icon} size={18} color={C[p.color]} dot="transparent" />
                <Text style={[st.text, { flex: 1 }]}>{c.text}</Text>
              </View>
            );
          })}
        </Block>
      ) : null}
      {m.have.length ? <Block title="You have"><Muted style={st.body}>{m.have.join(", ")}</Muted></Block> : null}
      {r ? (
        <Block title="Resume to send">
          <Muted style={st.body}>
            <Text style={st.text}>{r.name}</Text>
            {r.percent !== null ? ` shows ${r.percent}% of the skills asked for` : ""}
            {r.versions > 1 ? `, the best of your ${r.versions} versions` : ""}.
            {r.add.length ? ` You have ${r.add.join(", ")}, but this resume doesn't mention ${r.add.length > 1 ? "them" : "it"}.` : ""}
          </Muted>
        </Block>
      ) : null}
      {m.copies.length ? (
        <Block title="Also listed at">
          {m.copies.map((c) => (
            <Text key={c.url} style={[st.text, { textDecorationLine: "underline" }]} accessibilityRole="link" onPress={() => Linking.openURL(c.url).catch(() => {})}>{c.location || "Another link"}</Text>
          ))}
        </Block>
      ) : null}
      <Muted style={{ fontSize: 12, lineHeight: 17 }}>An estimate of how well the job fits you, not your chance of being shortlisted.</Muted>
    </View>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return <View style={{ gap: 6 }}><Text style={st.strong}>{title}</Text>{children}</View>;
}

const st = themed(() => ({
  score: { fontSize: 19, fontWeight: "700", fontVariant: ["tabular-nums"] },
  pill: { borderWidth: 1, borderColor: C.border, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  reasons: { gap: 16, backgroundColor: C.surface2, borderRadius: 12, padding: 14 },
  strong: { color: C.text, fontSize: 13, fontWeight: "600" },
  text: { color: C.text, fontSize: 13, lineHeight: 19 },
  body: { lineHeight: 19 },
  track: { height: 6, borderRadius: 3, backgroundColor: C.border, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 3, backgroundColor: C.primary },
}));
