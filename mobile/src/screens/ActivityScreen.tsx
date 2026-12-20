import * as Haptics from "expo-haptics";
import { useMemo, useState } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, SectionList, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api, errorMessage, type Activity } from "../api";
import { useTabBarSpace } from "../components/TabBar";
import { Text } from "../components/Typography";
import { Button, Chip, EmptyState, ErrorState, Loading, Muted, ScreenHeader, useToast } from "../components/ui";
import { useNav } from "../nav";
import { ACTIVITY_TYPES, activityMeta, C, fmtTime, relDay, themed } from "../theme";
import { useLoad } from "../useLoad";
import { LIST_PERF } from "../usePaged";

type ActivityList = { items: Activity[]; today: string };

export function ActivityScreen() {
  const nav = useNav();
  const toast = useToast();
  const bottom = useTabBarSpace();
  const [type, setType] = useState("");
  const { data, setData, error, reload, refreshing, onRefresh } = useLoad(
    () => api<ActivityList>("/activities"),
    "Couldn't load your activity.",
  );

  // Which activity types count toward goals and the heatmap (Settings). Unknown → count everything.
  const { data: prefs } = useLoad(
    async () => (await api<{ preferences: { counted: string[] } }>("/preferences").catch(() => null))?.preferences.counted ?? null,
    "",
  );
  const counts = (t: string) => !prefs || prefs.includes(t);

  const sections = useMemo(() => {
    const m = new Map<string, Activity[]>();
    for (const a of data?.items ?? []) if (!type || a.type === type) m.set(a.day ?? "", [...(m.get(a.day ?? "") ?? []), a]);
    return [...m.entries()].map(([day, items]) => ({
      // Same as the web: only counted types add up; applied and saved jobs add their quantity, the rest 1 each.
      day, data: items, total: items.filter((x) => !prefs || prefs.includes(x.type)).reduce((s, x) => s + (x.type === "applied" || x.type === "saved_job" ? x.quantity || 1 : 1), 0),
    }));
  }, [data, type, prefs]);

  if (!data && error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading />;

  // Same rule as the web Activity log: only entries you logged yourself can be deleted;
  // auto-logged ones come from applications and rounds and go away with them.
  const remove = (a: Activity) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    if (a.is_auto) {
      toast("Logged automatically from an application, so it can't be deleted here.", "info");
      return;
    }
    Alert.alert("Delete this activity?", `"${a.title}" will be removed from your log and heatmap.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete", style: "destructive",
        onPress: async () => {
          const prev = data;
          setData({ ...prev, items: prev.items.filter((x) => x.id !== a.id) });
          try {
            await api(`/activities/${a.id}`, { method: "DELETE" });
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            toast("Activity removed");
            reload();
          } catch (e) {
            setData(prev);
            toast(errorMessage(e, "Couldn't delete the activity."), "error");
          }
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={["top"]}>
      <ScreenHeader
        title="Activity"
        subtitle="Every step here fills your heatmap. Long-press an entry to delete it."
        right={<Button title="Log" icon="plus" small onPress={() => nav.navigate("LogActivity")} />}
      />
      <View style={{ backgroundColor: C.bg, zIndex: 1 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingBottom: 6 }}>
          {[{ key: "", short: "All", color: "" }, ...ACTIVITY_TYPES].map((t) => (
            <Chip key={t.key || "all"} label={t.short} color={t.color || undefined} active={type === t.key} onPress={() => setType(t.key)} />
          ))}
        </ScrollView>
      </View>
      <SectionList
        {...LIST_PERF}
        sections={sections}
        keyExtractor={(a) => a.id}
        stickySectionHeadersEnabled
        // Clipping rows off-screen misdraws sticky headers on Android (rows peek above them).
        removeClippedSubviews={false}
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
            <Pressable
              onLongPress={() => remove(a)}
              delayLongPress={350}
              accessibilityHint={a.is_auto ? undefined : "Long-press to delete"}
              accessibilityActions={a.is_auto ? undefined : [{ name: "delete", label: "Delete activity" }]}
              onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === "delete") remove(a); }}
              style={({ pressed }) => [st.item, pressed && { backgroundColor: C.surface }]}
            >
              <View style={[st.dot, { backgroundColor: meta.color }]} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: C.text }}>{a.title}</Text>
                <Muted style={{ fontSize: 12 }}>
                  {fmtTime(a.occurred_at)} · {meta.short}
                  {a.quantity > 1 ? ` · ×${a.quantity}` : ""}
                  {a.duration_minutes ? ` · ${a.duration_minutes} min` : ""}
                  {a.portal_name && !a.title.includes(a.portal_name) ? ` · ${a.portal_name}` : ""}
                  {a.is_auto ? " · auto" : ""}
                  {counts(a.type) ? "" : " · not counted"}
                </Muted>
              </View>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          type ? (
            <EmptyState icon="activity" title={`No ${activityMeta(type).short.toLowerCase()} entries`} text="Try another filter, or log a new step." action={{ label: "Show all", onPress: () => setType("") }} />
          ) : (
            <EmptyState icon="activity" title="No activity yet" text="Log what you do each day (exploring portals, applying, prepping) to build your streak." action={{ label: "Log your first step", onPress: () => nav.navigate("LogActivity") }} />
          )
        }
      />
    </SafeAreaView>
  );
}

const st = themed(() => ({
  // Solid all the way up (padding, not margin), so rows never show above a sticky day header.
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: C.bg, paddingTop: 14, paddingBottom: 10 },
  item: {
    flexDirection: "row", gap: 12, paddingVertical: 9, borderLeftWidth: 1, borderLeftColor: C.border, paddingLeft: 16, marginLeft: 5,
    borderTopRightRadius: 10, borderBottomRightRadius: 10,
  },
  dot: { width: 11, height: 11, borderRadius: 6, position: "absolute", left: -6, top: 14, borderWidth: 2, borderColor: C.bg },
}));
