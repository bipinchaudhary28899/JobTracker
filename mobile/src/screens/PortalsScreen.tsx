import { useMemo, useState } from "react";
import { FlatList, Linking, RefreshControl, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api, errorMessage, type Portal } from "../api";
import { BrandIcon } from "../components/BrandIcon";
import { useTabBarSpace } from "../components/TabBar";
import { Text, TextInput } from "../components/Typography";
import { Button, Chip, EmptyState, ErrorState, Loading, Muted, ScreenHeader, useToast } from "../components/ui";
import { C, fmtDate } from "../theme";
import { useLoad } from "../useLoad";

type Filter = "all" | "favorites" | "used";

export function PortalsScreen() {
  const toast = useToast();
  const bottom = useTabBarSpace();
  const { data, error, reload, refreshing, onRefresh } = useLoad(
    async () => (await api<{ portals: Portal[] }>("/portals")).portals,
    "Couldn't load your portals.",
  );
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    return (data ?? [])
      .filter((p) => (!n || p.name.toLowerCase().includes(n) || p.category.toLowerCase().includes(n)))
      .filter((p) => (filter === "favorites" ? p.is_favorite : filter === "used" ? p.applications > 0 || p.visits > 0 : true))
      .sort((a, b) => Number(b.is_favorite) - Number(a.is_favorite) || b.applications - a.applications || a.name.localeCompare(b.name));
  }, [data, q, filter]);

  const open = async (p: Portal) => {
    if (p.url) Linking.openURL(p.url).catch(() => toast("Couldn't open the link.", "error"));
    try {
      await api(`/portals/${p.id}/visit`, { method: "POST" });
      toast(`Logged a visit to ${p.name}`);
      reload();
    } catch (e) {
      toast(errorMessage(e, "Couldn't log the visit."), "error");
    }
  };

  if (!data && error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading />;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={["top"]}>
      <ScreenHeader title="Career portals" subtitle="Visits are logged only when you tap Open." />
      <View style={{ paddingHorizontal: 16, gap: 10, paddingBottom: 8 }}>
        <View style={st.search}>
          <BrandIcon name="search" size={18} color={C.muted} dot="transparent" />
          <TextInput value={q} onChangeText={setQ} placeholder="Search portals" placeholderTextColor={C.faint} style={st.searchInput} accessibilityLabel="Search portals" />
        </View>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Chip label={`All ${data.length}`} active={filter === "all"} onPress={() => setFilter("all")} />
          <Chip label="Favourites" active={filter === "favorites"} onPress={() => setFilter("favorites")} />
          <Chip label="In use" active={filter === "used"} onPress={() => setFilter("used")} />
        </View>
      </View>
      <FlatList
        data={list}
        keyExtractor={(p) => p.id}
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, gap: 10, paddingBottom: bottom }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.primary} colors={[C.primaryText]} progressBackgroundColor={C.primary} onRefresh={onRefresh} />}
        ListEmptyComponent={<EmptyState icon="company" title="No portals here" text="Add portals on the web app, or clear the filter." />}
        renderItem={({ item: p }) => {
          const rate = p.applications ? Math.round((p.callbacks / p.applications) * 100) : null;
          return (
            <View style={st.card}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <View style={st.avatar}><Text style={{ color: C.text, fontWeight: "700" }}>{p.name[0]?.toUpperCase()}</Text></View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: C.text, fontWeight: "600", fontSize: 15 }} numberOfLines={1}>
                    {p.name}{p.is_favorite ? <Text style={{ color: C.warn }}>  ★</Text> : null}
                  </Text>
                  <Muted style={{ fontSize: 12 }} numberOfLines={1}>{p.category} · {p.last_visited ? `visited ${fmtDate(p.last_visited)}` : "not visited yet"}</Muted>
                </View>
                {p.url ? <Button title="Open" icon="job-link" variant="outline" small onPress={() => open(p)} /> : null}
              </View>
              <View style={st.stats}>
                {([["Visits", p.visits], ["Found", p.jobs_discovered], ["Applied", p.applications], ["Callbacks", p.callbacks], ["Interviews", p.interviews]] as const).map(([l, v]) => (
                  <View key={l} style={st.stat}>
                    <Text style={{ color: v ? C.text : C.faint, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{v}</Text>
                    <Text style={{ color: C.muted, fontSize: 10 }} maxFontSizeMultiplier={1.1}>{l}</Text>
                  </View>
                ))}
              </View>
              {rate !== null || p.login_email || p.login_username || p.sign_in_method ? (
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  {p.login_email || p.login_username || p.sign_in_method ? (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
                      <BrandIcon name="key" size={14} color={C.muted} dot="transparent" />
                      <Muted style={{ fontSize: 12, flex: 1 }} numberOfLines={1}>{[p.login_email || p.login_username, p.sign_in_method].filter(Boolean).join(" · ")}</Muted>
                    </View>
                  ) : <View style={{ flex: 1 }} />}
                  {rate !== null ? <Muted style={{ fontSize: 12 }}><Text style={{ color: C.primary }}>{rate}%</Text> callback rate</Muted> : null}
                </View>
              ) : null}
            </View>
          );
        }}
      />
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  search: {
    flexDirection: "row", alignItems: "center", gap: 10, height: 46, borderRadius: 12, borderWidth: 1,
    borderColor: C.inputBorder, paddingHorizontal: 12, backgroundColor: C.surface,
  },
  searchInput: { flex: 1, color: C.text, fontSize: 15, paddingVertical: 0 },
  card: { backgroundColor: C.surface, borderColor: C.border, borderWidth: 1, borderRadius: 16, padding: 14, gap: 12 },
  avatar: { width: 40, height: 40, borderRadius: 12, backgroundColor: C.surface2, alignItems: "center", justifyContent: "center" },
  stats: { flexDirection: "row", gap: 6 },
  stat: { flex: 1, backgroundColor: C.surface2, borderRadius: 10, paddingVertical: 8, alignItems: "center", gap: 1 },
});
