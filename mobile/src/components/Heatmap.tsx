import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from "react-native";
import { api, type Activity, type DayStat } from "../api";
import { activityMeta, C, fmtTime, HEAT, heatLevel, themed } from "../theme";
import { Text } from "./Typography";
import { Button, Muted, Sheet } from "./ui";
import { JtLoader } from "./JtLoader";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const CELL = 14;
const GAP = 3;
const COL = CELL + GAP;
const DAY_LABEL_W = 26;

export function Heatmap({ days, year, today, onLogForDay }: { days: DayStat[]; year: number; today: string; onLogForDay?: (d: string) => void }) {
  const byDate = useMemo(() => new Map(days.map((d) => [d.date, d])), [days]);
  const { weeks, labels, todayCol } = useMemo(() => {
    const start = new Date(Date.UTC(year, 0, 1));
    const end = new Date(Date.UTC(year, 11, 31));
    const cur = new Date(start);
    cur.setUTCDate(cur.getUTCDate() - cur.getUTCDay());
    const weeks: (string | null)[][] = [];
    const labels: { col: number; label: string }[] = [];
    let todayCol = -1;
    while (cur <= end) {
      const w: (string | null)[] = [];
      for (let r = 0; r < 7; r++) {
        const inYear = cur.getUTCFullYear() === year;
        const iso = cur.toISOString().slice(0, 10);
        w.push(inYear ? iso : null);
        if (iso === today) todayCol = weeks.length;
        if (inYear && cur.getUTCDate() === 1) labels.push({ col: weeks.length, label: MONTHS[cur.getUTCMonth()] });
        cur.setUTCDate(cur.getUTCDate() + 1);
      }
      weeks.push(w);
    }
    return { weeks, labels, todayCol };
  }, [year, today]);

  const scroller = useRef<ScrollViewInstance>(null);
  const [day, setDay] = useState<string | null>(null);
  const [items, setItems] = useState<Activity[] | null>(null);

  // Open on the current month at the right edge (like LeetCode), with two weeks of breathing room,
  // instead of January. Layout and content size arrive in either order, so both trigger it and the
  // scroll waits a frame for the content to be measured. Past years open at December.
  const viewportW = useRef(0);
  const contentW = useRef(0);
  const scrollToToday = () => {
    const w = viewportW.current;
    if (!w || !contentW.current) return;
    const target = todayCol < 0 ? weeks.length : Math.min(todayCol + 2, weeks.length);
    const x = Math.max(0, Math.min(target * COL - w, contentW.current - w));
    requestAnimationFrame(() => scroller.current?.scrollTo({ x, animated: false }));
  };
  useEffect(() => { scrollToToday(); }, [year, todayCol]); // eslint-disable-line react-hooks/exhaustive-deps

  const open = async (d: string) => {
    setDay(d);
    setItems(null);
    try {
      setItems((await api<{ activities: Activity[] }>(`/days/${d}`)).activities);
    } catch {
      setItems([]);
    }
  };

  const count = day ? byDate.get(day)?.count ?? 0 : 0;
  return (
    <View>
      <View style={{ flexDirection: "row" }}>
        <View style={{ width: DAY_LABEL_W, paddingTop: 18 }}>
          {["", "Mon", "", "Wed", "", "Fri", ""].map((l, i) => (
            <Text key={i} style={[st.dayLabel, { height: CELL, marginBottom: GAP }]}>{l}</Text>
          ))}
        </View>
        <ScrollView
          horizontal
          ref={scroller}
          showsHorizontalScrollIndicator={false}
          onLayout={(e) => { viewportW.current = e.nativeEvent.layout.width; scrollToToday(); }}
          onContentSizeChange={(w) => { contentW.current = w; scrollToToday(); }}
        >
          <View>
            <View style={{ height: 18, width: weeks.length * COL }}>
              {labels.map((l) => (
                <Text key={l.col} style={[st.month, { left: l.col * COL }]} numberOfLines={1}>{l.label}</Text>
              ))}
            </View>
            <View style={{ flexDirection: "row", gap: GAP }}>
              {weeks.map((w, c) => (
                <View key={c} style={{ gap: GAP }}>
                  {w.map((d, r) =>
                    d === null ? (
                      <View key={r} style={{ width: CELL, height: CELL }} />
                    ) : d > today ? (
                      <View key={r} style={[st.cell, st.future]} />
                    ) : (
                      <Pressable
                        key={r}
                        onPress={() => open(d)}
                        hitSlop={1}
                        accessibilityLabel={`${d}: ${byDate.get(d)?.count ?? 0} contributions`}
                        style={[st.cell, { backgroundColor: HEAT[heatLevel(byDate.get(d)?.count ?? 0)] }, d === today && st.today]}
                      />
                    ),
                  )}
                </View>
              ))}
            </View>
          </View>
        </ScrollView>
      </View>
      <View style={st.legend}>
        <Muted style={{ fontSize: 11 }}>Tap a square for details</Muted>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Muted style={{ fontSize: 11 }}>Less</Muted>
          {HEAT.map((c) => <View key={c} style={[st.legendCell, { backgroundColor: c }]} />)}
          <Muted style={{ fontSize: 11 }}>More</Muted>
        </View>
      </View>

      <Sheet
        visible={day !== null}
        onClose={() => setDay(null)}
        title={day ? new Date(day + "T00:00:00Z").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }) : ""}
      >
        <Muted>{count} contribution{count === 1 ? "" : "s"}</Muted>
        {items === null ? (
          <JtLoader size={40} style={{ marginVertical: 28 }} />
        ) : items.length === 0 ? (
          <Muted style={{ marginVertical: 22, textAlign: "center" }}>Nothing logged on this day.</Muted>
        ) : (
          <ScrollView style={{ maxHeight: 340, marginTop: 10 }}>
            {items.map((a) => (
              <View key={a.id} style={{ flexDirection: "row", gap: 10, paddingVertical: 8 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 6, backgroundColor: activityMeta(a.type).color }} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: C.text }}>{a.title}</Text>
                  <Muted style={{ fontSize: 12 }}>{fmtTime(a.occurred_at)} · {activityMeta(a.type).short}</Muted>
                </View>
              </View>
            ))}
          </ScrollView>
        )}
        {onLogForDay && day ? (
          <Button title="Log activity for this day" variant="outline" icon="plus" onPress={() => { const d = day; setDay(null); onLogForDay(d); }} style={{ marginTop: 14 }} />
        ) : null}
      </Sheet>
    </View>
  );
}

const st = themed(() => ({
  cell: { width: CELL, height: CELL, borderRadius: 3.5 },
  future: { borderWidth: 1, borderColor: C.border },
  today: { borderWidth: 1.5, borderColor: C.text },
  month: { position: "absolute", top: 0, width: 32, color: C.muted, fontSize: 10.5 },
  dayLabel: { color: C.faint, fontSize: 9.5, lineHeight: CELL },
  legend: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 12 },
  legendCell: { width: 11, height: 11, borderRadius: 3 },
}));
