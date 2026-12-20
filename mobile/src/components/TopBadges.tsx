// Profile strip: the best badge of each set (highest tier first), then a + that opens Achievements.
// On a locked (free) plan it shows locked badges and the + leads to the Premium prompt there.
import { Pressable, StyleSheet, ScrollView, View } from "react-native";
import type { AchievementBadge, Achievements } from "../api";
import { C, ink, themed } from "../theme";
import { Badge3D, TIER_COLOR, TIER_LABEL } from "./Badge3D";
import { Text } from "./Typography";
import { Muted } from "./ui";

const TIERS: AchievementBadge["tier"][] = ["bronze", "silver", "gold", "platinum", "diamond"];

/** Same pick as the web app's topBadges(): best earned badge per set, tier first, then ladder progress. */
export function pickTopBadges(a: Achievements, n = 6) {
  return a.series
    .map((s) => {
      const earned = s.badges.filter((b) => b.earned);
      const b = earned[earned.length - 1];
      return b ? { b, s, rank: TIERS.indexOf(b.tier) * 100 + Math.round((earned.length / s.badges.length) * 99) } : null;
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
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
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, alignItems: "flex-start" }}>
        {data.locked
          ? (["gold", "platinum", "diamond"] as const).map((t, i) => (
              <View key={t} style={st.item}>
                <Badge3D tier={t} shape={(["hex", "shield", "round"] as const)[i]} icon={["applied", "interview", "streak"][i]} label="?" earned={false} padlock size={60} />
                <Text style={{ color: C.faint, fontSize: 10 }}>{TIER_LABEL[t]}</Text>
              </View>
            ))
          : top.map(({ b, s }) => (
              <Pressable key={b.id} onPress={onOpen} style={st.item} accessibilityLabel={`${b.title}, ${TIER_LABEL[b.tier]}`}>
                <Badge3D tier={b.tier} shape={s.shape} icon={s.icon} label={b.label} earned size={60} />
                <Text style={{ color: C.text, fontSize: 10, fontWeight: "600", textAlign: "center" }} numberOfLines={2}>{b.title}</Text>
                <Text style={{ color: ink(TIER_COLOR[b.tier]), fontSize: 9 }}>{TIER_LABEL[b.tier]}</Text>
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
  item: { width: 72, alignItems: "center", gap: 2 },
  plus: {
    width: 54, height: 54, borderRadius: 27, marginTop: 4, marginBottom: 6, borderWidth: 1, borderStyle: "dashed",
    borderColor: C.inputBorder, alignItems: "center", justifyContent: "center", backgroundColor: C.surface2,
  },
}));
