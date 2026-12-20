import { useCallback, useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, errorMessage, type CalendarEvent } from "../api";
import { useAuth } from "../auth";
import { BrandIcon, type IconName } from "../components/BrandIcon";
import { Text } from "../components/Typography";
import { Card, ErrorBox, Muted, StatusBadge } from "../components/ui";
import { useNav } from "../nav";
import { addDays, C, fmtTime, relDay, themed } from "../theme";

const KIND: Record<CalendarEvent["kind"], { color: string; icon: IconName; label: string }> = {
  interview: { color: "#FFB020", icon: "interview", label: "Interview" },
  assessment: { color: "#FFD166", icon: "notes", label: "Assessment" },
  follow_up: { color: "#5AA9FF", icon: "reminder", label: "Follow-up" },
  applied: { color: "#2BFF88", icon: "applied", label: "Applied" },
};
const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];
const monthStart = (day: string) => day.slice(0, 8) + "01";
const shiftMonth = (first: string, n: number) => {
  const d = new Date(first + "T00:00:00Z");
  d.setUTCMonth(d.getUTCMonth() + n, 1);
  return d.toISOString().slice(0, 10);
};

export function CalendarScreen() {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const { me } = useAuth();
  const today = me?.user.today ?? new Date().toISOString().slice(0, 10);
  const [month, setMonth] = useState(monthStart(today));
  const [selected, setSelected] = useState(today);
  const [events, setEvents] = useState<CalendarEvent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // 6 weeks starting on the Sunday on/before the 1st.
  const grid = useMemo(() => {
    const first = new Date(month + "T00:00:00Z");
    const start = addDays(month, -first.getUTCDay());
    return Array.from({ length: 42 }, (_, i) => addDays(start, i));
  }, [month]);

  const load = useCallback(async () => {
    try {
      const r = await api<{ events: CalendarEvent[] }>(`/calendar?from=${grid[0]}&to=${grid[41]}`);
      setEvents(r.events);
      setError(null);
    } catch (e) {
      setError(errorMessage(e, "Couldn't load your calendar."));
    }
  }, [grid]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  // Tap a legend item to hide or show that kind of event (same as the web calendar).
  const [hidden, setHidden] = useState<Set<CalendarEvent["kind"]>>(new Set());
  const visible = useMemo(() => (events ?? []).filter((e) => !hidden.has(e.kind)), [events, hidden]);
  const toggleKind = (k: CalendarEvent["kind"]) =>
    setHidden((h) => { const n = new Set(h); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  const byDay = useMemo(() => {
    const m = new Map<string, CalendarEvent[]>();
    for (const e of visible) m.set(e.date, [...(m.get(e.date) ?? []), e]);
    for (const list of m.values()) list.sort((a, b) => (a.at ?? "~").localeCompare(b.at ?? "~"));
    return m;
  }, [visible]);

  const upcoming = useMemo(
    () => visible.filter((e) => e.date >= today && e.kind !== "applied").sort((a, b) => (a.at ?? a.date).localeCompare(b.at ?? b.date)).slice(0, 6),
    [visible, today],
  );
  const dayEvents = byDay.get(selected) ?? [];
  const label = new Date(month + "T00:00:00Z").toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 32 }}
      refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.primary} colors={[C.primaryText]} progressBackgroundColor={C.primary} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
    >
      <Card style={{ gap: 10 }}>
        <View style={st.monthRow}>
          <Pressable onPress={() => setMonth(shiftMonth(month, -1))} hitSlop={10} accessibilityLabel="Previous month" style={st.navBtn}>
            <View style={{ transform: [{ rotate: "180deg" }] }}><BrandIcon name="chevron" size={18} color={C.text} dot="transparent" /></View>
          </Pressable>
          <Pressable onPress={() => { setMonth(monthStart(today)); setSelected(today); }} accessibilityLabel="Jump to today">
            <Text style={{ color: C.text, fontSize: 17, fontWeight: "700" }}>{label}</Text>
          </Pressable>
          <Pressable onPress={() => setMonth(shiftMonth(month, 1))} hitSlop={10} accessibilityLabel="Next month" style={st.navBtn}>
            <BrandIcon name="chevron" size={18} color={C.text} dot="transparent" />
          </Pressable>
        </View>
        <View style={st.week}>
          {WEEKDAYS.map((w, i) => <Text key={i} style={st.weekday}>{w}</Text>)}
        </View>
        <View style={st.grid}>
          {grid.map((d) => {
            const inMonth = d.slice(0, 7) === month.slice(0, 7);
            const list = byDay.get(d) ?? [];
            const kinds = [...new Set(list.map((e) => e.kind))].slice(0, 3);
            const isSel = d === selected;
            return (
              <Pressable key={d} onPress={() => setSelected(d)} style={st.cellWrap} accessibilityLabel={`${d}, ${list.length} events`}>
                <View style={[st.cell, isSel && st.cellSel, d === today && !isSel && st.cellToday]}>
                  <Text style={{ color: isSel ? C.primaryText : inMonth ? C.text : C.faint, fontWeight: d === today || isSel ? "700" : "400", fontSize: 14 }}>
                    {Number(d.slice(8))}
                  </Text>
                </View>
                <View style={st.dots}>
                  {kinds.map((k) => <View key={k} style={[st.evDot, { backgroundColor: KIND[k].color }]} />)}
                </View>
              </Pressable>
            );
          })}
        </View>
        <View style={st.legend}>
          {(Object.keys(KIND) as CalendarEvent["kind"][]).map((key) => {
            const k = KIND[key];
            const off = hidden.has(key);
            const n = (events ?? []).filter((e) => e.kind === key && e.date.slice(0, 7) === month.slice(0, 7)).length;
            return (
              <Pressable
                key={key} onPress={() => toggleKind(key)} hitSlop={6}
                accessibilityRole="button" accessibilityState={{ selected: !off }} accessibilityLabel={`${off ? "Show" : "Hide"} ${k.label}`}
                style={{ flexDirection: "row", alignItems: "center", gap: 5, opacity: off ? 0.4 : 1 }}
              >
                <View style={[st.evDot, { backgroundColor: k.color }]} />
                <Muted style={{ fontSize: 11, textDecorationLine: off ? "line-through" : "none" }}>{k.label} {n}</Muted>
              </Pressable>
            );
          })}
        </View>
      </Card>

      {error ? <ErrorBox message={error} /> : null}

      <Text style={st.section}>{relDay(selected, today)}</Text>
      {dayEvents.length ? dayEvents.map((e) => <EventRow key={e.id} e={e} onPress={() => e.applicationId && nav.navigate("ApplicationDetail", { id: e.applicationId })} />)
        : <Muted>{events === null ? "Loading…" : "Nothing on this day."}</Muted>}

      {upcoming.length ? (
        <>
          <Text style={st.section}>Coming up</Text>
          {upcoming.map((e) => <EventRow key={`u-${e.id}`} e={e} showDate today={today} onPress={() => e.applicationId && nav.navigate("ApplicationDetail", { id: e.applicationId })} />)}
        </>
      ) : null}
    </ScrollView>
  );
}

function EventRow({ e, onPress, showDate, today }: { e: CalendarEvent; onPress: () => void; showDate?: boolean; today?: string }) {
  const k = KIND[e.kind];
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [st.event, pressed && { backgroundColor: C.surface2 }]}>
      <View style={[st.bar, { backgroundColor: k.color }]} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: C.text, fontWeight: "600" }} numberOfLines={1}>{e.title}</Text>
        {e.subtitle ? <Muted style={{ fontSize: 12 }} numberOfLines={1}>{e.subtitle}</Muted> : null}
        <Muted style={{ fontSize: 11, color: C.faint }}>
          {k.label}{showDate && today ? ` · ${relDay(e.date, today)}` : ""}{e.at ? ` · ${fmtTime(e.at)}` : ""}
        </Muted>
      </View>
      {e.status ? <StatusBadge status={e.status} /> : null}
    </Pressable>
  );
}

const st = themed(() => ({
  monthRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  navBtn: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: C.surface2 },
  week: { flexDirection: "row" },
  weekday: { flex: 1, textAlign: "center", color: C.faint, fontSize: 11 },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  cellWrap: { width: "14.28%", alignItems: "center", paddingVertical: 3 },
  cell: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  cellSel: { backgroundColor: C.primary },
  cellToday: { borderWidth: 1.5, borderColor: C.primary },
  dots: { flexDirection: "row", gap: 3, height: 6, marginTop: 2 },
  evDot: { width: 5, height: 5, borderRadius: 3 },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 14, justifyContent: "center", marginTop: 4 },
  section: { color: C.text, fontSize: 15, fontWeight: "700", marginTop: 4 },
  event: {
    flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.surface, borderRadius: 14, borderWidth: 1,
    borderColor: C.border, padding: 12, overflow: "hidden",
  },
  bar: { width: 4, alignSelf: "stretch", borderRadius: 2 },
}));
