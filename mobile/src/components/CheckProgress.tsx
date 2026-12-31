// The openings check as it happens (the website's src/components/check-progress.tsx): which companies are being
// read, which are done and what each one had. Stays after the check until it's closed.
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Pressable, View } from "react-native";
import { describing, meanwhile, summary, type Live, type SiteState } from "../check-all";
import { C, themed } from "../theme";
import { BrandIcon } from "./BrandIcon";
import { JtLoader } from "./JtLoader";
import { Text } from "./Typography";
import { Button, Card, Muted } from "./ui";

/** How many finished companies show before "Show all". */
const FEW = 6;
const openings = (n: number) => `${n} new ${n === 1 ? "opening" : "openings"}`;

function Row({ s, checking }: { s: SiteState; checking: boolean }) {
  const again = s.state === "later" && checking;
  const said = s.found ? openings(s.found) : s.state === "read" ? "Nothing new" : again ? "Waiting" : "Not read";
  return (
    <View style={st.row} accessible accessibilityLabel={`${s.company}: ${said}`}>
      <Text style={[st.mark, { color: s.state === "read" ? C.primary : C.muted }]}>{s.state === "read" ? "✓" : again ? "…" : "!"}</Text>
      <View style={{ flex: 1 }}>
        <Text style={st.name}>{s.company}</Text>
        {s.state !== "read" && s.why ? <Muted style={st.small}>{s.why}{again ? " Trying again soon." : ""}</Muted> : null}
      </View>
      <Text style={[st.small, s.found ? { color: C.primary, fontWeight: "600" } : { color: C.muted }]}>{said}</Text>
    </View>
  );
}

export function CheckProgress({ live, checking, onClose }: { live: Live | null; checking: boolean; onClose: () => void }) {
  const [all, setAll] = useState(false);
  const bar = useRef(new Animated.Value(0)).current;
  const sum = live ? summary(live) : null;
  const part = sum?.total ? sum.done / sum.total : 0;
  useEffect(() => {
    const a = Animated.timing(bar, { toValue: part, duration: 400, useNativeDriver: false });
    a.start();
    return () => a.stop();
  }, [bar, part]);
  if (!live || !sum) return <Card><JtLoader size={36} label="Starting the check" /></Card>;

  const { reading, finished, done, total, found, later, jobs } = sum;
  const waiting = total - done - later - reading.filter((s) => !s.settled).length;
  const allRead = checking && total > 0 && done === total;
  const shown = all ? finished : finished.slice(0, FEW);
  return (
    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        {checking ? <ActivityIndicator size="small" color={C.primary} /> : <Text style={[st.mark, { color: C.primary }]}>✓</Text>}
        <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={st.title}>{!checking ? "Check finished" : allRead ? "Reading the job descriptions" : "Checking career sites"}</Text>
        <Muted style={st.count}>{done} of {total}</Muted>
        {!checking ? (
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close the check"><BrandIcon name="close" size={18} color={C.muted} dot="transparent" /></Pressable>
        ) : null}
      </View>
      <View accessibilityRole="progressbar" accessibilityLabel="Companies checked" accessibilityValue={{ min: 0, max: total, now: done }} style={st.track}>
        <Animated.View style={[st.fill, { width: bar.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] }) }]} />
      </View>
      <Muted style={st.small}>
        {openings(found)}{checking ? " so far" : ""}
        {allRead ? ` · ${describing(jobs)}`
          : checking ? `${waiting > 0 ? ` · ${waiting} still to come` : ""}${later > 0 ? ` · ${later} to try again` : ""}. This can take several minutes. Keep the app open.` : ""}
      </Muted>

      {checking && !allRead ? (
        <View style={{ gap: 6 }}>
          <Muted style={st.small}>Checking now</Muted>
          {reading.length ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {reading.map((s) => <View key={s.id} style={st.now}><Text style={st.nowText}>{s.company}</Text></View>)}
            </View>
          ) : <Text style={[st.small, { color: C.text }]}>{meanwhile(live)}</Text>}
        </View>
      ) : null}

      {finished.length ? (
        <View>
          <Muted style={st.small}>{checking ? "Checked" : "What was checked"}</Muted>
          {shown.map((s) => <Row key={s.id} s={s} checking={checking} />)}
          {finished.length > FEW ? <Button title={all ? "Show fewer" : `Show all ${finished.length}`} variant="ghost" small onPress={() => setAll(!all)} /> : null}
        </View>
      ) : null}
    </Card>
  );
}

const st = themed(() => ({
  title: { flex: 1, color: C.text, fontSize: 15, fontWeight: "700" },
  count: { fontSize: 13, fontVariant: ["tabular-nums"] },
  small: { fontSize: 12 },
  track: { height: 6, borderRadius: 3, backgroundColor: C.surface2, overflow: "hidden" },
  fill: { height: 6, borderRadius: 3, backgroundColor: C.primary },
  now: { borderRadius: 999, borderWidth: 1, borderColor: C.primary + "66", backgroundColor: C.primary + "1A", paddingHorizontal: 10, paddingVertical: 4 },
  nowText: { color: C.text, fontSize: 12, fontWeight: "600" },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 10, paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: C.border },
  mark: { width: 16, textAlign: "center", fontSize: 14, fontWeight: "700" },
  name: { color: C.text, fontSize: 14 },
}));
