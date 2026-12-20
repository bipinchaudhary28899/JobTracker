import { useState } from "react";
import { FlatList, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, errorMessage, type AchievementSeries, type Achievements } from "../api";
import { Badge3D, TIER_COLOR, TIER_LABEL } from "../components/Badge3D";
import { BrandIcon } from "../components/BrandIcon";
import { Text } from "../components/Typography";
import { Button, Card, ErrorState, Loading, Muted, useToast } from "../components/ui";
import { useLoad } from "../useLoad";
import { C, ink, themed } from "../theme";

const GROUPS: { key: string; label: string }[] = [
  { key: "applications", label: "Applications" },
  { key: "consistency", label: "Consistency" },
  { key: "responses", label: "Responses" },
  { key: "interviews", label: "Interviews" },
  { key: "offers", label: "Offers" },
  { key: "networking", label: "Networking" },
];
const TIERS = ["bronze", "silver", "gold", "platinum", "diamond"] as const;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

function SeriesCard({ s, locked }: { s: AchievementSeries; locked: boolean }) {
  const nextIdx = s.badges.findIndex((b) => !b.earned);
  const earned = s.badges.filter((b) => b.earned).length;
  const hint = s.percentHint ? s.display : null;
  return (
    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: C.text, fontSize: 15, fontWeight: "700" }}>{s.name}</Text>
          <Muted style={{ fontSize: 12 }}>{s.description}</Muted>
        </View>
        {!locked ? (
          <View style={{ alignItems: "flex-end" }}>
            <Text style={{ color: C.text, fontSize: 22, fontWeight: "700" }}>{hint || s.value === null ? "–" : s.display}</Text>
            <Muted style={{ fontSize: 11 }}>{earned} of {s.badges.length}</Muted>
          </View>
        ) : null}
      </View>
      {!locked && s.next ? (
        <View style={{ gap: 5 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
            <Muted style={{ fontSize: 12, flex: 1 }} numberOfLines={1}>Next: <Text style={{ color: C.text, fontSize: 12 }}>{s.next.title}</Text></Muted>
            <Muted style={{ fontSize: 12 }}>{hint ?? (s.key === "response_rate" ? `${s.next.remaining} points to go` : `${s.next.remaining.toLocaleString("en-IN")} to go`)}</Muted>
          </View>
          <View style={st.track}>
            <View style={[st.fill, { width: `${Math.round(s.next.progress * 100)}%`, backgroundColor: TIER_COLOR[s.badges[nextIdx]?.tier ?? "bronze"] }]} />
          </View>
        </View>
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 4 }}>
        {s.badges.map((b, i) => {
          const isNext = !locked && i === nextIdx;
          const sub = b.earned ? (b.earnedAt ? day(b.earnedAt) : "Earned") : isNext ? `${Math.round((s.next?.progress ?? 0) * 100)}%` : TIER_LABEL[b.tier];
          return (
            <View key={b.id} style={{ width: 84, alignItems: "center" }}>
              <Badge3D
                tier={b.tier} shape={s.shape} icon={s.icon} label={b.label} earned={b.earned} padlock={locked}
                progress={isNext ? s.next?.progress ?? 0 : null} size={74}
                accessibilityLabel={`${b.title}, ${TIER_LABEL[b.tier]}, ${b.earned ? "earned" : "not earned"}`}
              />
              <Text style={{ color: b.earned ? C.text : C.muted, fontSize: 11, fontWeight: "600", textAlign: "center" }} numberOfLines={2}>{b.title}</Text>
              <Text style={{ color: b.earned ? ink(TIER_COLOR[b.tier]) : C.faint, fontSize: 10 }}>{sub}</Text>
            </View>
          );
        })}
      </ScrollView>
    </Card>
  );
}

export function AchievementsScreen() {
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { data, error, reload, refreshing, onRefresh } = useLoad(() => api<Achievements>("/achievements"), "Couldn't load your achievements.");
  const [requesting, setRequesting] = useState(false);
  const [requested, setRequested] = useState(false);
  const requestPremium = async () => {
    setRequesting(true);
    try {
      const r = await api<{ ok?: boolean; error?: string }>("/plan", { method: "POST", body: { feature: "achievements" } });
      if (r.error) toast(r.error, "error");
      else { setRequested(true); toast("Premium requested", "success"); }
    } catch (e) {
      toast(errorMessage(e, "Couldn't send the request. Try again."), "error");
    } finally {
      setRequesting(false);
    }
  };
  if (!data && error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const locked = data.locked;
  const rows: ({ kind: "group"; key: string; label: string } | { kind: "series"; key: string; s: AchievementSeries })[] = [];
  for (const g of GROUPS) {
    const list = data.series.filter((x) => x.group === g.key);
    if (!list.length) continue;
    rows.push({ kind: "group", key: `g-${g.key}`, label: g.label });
    for (const x of list) rows.push({ kind: "series", key: x.key, s: x });
  }

  return (
    // Virtualised: only the cards on screen are drawn (each holds up to 10 detailed 3D badges).
    <FlatList
      data={rows}
      keyExtractor={(r) => r.key}
      initialNumToRender={3}
      maxToRenderPerBatch={3}
      windowSize={5}
      removeClippedSubviews
      contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 32 }}
      ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
      refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.primary} colors={[C.primaryText]} progressBackgroundColor={C.primary} onRefresh={onRefresh} />}
      ListHeaderComponent={<View style={{ gap: 16, marginBottom: 16 }}>
      {locked ? (
        <Card style={{ gap: 12, alignItems: "center" }}>
          <View style={{ flexDirection: "row" }}>
            <Badge3D tier="gold" shape="hex" icon="applied" label="250" earned size={64} />
            <Badge3D tier="platinum" shape="shield" icon="interview" label="25" earned size={64} />
            <Badge3D tier="diamond" shape="round" icon="streak" label="60" earned size={64} />
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <BrandIcon name="key" size={16} color={C.text} dot="transparent" />
            <Text style={{ color: C.text, fontSize: 17, fontWeight: "700" }}>Achievements is a Premium feature</Text>
          </View>
          <Muted style={{ textAlign: "center" }}>
            Unlock {data.summary.total} 3D badges for applications, interviews, offers and streaks, earned automatically from what you already track.
          </Muted>
          {data.access.requested || requested ? (
            <Muted style={{ color: C.primary }}>Premium requested. You'll get it as soon as it's approved.</Muted>
          ) : (
            <Button title="Request Premium" icon="star" loading={requesting} onPress={requestPremium} style={{ alignSelf: "stretch" }} />
          )}
        </Card>
      ) : (
        <Card style={{ gap: 10 }}>
          <Text style={{ color: C.text, fontSize: 15 }}>
            <Text style={{ fontWeight: "700", fontSize: 15, color: C.text }}>{data.summary.earned}</Text> of {data.summary.total} badges earned
          </Text>
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            {TIERS.map((t) => (
              <View key={t} style={st.tierChip}>
                <View style={[st.dot, { backgroundColor: TIER_COLOR[t] }]} />
                <Text style={{ color: C.text, fontSize: 12 }}>{data.summary.byTier[t]}</Text>
              </View>
            ))}
          </View>
          {data.summary.latest.length ? (
            <>
              <Muted style={{ marginTop: 4 }}>Recently earned</Muted>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                {data.summary.latest.map((b) => (
                  <View key={b.id} style={{ width: 110, alignItems: "center", gap: 2 }}>
                    <Badge3D tier={b.tier} shape={b.shape} icon={b.icon} label={b.label} earned size={96} accessibilityLabel={`${b.title}, ${TIER_LABEL[b.tier]}`} />
                    <Text style={{ color: C.text, fontSize: 12, fontWeight: "700", textAlign: "center" }} numberOfLines={2}>{b.title}</Text>
                    <Text style={{ color: ink(TIER_COLOR[b.tier]), fontSize: 10 }}>{TIER_LABEL[b.tier]}{b.earnedAt ? ` · ${day(b.earnedAt)}` : ""}</Text>
                  </View>
                ))}
              </ScrollView>
            </>
          ) : null}
        </Card>
      )}

      </View>}
      renderItem={({ item: r }) =>
        r.kind === "group" ? (
          <Text style={{ color: C.text, fontSize: 18, fontWeight: "700", marginTop: 8 }} accessibilityRole="header">{r.label}</Text>
        ) : (
          <SeriesCard s={r.s} locked={locked} />
        )
      }
    />
  );
}

const st = themed(() => ({
  track: { height: 6, borderRadius: 3, backgroundColor: C.surface2, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 3 },
  tierChip: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderColor: C.border, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  dot: { width: 10, height: 10, borderRadius: 5 },
}));
