import * as Haptics from "expo-haptics";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, FlatList, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, errorMessage } from "../api";
import { AdviceLine, hasMatch, isRecent, isWorth, MAX_AGE_DAYS, Reasons, Score, type OpeningMatch } from "../components/OpeningMatch";
import { Text } from "../components/Typography";
import { Button, Card, Chip, EmptyState, ErrorState, Loading, Muted, useToast } from "../components/ui";
import { useNav } from "../nav";
import { C, fmtDate, themed } from "../theme";
import { useLoad } from "../useLoad";
import { JtLoader } from "../components/JtLoader";
import { LIST_PERF, usePaged } from "../usePaged";

type Status = "new" | "saved" | "applied" | "dismissed" | "all";
/** The server sends camelCase (Drizzle rows); snake_case kept as a fallback. */
type Opening = {
  id: string; company: string; title: string; location: string | null; url: string; status: string;
  postedAt?: string | null; firstSeenAt?: string | null; applicationId?: string | null;
  posted_at?: string | null; first_seen_at?: string | null; application_id?: string | null;
} & Partial<OpeningMatch>;
type Payload = { openings: Opening[]; counts: Record<string, number> };
type RefreshResult = { ok?: boolean; boards?: number; matching?: number; new?: number; errors?: string[] };

const TABS: [Status, string][] = [["new", "New"], ["saved", "Saved"], ["applied", "Applied"], ["dismissed", "Dismissed"], ["all", "All"]];
const STATUS_COLOR: Record<string, string> = { new: C.info, saved: C.warn, applied: C.primary, dismissed: C.faint };

const posted = (o: Opening) => o.postedAt ?? o.posted_at ?? null;
const seen = (o: Opening) => o.firstSeenAt ?? o.first_seen_at ?? null;
const appId = (o: Opening) => o.applicationId ?? o.application_id ?? null;

export function OpeningsScreen() {
  const nav = useNav();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const [status, setStatus] = useState<Status>("new");
  const [company, setCompany] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [worth, setWorth] = useState(false);
  const [recent, setRecent] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const statusRef = useRef(status);
  statusRef.current = status;
  const { data, setData, error, reload, refreshing, onRefresh } = useLoad(
    async () => {
      // If the tab changed while a request was in flight, fetch again for the tab now shown.
      for (;;) {
        const s = statusRef.current;
        const r = await api<Payload>(`/openings?status=${s}`);
        if (s === statusRef.current) return { status: s, ...r };
      }
    },
    "Couldn't load openings.",
  );

  // Switching tabs fetches that status (the hook itself only loads on focus).
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) { firstRun.current = false; return; }
    reload();
  }, [status, reload]);

  const inCompany = useMemo(() => {
    const list = data?.status === status ? data.openings : [];
    return company ? list.filter((o) => o.company === company) : list;
  }, [data, status, company]);
  const rows = useMemo(() => inCompany.filter((o) => (!worth || isWorth(o)) && (!recent || isRecent(o))), [inCompany, worth, recent]);
  const paged = usePaged(rows);
  const companies = useMemo(
    () => [...new Set((data?.status === status ? data.openings : []).map((o) => o.company))].sort((a, b) => a.localeCompare(b)),
    [data, status],
  );

  const open = (o: Opening) => WebBrowser.openBrowserAsync(o.url).catch(() => toast("Couldn't open the link.", "error"));

  const act = async (o: Opening, next: Exclude<Status, "all">, msg: string) => {
    setBusyId(o.id);
    try {
      const r = await api<{ ok: boolean; error?: string; applicationId?: string | null }>(`/openings/${o.id}`, { method: "PATCH", body: { status: next } });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      // Drop it from this tab right away (unless viewing All) and move the count.
      setData((prev) => {
        if (!prev) return prev;
        const counts = { ...prev.counts };
        counts[o.status] = Math.max(0, (counts[o.status] ?? 0) - 1);
        counts[next] = (counts[next] ?? 0) + 1;
        const openings = prev.status === "all"
          ? prev.openings.map((x) => (x.id === o.id ? { ...x, status: next, applicationId: r.applicationId ?? appId(x) } : x))
          : prev.openings.filter((x) => x.id !== o.id);
        return { ...prev, counts, openings };
      });
      const linked = r.applicationId ?? null;
      if (next === "applied" && linked) {
        Alert.alert("Marked applied", `${o.company} — ${o.title} is now in your applications.`, [
          { text: "Not now", style: "cancel" },
          { text: "Open application", onPress: () => nav.navigate("ApplicationDetail", { id: linked }) },
        ]);
      } else toast(msg);
      reload();
    } catch (e) {
      toast(errorMessage(e, "That didn't save."), "error");
    } finally {
      setBusyId(null);
    }
  };

  const check = async () => {
    setChecking(true);
    try {
      const r = await api<RefreshResult>("/openings/refresh", { method: "POST" });
      const n = r.new ?? 0;
      const failed = r.errors?.length ?? 0;
      toast(
        `${n} new ${n === 1 ? "opening" : "openings"} · checked ${r.boards ?? 0} boards${failed ? `; ${failed} didn't answer` : ""}`,
        n ? "success" : "info",
      );
      reload();
    } catch (e) {
      toast(errorMessage(e, "Couldn't check the boards."), "error");
    } finally {
      setChecking(false);
    }
  };

  if (!data && error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading />;

  const counts = data.counts ?? {};
  const switching = data.status !== status;

  const header = (
    <View style={{ gap: 12, paddingBottom: 4 }}>
      <Card style={{ gap: 12 }}>
        <Muted>New software roles on the career boards of the companies you watch. The best ones to apply to come first. Save or mark one applied and it's added to your applications.</Muted>
        <Button title={checking ? "Checking boards…" : "Check boards now"} icon="search" onPress={check} loading={checking} />
      </Card>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {TABS.map(([k, label]) => (
          <Chip
            key={k}
            label={k !== "all" && counts[k] ? `${label} ${counts[k]}` : label}
            color={k !== "all" ? STATUS_COLOR[k] : undefined}
            active={status === k}
            onPress={() => { setStatus(k); setCompany(""); }}
          />
        ))}
      </ScrollView>
      {companies.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          <Chip label="All companies" active={!company} onPress={() => setCompany("")} />
          {companies.map((c) => <Chip key={c} label={c} active={company === c} onPress={() => setCompany(company === c ? "" : c)} />)}
        </ScrollView>
      ) : null}
      {inCompany.some(hasMatch) ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Chip label={`Worth applying ${inCompany.filter((o) => isWorth(o) && (!recent || isRecent(o))).length}`} active={worth} onPress={() => setWorth(!worth)} />
          <Chip label={`Last ${MAX_AGE_DAYS} days ${inCompany.filter((o) => isRecent(o) && (!worth || isWorth(o))).length}`} active={recent} onPress={() => setRecent(!recent)} />
        </View>
      ) : null}
      {switching ? <JtLoader size={40} style={{ marginTop: 24 }} /> : null}
    </View>
  );

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: C.bg }}
      data={switching ? [] : paged.items}
      keyExtractor={(o) => o.id}
      {...LIST_PERF}
      onEndReached={paged.more}
      ListFooterComponent={paged.hasMore && !switching ? <JtLoader size={30} style={{ paddingVertical: 16 }} /> : undefined}
      contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: insets.bottom + 32 }}
      refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.primary} colors={[C.primaryText]} progressBackgroundColor={C.primary} onRefresh={onRefresh} />}
      ListHeaderComponent={header}
      ListEmptyComponent={
        switching ? undefined : (
          <EmptyState
            icon="search"
            title={inCompany.length ? "No openings match these filters" : status === "new" ? "No new openings" : "Nothing here"}
            text={!inCompany.length && status === "new" ? "Check the boards to look for fresh roles." : undefined}
          />
        )
      }
      renderItem={({ item: o }) => {
        const busy = busyId === o.id;
        const when = posted(o) ? `posted ${fmtDate(posted(o))}` : `found ${fmtDate(seen(o))}`;
        const linked = appId(o);
        return (
          <View style={st.card}>
            <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
              {hasMatch(o) ? <Score match={o} /> : null}
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={{ color: C.text, fontWeight: "600", fontSize: 15 }} numberOfLines={2}>{o.title.trim()}</Text>
                <Muted style={{ fontSize: 12 }} numberOfLines={2}>
                  <Text style={{ color: C.text, fontSize: 12 }}>{o.company}</Text> · {o.location || "India"} · {when}{o.copies?.length ? ` · listed ${o.copies.length + 1} times` : ""}
                </Muted>
              </View>
              {o.status !== "new" ? (
                <View style={[st.badge, { borderColor: (STATUS_COLOR[o.status] ?? C.faint) + "55", backgroundColor: (STATUS_COLOR[o.status] ?? C.faint) + "1f" }]}>
                  <Text style={{ color: STATUS_COLOR[o.status] ?? C.muted, fontSize: 11, fontWeight: "600", textTransform: "capitalize" }}>{o.status}</Text>
                </View>
              ) : null}
            </View>
            {hasMatch(o) ? <AdviceLine match={o} open={openId === o.id} onToggle={() => setOpenId(openId === o.id ? null : o.id)} /> : null}
            {hasMatch(o) && openId === o.id ? <Reasons match={o} /> : null}
            <View style={st.actions}>
              <Button title="Open" icon="job-link" variant="ghost" small onPress={() => open(o)} />
              {o.status === "new" ? (
                <>
                  <Button title="Save" icon="saved" variant="outline" small disabled={busy} onPress={() => act(o, "saved", "Saved to your applications")} />
                  <Button title="Applied" icon="applied" variant="outline" small disabled={busy} onPress={() => act(o, "applied", "Marked applied")} />
                  <Button title="Dismiss" icon="close" variant="ghost" small disabled={busy} onPress={() => act(o, "dismissed", "Dismissed")} />
                </>
              ) : null}
              {o.status === "saved" ? (
                <Button title="Applied" icon="applied" variant="outline" small disabled={busy} onPress={() => act(o, "applied", "Marked applied")} />
              ) : null}
              {o.status === "dismissed" ? (
                <Button title="Restore" variant="outline" small disabled={busy} onPress={() => act(o, "new", "Restored")} />
              ) : null}
              {(o.status === "saved" || o.status === "applied") && linked ? (
                <Button title="Application" icon="chevron" variant="ghost" small onPress={() => nav.navigate("ApplicationDetail", { id: linked })} />
              ) : null}
              {busy ? <JtLoader size={28} /> : null}
            </View>
          </View>
        );
      }}
    />
  );
}

const st = themed(() => ({
  card: { backgroundColor: C.surface, borderColor: C.border, borderWidth: 1, borderRadius: 16, padding: 14, gap: 12 },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 },
  badge: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
}));
