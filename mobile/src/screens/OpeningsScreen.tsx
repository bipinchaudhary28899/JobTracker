import * as Haptics from "expo-haptics";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, FlatList, RefreshControl, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, apiCheck, ApiError, errorMessage } from "../api";
import { applyStep, checkAll, type Live } from "../check-all";
import { CheckProgress } from "../components/CheckProgress";
import { AdviceLine, DISMISS_REASONS, hasMatch, isWorth, MAX_AGE_DAYS, Reasons, reasonSummary, Score, type OpeningMatch } from "../components/OpeningMatch";
import { Text } from "../components/Typography";
import { WatchSheet } from "../components/WatchSheet";
import { Button, Card, Chip, EmptyState, ErrorState, Loading, Muted, Sheet, useToast } from "../components/ui";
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
  closedAt?: string | null; posted_at?: string | null; first_seen_at?: string | null; application_id?: string | null; dismissReason?: string | null;
} & Partial<OpeningMatch>;
type Site = { name: string; url: string; note?: string };
/** `watching` is missing from servers older than the company picker. */
type Watching = { companies: string[]; lastChecked: string | null; missed: (Site & { lastRead: string | null })[]; byHand: Site[]; onLinkedIn?: string | null };
type Payload = { openings: Opening[]; counts: Record<string, number>; watching?: Watching };

const TABS: [Status, string][] = [["new", "New"], ["saved", "Saved"], ["applied", "Applied"], ["dismissed", "Dismissed"], ["all", "All"]];
const STATUS_COLOR: Record<string, string> = { new: C.info, saved: C.warn, applied: C.primary, dismissed: C.faint };

const posted = (o: Opening) => o.postedAt ?? o.posted_at ?? null;
const seen = (o: Opening) => o.firstSeenAt ?? o.first_seen_at ?? null;
/** Posted in the last few days or, where the site gives no date, first found then. Same rule as isRecentJob on the server. */
const isRecent = (o: Opening) => {
  const d = posted(o) ?? seen(o);
  return !!d && Date.now() - new Date(d).getTime() < (MAX_AGE_DAYS + 1) * 86400_000;
};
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
  // New openings start with the last few days only; older ones are a tap away.
  const [recentChoice, setRecent] = useState<boolean | null>(null);
  const recent = recentChoice ?? status === "new";
  // What the check has read, company by company. Stays after the check until it's closed.
  const [live, setLive] = useState<Live | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [showByHand, setShowByHand] = useState(false);
  // The job being dismissed, while its reason is asked for.
  const [dismissing, setDismissing] = useState<Opening | null>(null);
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

  const act = async (o: Opening, next: Exclude<Status, "all">, msg: string, reason?: string) => {
    setBusyId(o.id);
    try {
      const r = await api<{ ok: boolean; error?: string; applicationId?: string | null }>(`/openings/${o.id}`, { method: "PATCH", body: { status: next, ...(reason ? { reason } : {}) } });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      // Drop it from this tab right away (unless viewing All) and move the count.
      setData((prev) => {
        if (!prev) return prev;
        const counts = { ...prev.counts };
        counts[o.status] = Math.max(0, (counts[o.status] ?? 0) - 1);
        counts[next] = (counts[next] ?? 0) + 1;
        const openings = prev.status === "all"
          ? prev.openings.map((x) => (x.id === o.id ? { ...x, status: next, dismissReason: reason ?? null, applicationId: r.applicationId ?? appId(x) } : x))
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
    setLive(null);
    let shown = 0;
    try {
      const r = await checkAll(
        (since) => apiCheck(since ? { since } : {}, (s) => setLive((l) => applyStep(l, s))),
        (p) => {
          setLive((l) => l && { ...l, jobs: null });
          // Show jobs as they come in.
          if (p.found !== shown) { shown = p.found; reload(); }
        },
        (e) => e instanceof ApiError && e.status === 0,
      );
      const missed = r.failed.length > 3 ? `${r.failed.length} sites` : r.failed.map((f) => f.company).join(", ");
      toast(
        `${r.found} new ${r.found === 1 ? "opening" : "openings"} · read ${r.sites - r.failed.length} of ${r.sites} career sites${missed ? `; ${missed} didn't answer` : ""}`,
        r.found ? "success" : "info",
      );
    } catch (e) {
      toast(errorMessage(e, "Couldn't check the career sites."), "error");
    } finally {
      setChecking(false);
      reload();
    }
  };

  if (!data && error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading />;

  const counts = data.counts ?? {};
  const switching = data.status !== status;
  const watching = data.watching;
  const n = watching?.companies.length ?? 0;
  // The companies whose jobs aren't in the list. While a check runs, the sites still to come would look missed.
  const missed: Site[] = checking ? [] : (watching?.missed ?? []).map((m) => ({ ...m, note: `${m.note} ${m.lastRead ? `Last read ${fmtDate(m.lastRead)}.` : "Not read yet."}` }));
  const byHand = watching?.byHand ?? [];
  const notChecked = missed.length + byHand.length;
  const nothingWatched = !!watching && !n && !byHand.length;

  const whyDismissed = status === "dismissed" ? reasonSummary(inCompany) : null;
  const dismiss = (reason?: string) => {
    const o = dismissing;
    setDismissing(null);
    if (o) act(o, "dismissed", "Dismissed", reason);
  };

  const header = (
    <View style={{ gap: 12, paddingBottom: 4 }}>
      <Card style={{ gap: 12 }}>
        <Muted>
          {!watching ? "New software roles on the career sites of the companies you watch."
            : n ? `Every software role in India that fits your search, from the career sites of the ${n} ${n === 1 ? "company" : "companies"} you watch. ${watching.lastChecked ? `Last checked ${fmtDate(watching.lastChecked)}.` : "Not checked yet."}`
            : "New software roles in India, read from the career sites of the companies you choose."}
          {" "}Save or mark one applied and it&apos;s added to your applications.
        </Muted>
        {!watching || n ? <Button title={checking ? "Checking sites…" : "Check for new openings"} icon="search" onPress={check} loading={checking} /> : null}
        {watching ? <Button title="Companies" icon="company" variant="outline" onPress={() => setChoosing(true)} /> : null}
      </Card>
      {checking || live ? <CheckProgress live={live} checking={checking} onClose={() => setLive(null)} /> : null}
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
      {notChecked && !checking ? (
        <Card style={{ gap: 4 }}>
          <Button title={`${notChecked} ${notChecked === 1 ? "company wasn't" : "companies weren't"} checked ${showByHand ? "▴" : "▾"}`} variant="ghost" small onPress={() => setShowByHand(!showByHand)} />
          {showByHand ? ([["Not read in the last check", missed], ["Can't be read automatically", byHand]] as const).map(([title, sites]) => (sites.length ? (
            <View key={title} style={{ gap: 4, marginTop: 6 }}>
              <Text style={{ color: C.text, fontSize: 14, fontWeight: "600" }}>{title}</Text>
              {sites === byHand && watching?.onLinkedIn ? (
                <Pressable accessibilityRole="link" onPress={() => WebBrowser.openBrowserAsync(watching.onLinkedIn!).catch(() => toast("Couldn't open the link.", "error"))}
                  style={({ pressed }) => [{ minHeight: 44, justifyContent: "center" }, pressed && { opacity: 0.7 }]}>
                  <Text style={{ color: C.primary, fontSize: 14 }}>All their LinkedIn jobs from the last 7 days</Text>
                </Pressable>
              ) : null}
              {sites.map((b) => (
                <Pressable key={b.name} accessibilityRole="link" onPress={() => WebBrowser.openBrowserAsync(b.url).catch(() => toast("Couldn't open the link.", "error"))}
                  style={({ pressed }) => [{ minHeight: 44, justifyContent: "center" }, pressed && { opacity: 0.7 }]}>
                  <Text style={{ color: C.text, fontSize: 14 }}>{b.name}</Text>
                  {b.note ? <Muted style={{ fontSize: 12 }}>{b.note}</Muted> : null}
                </Pressable>
              ))}
            </View>
          ) : null)) : null}
        </Card>
      ) : null}
      {companies.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          <Chip label="All companies" active={!company} onPress={() => setCompany("")} />
          {companies.map((c) => <Chip key={c} label={c} active={company === c} onPress={() => setCompany(company === c ? "" : c)} />)}
        </ScrollView>
      ) : null}
      {inCompany.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Chip label={`Worth applying ${inCompany.filter((o) => isWorth(o) && (!recent || isRecent(o))).length}`} active={worth} onPress={() => setWorth(!worth)} />
          <Chip label={`Last ${MAX_AGE_DAYS} days ${inCompany.filter((o) => isRecent(o) && (!worth || isWorth(o))).length}`} active={recent} onPress={() => setRecent(!recent)} />
        </View>
      ) : null}
      {whyDismissed ? <Muted style={{ lineHeight: 19 }}><Text style={{ color: C.text, fontSize: 13, fontWeight: "600" }}>Why you dismissed them: </Text>{whyDismissed}</Muted> : null}
      {switching ? <JtLoader size={40} style={{ marginTop: 24 }} /> : null}
    </View>
  );

  return (
    <>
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
            title={inCompany.length && recent && !worth ? `Nothing from the last ${MAX_AGE_DAYS} days` : inCompany.length ? "No openings match these filters" : status !== "new" ? "Nothing here" : nothingWatched ? "You're not watching any companies yet" : "No new openings"}
            text={inCompany.length || status !== "new" ? undefined
              : nothingWatched ? "Choose the companies you'd like to work at. JobTracker then reads their career sites and lists the jobs that fit."
              : watching && !n ? "The companies you watch can't be checked automatically. Open their sites from the list above, or choose more companies."
              : watching?.lastChecked ? "Nothing new since the last check." : "Check for new openings to read the career sites."}
            action={inCompany.length && recent && !worth ? { label: `Show ${inCompany.length} older`, onPress: () => setRecent(false) } : !inCompany.length && status === "new" && nothingWatched ? { label: "Choose companies", onPress: () => setChoosing(true) } : undefined}
          />
        )
      }
      renderItem={({ item: o }) => {
        const busy = busyId === o.id;
        const when = posted(o) ? `posted ${fmtDate(posted(o))}` : `found ${fmtDate(seen(o))}, no posting date given`;
        const linked = appId(o);
        return (
          <View style={st.card}>
            <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
              {hasMatch(o) ? <Score match={o} /> : null}
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={{ color: C.text, fontWeight: "600", fontSize: 15 }} numberOfLines={2}>{o.title.trim()}</Text>
                <Muted style={{ fontSize: 12 }} numberOfLines={2}>
                  <Text style={{ color: C.text, fontSize: 12 }}>{o.company}</Text> · {o.location || "India"} · {when}{o.closedAt ? " · no longer listed" : ""}{o.copies?.length ? ` · listed ${o.copies.length + 1} times` : ""}
                </Muted>
                {o.status === "dismissed" && o.dismissReason && DISMISS_REASONS[o.dismissReason] ? <Muted style={{ fontSize: 12 }}>Dismissed: {DISMISS_REASONS[o.dismissReason].toLowerCase()}</Muted> : null}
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
                  <Button title="Dismiss" icon="close" variant="ghost" small disabled={busy} onPress={() => setDismissing(o)} />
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
    <Sheet visible={!!dismissing} onClose={() => setDismissing(null)} title="Why dismiss it?">
      <Muted style={{ marginBottom: 12 }} numberOfLines={2}>{dismissing ? `${dismissing.title.trim()}, ${dismissing.company}` : ""}</Muted>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {Object.entries(DISMISS_REASONS).map(([k, label]) => <Chip key={k} label={label} active={false} onPress={() => dismiss(k)} />)}
      </View>
      <Button title="Dismiss without a reason" variant="outline" onPress={() => dismiss()} style={{ marginTop: 16 }} />
    </Sheet>
    {choosing ? <WatchSheet onClose={() => setChoosing(false)} onSaved={(added) => { setChoosing(false); if (added) check(); else { toast("Saved"); reload(); } }} /> : null}
    </>
  );
}

const st = themed(() => ({
  card: { backgroundColor: C.surface, borderColor: C.border, borderWidth: 1, borderRadius: 16, padding: 14, gap: 12 },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 },
  badge: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
}));
