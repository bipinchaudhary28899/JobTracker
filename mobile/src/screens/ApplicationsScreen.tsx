import * as Haptics from "expo-haptics";
import { useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api, errorMessage, type Application } from "../api";
import { BrandIcon } from "../components/BrandIcon";
import { useTabBarSpace } from "../components/TabBar";
import { Text, TextInput } from "../components/Typography";
import { Button, Chip, EmptyState, ErrorState, Field, Loading, Muted, ScreenHeader, Sheet, StatusBadge, useToast } from "../components/ui";
import { useNav } from "../nav";
import { C, fmtDate, STATUSES, themed } from "../theme";
import { useLoad } from "../useLoad";
import { JtLoader } from "../components/JtLoader";
import { LIST_PERF, usePaged } from "../usePaged";

// Same sorts and filters as the web Applications page (src/lib/app-filters.ts on the web side).
type Sort = "applied_desc" | "applied_asc" | "company" | "followup" | "updated";
const SORTS: { key: Sort; label: string }[] = [
  { key: "applied_desc", label: "Newest applied" },
  { key: "applied_asc", label: "Oldest applied" },
  { key: "company", label: "Company A–Z" },
  { key: "followup", label: "Next follow-up" },
  { key: "updated", label: "Recently updated" },
];
const WORK_MODES = ["Remote", "Hybrid", "On-site"];
const JOB_LEVELS = ["Intern", "Junior", "Mid-level", "Senior", "Lead"];
type Filters = { portal: string; mode: string; level: string; from: string; to: string };
const NO_FILTERS: Filters = { portal: "", mode: "", level: "", from: "", to: "" };
const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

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
  const [sort, setSort] = useState<Sort>("applied_desc");
  const [quick, setQuick] = useState<Application | null>(null);
  const [view, setView] = useState<"list" | "board">("list");
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [draft, setDraft] = useState<Filters>(NO_FILTERS);
  const [filtering, setFiltering] = useState(false);
  const activeFilters = Object.values(filters).filter(Boolean).length;

  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    const f = filters;
    const rows = (data ?? []).filter(
      (a) => (!status || a.status === status) &&
        (!n || a.company.toLowerCase().includes(n) || a.title.toLowerCase().includes(n) || (a.location ?? "").toLowerCase().includes(n) ||
          (a.techStack ?? []).some((t) => t.toLowerCase().includes(n))) &&
        (!f.portal || a.portalId === f.portal) &&
        (!f.mode || a.workMode === f.mode) &&
        (!f.level || a.jobLevel === f.level) &&
        (!f.from || (a.dateApplied ?? "") >= f.from) &&
        (!f.to || (a.dateApplied ?? "9999") <= f.to),
    );
    const cmp: Record<Sort, (x: Application, y: Application) => number> = {
      applied_desc: (x, y) => (y.dateApplied ?? "").localeCompare(x.dateApplied ?? ""),
      applied_asc: (x, y) => (x.dateApplied ?? "9999").localeCompare(y.dateApplied ?? "9999"),
      company: (x, y) => x.company.localeCompare(y.company),
      followup: (x, y) => (x.nextFollowUp ?? "9999").localeCompare(y.nextFollowUp ?? "9999"),
      updated: (x, y) => (y.updatedAt ?? "").localeCompare(x.updatedAt ?? ""),
    };
    return [...rows].sort(cmp[sort]);
  }, [data, q, status, sort, filters]);
  const paged = usePaged(list);

  // Portals that actually appear on an application, for the filter.
  const portalOptions = useMemo(() => {
    const m = new Map<string, string>();
    for (const a of data ?? []) if (a.portalId && a.portalName) m.set(a.portalId, a.portalName);
    return [...m.entries()].sort((x, y) => x[1].localeCompare(y[1]));
  }, [data]);

  // Board: one column per status that has applications in the current view.
  const columns = useMemo(
    () => STATUSES.map((s) => ({ ...s, items: list.filter((a) => a.status === s.key) })).filter((c) => c.items.length),
    [list],
  );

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
            placeholder="Search company, title, city or stack"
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
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          <View style={st.segment}>
            {(["list", "board"] as const).map((v) => (
              <Pressable key={v} onPress={() => setView(v)} style={[st.segBtn, view === v && st.segOn]} accessibilityRole="button" accessibilityState={{ selected: view === v }}>
                <Text style={{ fontSize: 12, color: view === v ? C.primaryText : C.muted, fontWeight: "600" }}>{v === "list" ? "List" : "Board"}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable onPress={() => { setDraft(filters); setFiltering(true); }} style={[st.filterBtn, activeFilters > 0 && { borderColor: C.primary }]} accessibilityRole="button" accessibilityLabel="Filters">
            <BrandIcon name="settings" size={14} color={activeFilters ? C.primary : C.muted} dot="transparent" />
            <Text style={{ fontSize: 12, color: activeFilters ? C.primary : C.muted, fontWeight: "600" }}>Filters{activeFilters ? ` · ${activeFilters}` : ""}</Text>
          </Pressable>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, alignItems: "center", paddingRight: 8 }}>
            {SORTS.map((o) => (
              <Pressable key={o.key} onPress={() => setSort(o.key)} hitSlop={6} accessibilityRole="button" accessibilityState={{ selected: sort === o.key }}>
                <Text style={{ fontSize: 12, color: sort === o.key ? C.primary : C.muted, fontWeight: sort === o.key ? "600" : "400" }}>{o.label}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </View>

      {view === "board" ? (
        <ScrollView
          horizontal
          contentContainerStyle={{ paddingHorizontal: 16, gap: 10, paddingBottom: bottom + 64 }}
          refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.primary} colors={[C.primaryText]} progressBackgroundColor={C.primary} onRefresh={onRefresh} />}
        >
          {columns.length === 0 ? <EmptyState icon="search" title="Nothing matches" text="Try a different search or filter." /> : null}
          {columns.map((col) => (
            <View key={col.key} style={st.column}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 4, paddingBottom: 8 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: col.color }} />
                <Text style={{ color: C.text, fontSize: 13, fontWeight: "600", flex: 1 }} numberOfLines={1}>{col.label}</Text>
                <Muted style={{ fontSize: 12 }}>{col.items.length}</Muted>
              </View>
              <ScrollView nestedScrollEnabled contentContainerStyle={{ gap: 8 }}>
                {col.items.map((a) => (
                  <Pressable
                    key={a.id}
                    onPress={() => nav.navigate("ApplicationDetail", { id: a.id })}
                    onLongPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); setQuick(a); }}
                    accessibilityHint="Long press to move it to another status"
                    style={({ pressed }) => [st.boardCard, pressed && { backgroundColor: C.surface2 }]}
                  >
                    <Text style={st.company} numberOfLines={1}>{a.company}</Text>
                    <Muted style={{ fontSize: 12 }} numberOfLines={2}>{a.title}</Muted>
                    <Muted style={{ fontSize: 11, color: C.faint }} numberOfLines={1}>
                      {[a.portalName, a.dateApplied ? fmtDate(a.dateApplied) : null].filter(Boolean).join(" · ")}
                    </Muted>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          ))}
        </ScrollView>
      ) : (

      <FlatList
        data={paged.items}
        keyExtractor={(a) => a.id}
        {...LIST_PERF}
        onEndReached={paged.more}
        ListFooterComponent={paged.hasMore ? <JtLoader size={30} style={{ paddingVertical: 16 }} /> : undefined}
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, gap: 10, paddingBottom: bottom + 80 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.primary} colors={[C.primaryText]} progressBackgroundColor={C.primary} onRefresh={onRefresh} />}
        ListEmptyComponent={
          data.length === 0 ? (
            <EmptyState icon="applied" title="No applications yet" text="Add the jobs you apply to and watch your heatmap fill up." action={{ label: "Add application", onPress: () => nav.navigate("AddApplication") }} />
          ) : (
            <EmptyState icon="search" title="Nothing matches" text="Try a different search, status or filter." />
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
      )}

      <Pressable style={[st.fab, { bottom }]} onPress={() => nav.navigate("AddApplication")} accessibilityRole="button" accessibilityLabel="Add application">
        <BrandIcon name="plus" size={26} color={C.primaryText} dot="transparent" strokeWidth={2.4} />
      </Pressable>

      <Sheet visible={filtering} onClose={() => setFiltering(false)} title="Filter applications">
        <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ gap: 14 }} keyboardShouldPersistTaps="handled">
          {portalOptions.length ? (
            <View style={{ gap: 8 }}>
              <Muted style={{ fontSize: 12 }}>Portal</Muted>
              <View style={st.chips}>
                <Chip label="Any" active={!draft.portal} onPress={() => setDraft({ ...draft, portal: "" })} />
                {portalOptions.map(([id, name]) => <Chip key={id} label={name} active={draft.portal === id} onPress={() => setDraft({ ...draft, portal: draft.portal === id ? "" : id })} />)}
              </View>
            </View>
          ) : null}
          <View style={{ gap: 8 }}>
            <Muted style={{ fontSize: 12 }}>Work mode</Muted>
            <View style={st.chips}>
              <Chip label="Any" active={!draft.mode} onPress={() => setDraft({ ...draft, mode: "" })} />
              {WORK_MODES.map((m) => <Chip key={m} label={m} active={draft.mode === m} onPress={() => setDraft({ ...draft, mode: draft.mode === m ? "" : m })} />)}
            </View>
          </View>
          <View style={{ gap: 8 }}>
            <Muted style={{ fontSize: 12 }}>Level</Muted>
            <View style={st.chips}>
              <Chip label="Any" active={!draft.level} onPress={() => setDraft({ ...draft, level: "" })} />
              {JOB_LEVELS.map((l) => <Chip key={l} label={l} active={draft.level === l} onPress={() => setDraft({ ...draft, level: draft.level === l ? "" : l })} />)}
            </View>
          </View>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Field label="Applied from" value={draft.from} onChangeText={(v) => setDraft({ ...draft, from: v.trim() })} placeholder="YYYY-MM-DD" autoCapitalize="none" keyboardType="numbers-and-punctuation"
                error={draft.from && !isDay(draft.from) ? "Use YYYY-MM-DD" : undefined} />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Applied to" value={draft.to} onChangeText={(v) => setDraft({ ...draft, to: v.trim() })} placeholder="YYYY-MM-DD" autoCapitalize="none" keyboardType="numbers-and-punctuation"
                error={draft.to && !isDay(draft.to) ? "Use YYYY-MM-DD" : undefined} />
            </View>
          </View>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Button title="Clear" variant="outline" style={{ flex: 1 }} onPress={() => { setFilters(NO_FILTERS); setDraft(NO_FILTERS); setFiltering(false); }} />
            <Button
              title="Apply" style={{ flex: 1 }}
              disabled={(!!draft.from && !isDay(draft.from)) || (!!draft.to && !isDay(draft.to))}
              onPress={() => { setFilters(draft); setFiltering(false); }}
            />
          </View>
        </ScrollView>
      </Sheet>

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

const st = themed(() => ({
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
  segment: { flexDirection: "row", borderRadius: 10, borderWidth: 1, borderColor: C.inputBorder, padding: 2 },
  segBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
  segOn: { backgroundColor: C.primary },
  filterBtn: { flexDirection: "row", alignItems: "center", gap: 5, borderRadius: 10, borderWidth: 1, borderColor: C.inputBorder, paddingHorizontal: 10, paddingVertical: 6 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  column: { width: 250, backgroundColor: C.surface, borderRadius: 14, borderWidth: 1, borderColor: C.border, padding: 8, maxHeight: 560 },
  boardCard: { backgroundColor: C.bg, borderRadius: 10, borderWidth: 1, borderColor: C.border, padding: 10, gap: 2 },
}));
