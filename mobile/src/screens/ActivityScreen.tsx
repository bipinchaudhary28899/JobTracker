import { useMemo } from "react";
import { RefreshControl, SectionList, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api, type Activity } from "../api";
import { useTabBarSpace } from "../components/TabBar";
import { Text } from "../components/Typography";
import { Button, EmptyState, ErrorState, Loading, Muted, ScreenHeader } from "../components/ui";
import { useNav } from "../nav";
import { activityMeta, C, fmtTime, relDay } from "../theme";
import { useLoad } from "../useLoad";

export function ActivityScreen() {
  const nav = useNav();
  const bottom = useTabBarSpace();
  const { data, error, reload, refreshing, onRefresh } = useLoad(
    () => api<{ items: Activity[]; today: string }>("/activities"),
    "Couldn't load your activity.",
  );

  const sections = useMemo(() => {
    const m = new Map<string, Activity[]>();
    for (const a of data?.items ?? []) m.set(a.day ?? "", [...(m.get(a.day ?? "") ?? []), a]);
    return [...m.entries()].map(([day, items]) => ({ day, data: items, total: items.reduce((s, x) => s + (x.quantity || 1), 0) }));
  }, [data]);

  if (!data && error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading />;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={["top"]}>
      <ScreenHeader
        title="Activity"
        subtitle="Every step here fills your heatmap."
        right={<Button title="Log" icon="plus" small onPress={() => nav.navigate("LogActivity")} />}
      />
      <SectionList
        sections={sections}
        keyExtractor={(a) => a.id}
        stickySectionHeadersEnabled
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: bottom }}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.primary} colors={[C.primaryText]} progressBackgroundColor={C.primary} onRefresh={onRefresh} />}
        renderSectionHeader={({ section }) => (
          <View style={st.header}>
            <Text style={{ color: C.text, fontWeight: "600" }}>{relDay(section.day, data.today)}</Text>
            <Muted style={{ fontSize: 12 }}>{section.total} contribution{section.total === 1 ? "" : "s"}</Muted>
          </View>
        )}
        renderItem={({ item: a }) => {
          const meta = activityMeta(a.type);
          return (
            <View style={st.item}>
              <View style={[st.dot, { backgroundColor: meta.color }]} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: C.text }}>{a.title}</Text>
                <Muted style={{ fontSize: 12 }}>
                  {fmtTime(a.occurred_at)} · {meta.short}
                  {a.quantity > 1 ? ` · ×${a.quantity}` : ""}
                  {a.duration_minutes ? ` · ${a.duration_minutes} min` : ""}
                  {a.portal_name ? ` · ${a.portal_name}` : ""}
                  {a.is_auto ? " · auto" : ""}
                </Muted>
              </View>
            </View>
          );
        }}
        ListEmptyComponent={
          <EmptyState icon="activity" title="No activity yet" text="Log what you do each day (exploring portals, applying, prepping) to build your streak." action={{ label: "Log your first step", onPress: () => nav.navigate("LogActivity") }} />
        }
      />
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: C.bg, paddingVertical: 10, marginTop: 4 },
  item: { flexDirection: "row", gap: 12, paddingVertical: 9, borderLeftWidth: 1, borderLeftColor: C.border, paddingLeft: 16, marginLeft: 5 },
  dot: { width: 11, height: 11, borderRadius: 6, position: "absolute", left: -6, top: 14, borderWidth: 2, borderColor: C.bg },
});
