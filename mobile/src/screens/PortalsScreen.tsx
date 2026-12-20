import * as Haptics from "expo-haptics";
import { useMemo, useState } from "react";
import { FlatList, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api, errorMessage, type Portal } from "../api";
import { useAuth } from "../auth";
import { BrandIcon } from "../components/BrandIcon";
import { useTabBarSpace } from "../components/TabBar";
import { Text, TextInput } from "../components/Typography";
import { Button, Chip, EmptyState, ErrorState, IconButton, Loading, Muted, ScreenHeader, useToast } from "../components/ui";
import { useNav } from "../nav";
import { C, fmtDate, themed } from "../theme";
import { useLoad } from "../useLoad";
import { JtLoader } from "../components/JtLoader";
import { LIST_PERF, usePaged } from "../usePaged";

type Filter = "all" | "favorites" | "used";
/** The list endpoint also returns these (passwords themselves are never sent). */
type PortalRow = Portal & { has_password?: boolean; notes?: string | null; is_preset?: boolean; first_explored?: string | null };

const CATEGORIES = ["Job Board", "Company Careers", "Startup", "Remote", "Community", "Other"];

export function PortalsScreen() {
  const nav = useNav();
  const toast = useToast();
  const bottom = useTabBarSpace();
  const { me } = useAuth();
  const { data, setData, error, reload, refreshing, onRefresh } = useLoad(
    async () => (await api<{ portals: PortalRow[] }>("/portals")).portals,
    "Couldn't load your portals.",
  );
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [cat, setCat] = useState("");
  const [adding, setAdding] = useState(false);

  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    return (data ?? [])
      .filter((p) => (!n || p.name.toLowerCase().includes(n) || p.category.toLowerCase().includes(n)))
      .filter((p) => !cat || p.category === cat)
      .filter((p) => (filter === "favorites" ? p.is_favorite : filter === "used" ? p.applications > 0 || p.visits > 0 : true))
      .sort((a, b) => Number(b.is_favorite) - Number(a.is_favorite) || b.applications - a.applications || a.name.localeCompare(b.name));
  }, [data, q, filter, cat]);
  const paged = usePaged(list);

  const open = async (p: PortalRow) => {
    if (p.url) Linking.openURL(p.url).catch(() => toast("Couldn't open the link.", "error"));
    try {
      await api(`/portals/${p.id}/visit`, { method: "POST" });
      toast(`Logged a visit to ${p.name}`);
      reload();
    } catch (e) {
      toast(errorMessage(e, "Couldn't log the visit."), "error");
    }
  };

  const setFavorite = (id: string, value: boolean) =>
    setData((prev) => prev?.map((x) => (x.id === id ? { ...x, is_favorite: value } : x)) ?? prev);

  const toggleFavorite = async (p: PortalRow) => {
    const next = !p.is_favorite;
    setFavorite(p.id, next);
    Haptics.selectionAsync().catch(() => {});
    try {
      await api(`/portals/${p.id}/favorite`, { method: "POST" });
    } catch (e) {
      setFavorite(p.id, !next);
      toast(errorMessage(e, "Couldn't update the favourite."), "error");
    }
  };

  const addSuggested = async () => {
    setAdding(true);
    const before = data?.length ?? 0;
    try {
      await api("/portals/suggested", { method: "POST" });
      const fresh = (await api<{ portals: PortalRow[] }>("/portals")).portals;
      setData(fresh);
      const added = fresh.length - before;
      toast(added > 0 ? `Added ${added} suggested ${added === 1 ? "portal" : "portals"}` : "You already have every suggested portal", added > 0 ? "success" : "info");
    } catch (e) {
      toast(errorMessage(e, "Couldn't add the suggested portals."), "error");
    } finally {
      setAdding(false);
    }
  };

  if (!data && error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading />;

  const used = data.filter((p) => p.visits || p.applications).length;
  const suggestLabel = `Add suggested portals for ${me?.track.label ? me.track.label : "my track"}`;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={["top"]}>
      <ScreenHeader
        title="Career portals"
        subtitle={`${used} of ${data.length} explored · visits log when you tap Open`}
        right={<IconButton icon="plus" label="Add portal" tone="primary" onPress={() => nav.navigate("PortalEdit")} />}
      />
      <View style={{ gap: 10, paddingBottom: 8 }}>
        <View style={[st.search, { marginHorizontal: 16 }]}>
          <BrandIcon name="search" size={18} color={C.muted} dot="transparent" />
          <TextInput value={q} onChangeText={setQ} placeholder="Search portals" placeholderTextColor={C.faint} style={st.searchInput} accessibilityLabel="Search portals" />
        </View>
        <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 16 }}>
          <Chip label={`All ${data.length}`} active={filter === "all"} onPress={() => setFilter("all")} />
          <Chip label="Favourites" active={filter === "favorites"} onPress={() => setFilter("favorites")} />
          <Chip label="In use" active={filter === "used"} onPress={() => setFilter("used")} />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }} keyboardShouldPersistTaps="handled">
          <Chip label="Any category" active={!cat} onPress={() => setCat("")} />
          {CATEGORIES.map((c) => <Chip key={c} label={c} active={cat === c} onPress={() => setCat(cat === c ? "" : c)} />)}
        </ScrollView>
      </View>
      <FlatList
        data={paged.items}
        keyExtractor={(p) => p.id}
        {...LIST_PERF}
        onEndReached={paged.more}
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, gap: 10, paddingBottom: bottom }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.primary} colors={[C.primaryText]} progressBackgroundColor={C.primary} onRefresh={onRefresh} />}
        ListEmptyComponent={
          <EmptyState
            icon="company"
            title="No portals here"
            text={data.length ? "Clear the search or filters to see more." : "Add a job board or career page, or start with the suggested ones for your track."}
            action={data.length ? undefined : { label: "Add a portal", onPress: () => nav.navigate("PortalEdit") }}
          />
        }
        ListFooterComponent={paged.hasMore ? <JtLoader size={30} style={{ paddingVertical: 16 }} /> : 
          <Button title={suggestLabel} icon="plus" variant="outline" small loading={adding} onPress={addSuggested} style={{ marginTop: 4 }} />
        }
        renderItem={({ item: p }) => {
          const rate = p.applications ? Math.round((p.callbacks / p.applications) * 100) : null;
          const hasLogin = !!(p.login_email || p.login_username || p.sign_in_method || p.has_password);
          const loginText = [p.login_email || p.login_username, p.sign_in_method].filter(Boolean).join(" · ") || "Saved login";
          return (
            <Pressable
              onPress={() => nav.navigate("PortalEdit", { id: p.id })}
              onLongPress={() => nav.navigate("PortalEdit", { id: p.id })}
              accessibilityRole="button"
              accessibilityLabel={`${p.name}, edit portal`}
              style={({ pressed }) => [st.card, pressed && { borderColor: C.inputBorder }]}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <View style={st.avatar}><Text style={{ color: C.text, fontWeight: "700" }}>{p.name[0]?.toUpperCase()}</Text></View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Text style={{ color: C.text, fontWeight: "600", fontSize: 15, flexShrink: 1 }} numberOfLines={1}>{p.name}</Text>
                    <Pressable
                      onPress={() => toggleFavorite(p)}
                      hitSlop={10}
                      accessibilityRole="button"
                      accessibilityLabel={p.is_favorite ? `Unfavourite ${p.name}` : `Favourite ${p.name}`}
                      accessibilityState={{ selected: p.is_favorite }}
                    >
                      <BrandIcon name="star" size={16} color={p.is_favorite ? C.warn : C.faint} dot="transparent" />
                    </Pressable>
                  </View>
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
              {hasLogin ? (
                <View style={st.login}>
                  <BrandIcon name="key" size={14} color={C.muted} dot="transparent" />
                  <Text style={{ color: C.text, fontSize: 12, flex: 1 }} numberOfLines={1}>{loginText}</Text>
                  {p.has_password ? <Muted style={{ fontSize: 12 }}>password saved</Muted> : null}
                </View>
              ) : null}
              {p.notes ? <Muted style={{ fontSize: 12 }} numberOfLines={2}>{p.notes}</Muted> : null}
              {rate !== null || p.offers ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  {rate !== null ? <Muted style={{ fontSize: 12 }}><Text style={{ color: C.primary }}>{rate}%</Text> callback rate</Muted> : null}
                  {p.offers ? <Text style={{ color: C.primary, fontSize: 12 }}>{p.offers} offer{p.offers > 1 ? "s" : ""}</Text> : null}
                </View>
              ) : null}
            </Pressable>
          );
        }}
      />
    </SafeAreaView>
  );
}

const st = themed(() => ({
  search: {
    flexDirection: "row", alignItems: "center", gap: 10, height: 46, borderRadius: 12, borderWidth: 1,
    borderColor: C.inputBorder, paddingHorizontal: 12, backgroundColor: C.surface,
  },
  searchInput: { flex: 1, color: C.text, fontSize: 15, paddingVertical: 0 },
  card: { backgroundColor: C.surface, borderColor: C.border, borderWidth: 1, borderRadius: 16, padding: 14, gap: 12 },
  avatar: { width: 40, height: 40, borderRadius: 12, backgroundColor: C.surface2, alignItems: "center", justifyContent: "center" },
  stats: { flexDirection: "row", gap: 6 },
  stat: { flex: 1, backgroundColor: C.surface2, borderRadius: 10, paddingVertical: 8, alignItems: "center", gap: 1 },
  login: {
    flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 10, borderWidth: 1, borderColor: C.border,
    backgroundColor: C.surface2, paddingHorizontal: 10, paddingVertical: 7,
  },
}));
