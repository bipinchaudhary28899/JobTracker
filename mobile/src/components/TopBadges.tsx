// Profile strip: the highest badges so far, then a + that opens Achievements. On a locked (free) plan
// it shows blank badges and the + leads to the Premium prompt there.
import { Pressable, ScrollView, View } from "react-native";
import type { Achievements } from "../api";
import { C, ink, themed } from "../theme";
import { Badge3D, TIER_COLOR, TIER_LABEL, TIERS } from "./Badge3D";
import { currentLevel } from "./BadgeTile";
import { Text } from "./Typography";
import { Muted } from "./ui";

const SAMPLES = [["applications", "gold"], ["interviews", "platinum"], ["apply_streak", "diamond"]] as const;

/** Same pick as the web app's topBadges(): highest level first, then furthest along, then newest. */
function pickTopBadges(a: Achievements, n = 6) {
  return a.series
    .flatMap((s) => {
      const b = currentLevel(s);
      return b ? [{ b, s, rank: TIERS.indexOf(b.tier) + (s.next?.progress ?? 1) * 0.99 }] : [];
    })
    .sort((x, y) => y.rank - x.rank || (y.b.earnedAt ?? "").localeCompare(x.b.earnedAt ?? ""))
    .slice(0, n);
}

export function TopBadges({ data, onOpen }: { data: Achievements; onOpen: () => void }) {
  const top = data.locked ? [] : pickTopBadges(data);
  const more = Math.max(data.summary.earned - top.length, 0);
  return (
    <View style={st.card}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
        <Text style={{ color: C.text, fontSize: 15, fontWeight: "700" }}>Top badges</Text>
        <Muted style={{ fontSize: 12 }}>{data.locked ? "Premium" : `${data.summary.earned} of ${data.summary.total} earned`}</Muted>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={st.strip} contentContainerStyle={st.stripInner}>
        {data.locked
          ? SAMPLES.map(([badge, tier]) => (
              <View key={badge} style={st.item}>
                <Badge3D badge={badge} tier={tier} reached={false} size={68} />
                <Text style={{ color: C.faint, fontSize: 11 }}>{TIER_LABEL[tier]}</Text>
              </View>
            ))
          : top.map(({ b, s }) => (
              <Pressable key={s.key} onPress={onOpen} style={st.item} accessibilityRole="button" accessibilityLabel={`${s.name}, ${TIER_LABEL[b.tier]}`}>
                <Badge3D badge={s.key} tier={b.tier} level={b.threshold} size={68} />
                <Text style={{ color: C.text, fontSize: 11, fontWeight: "600", textAlign: "center" }} numberOfLines={2}>{s.name}</Text>
                <Text style={{ color: ink(TIER_COLOR[b.tier]), fontSize: 10 }}>{TIER_LABEL[b.tier]}</Text>
              </Pressable>
            ))}
        {!data.locked && top.length === 0 ? <Muted style={{ alignSelf: "center", marginRight: 8 }}>No badges yet.</Muted> : null}
        <Pressable onPress={onOpen} style={st.item} accessibilityRole="button" accessibilityLabel="See all achievements">
          {({ pressed }) => (
            <>
              <View style={[st.plus, pressed && { borderColor: C.primary }]}>
                <Text style={{ color: pressed ? C.primary : C.muted, fontSize: 26, lineHeight: 30 }}>+</Text>
              </View>
              <Text style={{ color: C.muted, fontSize: 10 }}>{more ? `${more} more` : "See all"}</Text>
            </>
          )}
        </Pressable>
      </ScrollView>
    </View>
  );
}

const st = themed(() => ({
  card: { backgroundColor: C.surface, borderColor: C.border, borderWidth: 1, borderRadius: 16, padding: 14, gap: 10 },
  // The strip scrolls right up to the card's edges.
  strip: { marginHorizontal: -14 },
  stripInner: { paddingHorizontal: 14, gap: 2, alignItems: "flex-start" },
  item: { width: 84, alignItems: "center", gap: 2 }, // fits "Weekday streak" on one line
  plus: {
    width: 54, height: 54, borderRadius: 27, marginTop: 4, marginBottom: 6, borderWidth: 1, borderStyle: "dashed",
    borderColor: C.inputBorder, alignItems: "center", justifyContent: "center", backgroundColor: C.surface2,
  },
}));
