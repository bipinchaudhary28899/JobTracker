import * as Haptics from "expo-haptics";
import { useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api, errorMessage, type Application } from "../api";
import { BrandIcon } from "../components/BrandIcon";
import { useTabBarSpace } from "../components/TabBar";
import { Text, TextInput } from "../components/Typography";
import { Chip, EmptyState, ErrorState, Loading, Muted, ScreenHeader, Sheet, StatusBadge, useToast } from "../components/ui";
import { useNav } from "../nav";
import { C, fmtDate, STATUSES } from "../theme";
import { useLoad } from "../useLoad";

type Sort = "recent" | "company" | "followup";
const SORTS: { key: Sort; label: string }[] = [
  { key: "recent", label: "Recent" },
  { key: "company", label: "Company A–Z" },
  { key: "followup", label: "Follow-up" },
];

export function ApplicationsScreen() {
  const nav = useNav();
  const toast = useToast();
  const bottom = useTabBarSpace();
  const { data, setData, error, reload, refreshing, onRefresh } = useLoad(
    async () => (await api<{ applications: Application[] }>("/applications")).applications,
    "Couldn't load your applications.",
  );
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState<Sort>("recent");
  const [quick, setQuick] = useState<Application | null>(null);

  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    const rows = (data ?? []).filter(
      (a) => (!status || a.status === status) &&
        (!n || a.company.toLowerCase().includes(n) || a.title.toLowerCase().includes(n) || (a.location ?? "").toLowerCase().includes(n)),
    );
    const key = (a: Application) => a.dateApplied ?? "";
    return [...rows].sort((x, y) =>
      sort === "company" ? x.company.localeCompare(y.company)
        : sort === "followup" ? (x.nextFollowUp ?? "9999").localeCompare(y.nextFollowUp ?? "9999")
          : key(y).localeCompare(key(x)),
    );
  }, [data, q, status, sort]);

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of data ?? []) m.set(a.status, (m.get(a.status) ?? 0) + 1);
    return m;
  }, [data]);

  const changeStatus = async (a: Application, next: string) => {
    setQuick(null);
    if (next === a.status) return;
    const prev = data;
    setData((rows) => rows?.map((r) => (r.id === a.id ? { ...r, status: next } : r)) ?? null);
    try {
      await api(`/applications/${a.id}`, { method: "PATCH", body: { status: next } });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      toast(`${a.company} moved to ${STATUSES.find((s) => s.key === next)?.label}`);
    } catch (e) {
      setData(prev);
      toast(errorMessage(e, "Couldn't update the status."), "error");
    }
  };

  if (!data && error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading />;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={["top"]}>
      <ScreenHeader title="Applications" subtitle={`${list.length} of ${data.length}${status ? ` · ${STATUSES.find((s) => s.key === status)?.label}` : ""}`} />
      <View style={{ paddingHorizontal: 16, gap: 10, paddingBottom: 8 }}>
        <View style={st.search}>
          <BrandIcon name="search" size={18} color={C.muted} dot="transparent" />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Search company, title or city"
            placeholderTextColor={C.faint}
            style={st.searchInput}
            returnKeyType="search"
            accessibilityLabel="Search applications"
          />
          {q ? (
            <Pressable onPress={() => setQ("")} hitSlop={10} accessibilityLabel="Clear search">
              <BrandIcon name="close" size={16} color={C.muted} dot="transparent" />
            </Pressable>
          ) : null}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          <Chip label={`All ${data.length}`} active={!status} onPress={() => setStatus("")} />
          {STATUSES.filter((s) => counts.get(s.key)).map((s) => (
            <Chip key={s.key} label={`${s.label} ${counts.get(s.key)}`} color={s.color} active={status === s.key} onPress={() => setStatus(status === s.key ? "" : s.key)} />
          ))}
        </ScrollView>
        <View style={{ flexDirection: "row", gap: 14, alignItems: "center" }}>
          <Muted style={{ fontSize: 12 }}>Sort</Muted>
          {SORTS.map((o) => (
            <Pressable key={o.key} onPress={() => setSort(o.key)} hitSlop={6} accessibilityRole="button" accessibilityState={{ selected: sort === o.key }}>
              <Text style={{ fontSize: 12, color: sort === o.key ? C.primary : C.muted, fontWeight: sort === o.key ? "600" : "400" }}>{o.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <FlatList
        data={list}
        keyExtractor={(a) => a.id}
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, gap: 10, paddingBottom: bottom + 64 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.primary} colors={[C.primaryText]} progressBackgroundColor={C.primary} onRefresh={onRefresh} />}
        ListEmptyComponent={
          data.length === 0 ? (
            <EmptyState icon="applied" title="No applications yet" text="Add the jobs you apply to and watch your heatmap fill up." action={{ label: "Add application", onPress: () => nav.navigate("AddApplication") }} />
          ) : (
            <EmptyState icon="search" title="Nothing matches" text="Try a different search or status." />
          )
        }
        renderItem={({ item: a }) => (
          <Pressable
            onPress={() => nav.navigate("ApplicationDetail", { id: a.id })}
            onLongPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); setQuick(a); }}
            accessibilityHint="Long press to change status"
            style={({ pressed }) => [st.row, pressed && { backgroundColor: C.surface2 }]}
          >
            <View style={st.logo}><Text style={{ color: C.text, fontWeight: "700" }}>{a.company[0]?.toUpperCase()}</Text></View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={st.company} numberOfLines={1}>{a.company}</Text>
              <Muted style={{ fontSize: 13 }} numberOfLines={1}>{a.title}</Muted>
              <Muted style={{ fontSize: 11, color: C.faint }} numberOfLines={1}>
                {[a.portalName, a.location, a.dateApplied ? `Applied ${fmtDate(a.dateApplied)}` : null].filter(Boolean).join(" · ")}
              </Muted>
            </View>
            <StatusBadge status={a.status} />
          </Pressable>
        )}
      />

      <Pressable style={[st.fab, { bottom: bottom - 4 }]} onPress={() => nav.navigate("AddApplication")} accessibilityRole="button" accessibilityLabel="Add application">
        <BrandIcon name="plus" size={26} color={C.primaryText} dot="transparent" strokeWidth={2.4} />
      </Pressable>

      <Sheet visible={quick !== null} onClose={() => setQuick(null)} title={quick ? `Move ${quick.company} to` : ""}>
        <ScrollView style={{ maxHeight: 440 }}>
          {STATUSES.map((s) => (
            <Pressable key={s.key} onPress={() => quick && changeStatus(quick, s.key)} style={({ pressed }) => [st.option, pressed && { backgroundColor: C.surface }]}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: s.color }} />
              <Text style={{ color: C.text, flex: 1, fontSize: 15 }}>{s.label}</Text>
              {quick?.status === s.key ? <Text style={{ color: C.primary, fontWeight: "700" }}>✓</Text> : null}
            </Pressable>
          ))}
        </ScrollView>
      </Sheet>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  search: {
    flexDirection: "row", alignItems: "center", gap: 10, height: 46, borderRadius: 12, borderWidth: 1,
    borderColor: C.inputBorder, paddingHorizontal: 12, backgroundColor: C.surface,
  },
  searchInput: { flex: 1, color: C.text, fontSize: 15, paddingVertical: 0 },
  row: {
    flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.surface, borderColor: C.border,
    borderWidth: 1, borderRadius: 14, padding: 12,
  },
  logo: { width: 40, height: 40, borderRadius: 12, backgroundColor: C.surface2, alignItems: "center", justifyContent: "center" },
  company: { color: C.text, fontSize: 15, fontWeight: "600" },
  fab: {
    position: "absolute", right: 20, width: 58, height: 58, borderRadius: 20, backgroundColor: C.primary,
    alignItems: "center", justifyContent: "center", elevation: 8, shadowColor: C.primary, shadowOpacity: 0.35, shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  option: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14, paddingHorizontal: 8, borderRadius: 10 },
});
