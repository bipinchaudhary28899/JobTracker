import { useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, errorMessage, type AchievementSeries, type Achievements } from "../api";
import { Badge3D, TIER_COLOR, TIER_LABEL, TIERS } from "../components/Badge3D";
import { BadgeTile } from "../components/BadgeTile";
import { BrandIcon } from "../components/BrandIcon";
import { Text } from "../components/Typography";
import { Button, Card, ErrorState, Loading, Muted, useToast } from "../components/ui";
import { useLoad } from "../useLoad";
import { C, ink } from "../theme";

const GROUPS: { key: string; label: string }[] = [
  { key: "applications", label: "Applications" },
  { key: "consistency", label: "Consistency" },
  { key: "responses", label: "Responses" },
  { key: "interviews", label: "Interviews" },
  { key: "offers", label: "Offers" },
  { key: "networking", label: "Networking" },
];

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
    <FlatList
      data={rows}
      keyExtractor={(r) => r.key}
      initialNumToRender={8}
      contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 32 }}
      ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
      refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.primary} colors={[C.primaryText]} progressBackgroundColor={C.primary} onRefresh={onRefresh} />}
      ListHeaderComponent={<View style={{ gap: 16, marginBottom: 16 }}>
      {locked ? (
        <Card style={{ gap: 12, alignItems: "center" }}>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Badge3D badge="applications" tier="gold" />
            <Badge3D badge="interviews" tier="platinum" />
            <Badge3D badge="apply_streak" tier="diamond" />
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <BrandIcon name="key" size={16} color={C.text} dot="transparent" />
            <Text style={{ color: C.text, fontSize: 17, fontWeight: "700" }}>Achievements is a Premium feature</Text>
          </View>
          <Muted style={{ textAlign: "center" }}>
            Unlock {data.summary.total} badges for applications, streaks, interviews, offers and more. They level up from Bronze to Diamond on their own, from what you already track.
          </Muted>
          {data.access.requested || requested ? (
            <Muted style={{ color: C.primary }}>Premium requested. You'll get it as soon as it's approved.</Muted>
          ) : (
            <Button title="Request Premium" icon="star" loading={requesting} onPress={requestPremium} style={{ alignSelf: "stretch" }} />
          )}
        </Card>
      ) : (
        <View style={{ gap: 8 }}>
          <Muted>One badge for each part of your search. Every badge levels up as your numbers grow.</Muted>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 14, rowGap: 4 }}>
            <Text style={{ color: C.text, fontSize: 14, fontWeight: "700" }}>{data.summary.earned} of {data.summary.total} badges</Text>
            {TIERS.filter((t) => data.summary.byTier[t]).map((t) => (
              <View key={t} style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: ink(TIER_COLOR[t]) }} />
                <Muted style={{ fontSize: 13 }}>{data.summary.byTier[t]} {TIER_LABEL[t]}</Muted>
              </View>
            ))}
          </View>
        </View>
      )}
      </View>}
      renderItem={({ item: r }) =>
        r.kind === "group" ? (
          <Text style={{ color: C.text, fontSize: 18, fontWeight: "700", marginTop: 8 }} accessibilityRole="header">{r.label}</Text>
        ) : (
          <BadgeTile s={r.s} locked={locked} />
        )
      }
    />
  );
}
