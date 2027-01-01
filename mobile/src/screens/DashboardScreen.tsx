import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api, type Dashboard, type Notifications, type ProfileOverview } from "../api";
import { questionChecklist } from "../application-questions";
import { UpdateCard } from "../components/AppUpdate";
import { BrandIcon, type IconName } from "../components/BrandIcon";
import { Hello, QuoteLine } from "../components/Greeting";
import { Heatmap } from "../components/Heatmap";
import { useTabBarSpace } from "../components/TabBar";
import { Text } from "../components/Typography";
import { WrapCard } from "../components/WrapCard";
import { Button, Card, Chip, ErrorState, IconButton, Loading, Muted, SectionTitle, StatusBadge } from "../components/ui";
import { useNav } from "../nav";
import { activityMeta, C, firstName, fmtDate, relDay, STATUSES, themed } from "../theme";
import { useLoad } from "../useLoad";

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const QUOTES = [
  "Consistency beats intensity.",
  "Your next opportunity could be one application away.",
  "Small steps every day add up to offers.",
  "Show up today. Future you will thank you.",
];

function streakHeadline(s: Dashboard["streaks"]) {
  if (s.current === 0) return "Log one meaningful step today to start a streak.";
  if (!s.activeToday) return `Keep your ${s.current}-day streak alive today.`;
  if (s.current >= s.longest && s.current > 1) return `New record: ${s.current} days in a row!`;
  if (s.longest - s.current === 1) return "One more day to beat your record!";
  return `You're on a ${s.current}-day streak!`;
}

export function DashboardScreen() {
  const nav = useNav();
  const bottom = useTabBarSpace();
  // Heatmap year, like the web dashboard's year switcher (null = the current year).
  const [year, setYear] = useState<number | null>(null);
  const { data: d, error, reload, refreshing, onRefresh } = useLoad(
    () => api<Dashboard>(year ? `/dashboard?year=${year}` : "/dashboard"),
    "Couldn't load your dashboard.",
  );
  useEffect(() => { if (year !== null) reload(); }, [year, reload]);
  const [inbox, setInbox] = useState<Notifications | null>(null);
  // Application questions still unanswered (a nudge until they're all done; "Later" hides it until next launch).
  const [questions, setQuestions] = useState<{ answered: number; total: number } | null>(null);
  const [questionsLater, setQuestionsLater] = useState(false);

  // Inbox count: refreshed after the tab slide finishes, and only re-rendered when it changed.
  const inboxKey = useRef<string | null>(null);
  useFocusEffect(useCallback(() => {
    const t = setTimeout(() => {
      api<Notifications>("/notifications").then((n) => {
        const k = JSON.stringify(n);
        if (k !== inboxKey.current) { inboxKey.current = k; setInbox(n); }
      }).catch(() => { inboxKey.current = null; setInbox(null); });
      api<ProfileOverview>("/profile").then((o) => {
        const c = questionChecklist(o.profile);
        setQuestions((q) => (q && q.answered === c.answered && q.total === c.total ? q : { answered: c.answered, total: c.total }));
      }).catch(() => {});
    }, 280);
    return () => clearTimeout(t);
  }, []));

  if (!d && error) return <ErrorState message={error} onRetry={reload} />;
  if (!d) return <Loading />;

  const m = d.metrics;
  const s = d.streaks;
  const quote = QUOTES[new Date(d.today).getUTCDate() % QUOTES.length];
  const delta = (cur: number, prev: number | undefined) => {
    if (prev === undefined) return null;
    const diff = cur - prev;
    return diff === 0 ? "same as last month" : `${diff > 0 ? "+" : ""}${diff} vs last month`;
  };
  const cards: { icon: IconName; label: string; value: string; sub: string; tone?: string }[] = [
    { icon: "applied", label: "Applications", value: String(m.total ?? 0), sub: `+${m.this_month ?? 0} this month${m.last_month !== undefined ? ` (${m.last_month} last)` : ""}` },
    { icon: "interview", label: "Interviews", value: String(m.interviews ?? 0), sub: delta(m.interviews_this_month ?? 0, m.interviews_last_month) ?? `${m.interviews_this_month ?? 0} this month` },
    { icon: "company", label: "Recruiter callbacks", value: String(m.callbacks ?? 0), sub: delta(m.callbacks_this_month ?? 0, m.callbacks_last_month) ?? `${m.callbacks_this_month ?? 0} this month` },
    { icon: "stats", label: "Response rate", value: `${pct(m.responded ?? 0, m.response_base ?? 0)}%`, sub: "excl. withdrawn & saved" },
    { icon: "reminder", label: "Active", value: String(m.active ?? 0), sub: "awaiting an outcome" },
    { icon: "rejected", label: "Rejections", value: String(m.rejections ?? 0), sub: `${m.rejections_this_month ?? 0} this month` },
  ];
  const weeklyRows = [
    ["contributions", "Contributions", d.goals.weeklyActivity],
    ["applications", "Applications", d.goals.applications],
    ["portals", "Portals explored", d.goals.portals],
    ["recruiter", "Recruiter interactions", d.goals.recruiter],
    ["assessments", "Assessments", d.goals.assessments],
    ["prep", "Interview prep", d.goals.prep],
  ] as const;
  const upNext = (inbox?.items ?? []).slice(0, 3);
  const contributions = d.heatmap.reduce((a, x) => a + x.count, 0);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={["top"]}>
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: bottom }}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.primary} colors={[C.primaryText]} progressBackgroundColor={C.primary} onRefresh={async () => { await onRefresh(); api<Notifications>("/notifications").then(setInbox).catch(() => {}); }} />}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Muted>{new Date(d.today + "T00:00:00Z").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })}</Muted>
            <Hello name={firstName(d.user.name)} />
          </View>
          <IconButton icon="calendar" label="Calendar" onPress={() => nav.navigate("Calendar")} />
          <IconButton icon="reminder" label="Inbox" badge={inbox?.unread} onPress={() => nav.navigate("Inbox")} />
        </View>

        <QuoteLine />

        <UpdateCard />
        <WrapCard today={d.today} />

        {questions && questions.answered < questions.total && !questionsLater ? (
          <Card style={{ gap: 8, borderColor: C.primary + "55" }}>
            <Text style={{ color: C.text, fontWeight: "700", fontSize: 15 }}>
              {questions.answered === 0 ? "Answer the questions job forms ask, once" : `${questions.total - questions.answered} application questions left`}
            </Text>
            <Muted style={{ fontSize: 13 }}>CTC, notice, relocation, years with each skill… With all of them answered, your AI agent applies without stopping to ask you.</Muted>
            <View style={{ height: 5, borderRadius: 3, backgroundColor: C.surface2, overflow: "hidden" }}>
              <View style={{ height: 5, borderRadius: 3, backgroundColor: C.primary, width: `${Math.round((questions.answered / questions.total) * 100)}%` }} />
            </View>
            <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
              <Button title="Answer now" small onPress={() => nav.navigate("ApplicationQuestions")} />
              <Button title="Later" small variant="ghost" onPress={() => setQuestionsLater(true)} />
              <Muted style={{ fontSize: 12, marginLeft: "auto" }}>{questions.answered} of {questions.total}</Muted>
            </View>
          </Card>
        ) : null}

        <Card style={st.streak}>
          <View style={st.flame}><BrandIcon name="streak" size={26} color={C.warn} dot={s.activeToday ? C.primary : C.faint} /></View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: C.text, fontWeight: "700", fontSize: 15 }}>{streakHeadline(s)}</Text>
            <Muted style={{ fontSize: 12 }}>Best {s.longest} days · {s.totalActiveDays} active days</Muted>
            <Muted style={{ fontSize: 12, fontStyle: "italic", color: C.faint }}>{quote}</Muted>
          </View>
          <View style={{ alignItems: "center" }}>
            <Text style={{ color: C.warn, fontSize: 30, fontWeight: "700" }}>{s.current}</Text>
            <Muted style={{ fontSize: 10 }}>day{s.current === 1 ? "" : "s"}</Muted>
          </View>
        </Card>

        <View style={{ flexDirection: "row", gap: 10 }}>
          <Button title="Add application" icon="plus" onPress={() => nav.navigate("AddApplication")} style={st.half} />
          <Button title="Log activity" icon="activity" variant="outline" onPress={() => nav.navigate("LogActivity")} style={st.half} />
        </View>

        <View style={st.grid}>
          {cards.map((c) => (
            <Card key={c.label} style={st.stat}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                <Muted style={{ fontSize: 12, flex: 1 }} numberOfLines={1}>{c.label}</Muted>
                <BrandIcon name={c.icon} size={18} color={C.muted} />
              </View>
              <Text style={st.statValue}>{c.value}</Text>
              <Muted style={{ fontSize: 11 }} numberOfLines={1}>{c.sub}</Muted>
            </Card>
          ))}
        </View>

        <Card style={{ backgroundColor: C.bg }}>
          <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", marginBottom: 12 }}>
            <Text style={st.cardTitle}>
              <Text style={{ color: C.primary }}>{contributions}</Text> contributions in {d.year}
            </Text>
            <Muted style={{ fontSize: 12 }}>
              {d.month.contributions}{d.goals.monthlyActivity ? ` / ${d.goals.monthlyActivity}` : ""} this month
            </Muted>
          </View>
          {d.years.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 10 }}>
              {d.years.map((y) => <Chip key={y} label={String(y)} active={d.year === y} onPress={() => setYear(y)} />)}
            </ScrollView>
          ) : null}
          <Heatmap days={d.heatmap} year={d.year} today={d.today} onLogForDay={(day) => nav.navigate("LogActivity", { day })} />
        </Card>

        {upNext.length ? (
          <Card style={{ gap: 10 }}>
            <SectionTitle right={<Pressable onPress={() => nav.navigate("Inbox")} hitSlop={8}><Text style={st.link}>See all</Text></Pressable>}>
              Up next
            </SectionTitle>
            {upNext.map((n) => (
              <Pressable
                key={n.key}
                onPress={() => (n.applicationId ? nav.navigate("ApplicationDetail", { id: n.applicationId }) : nav.navigate("Inbox"))}
                style={({ pressed }) => [{ flexDirection: "row", gap: 10, alignItems: "center" }, pressed && { opacity: 0.7 }]}
              >
                <View style={[st.dueDot, { backgroundColor: n.group === "overdue" ? C.danger : n.group === "today" ? C.warn : C.info }]} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: C.text }} numberOfLines={1}>{n.title}</Text>
                  <Muted style={{ fontSize: 12 }} numberOfLines={1}>{n.body}</Muted>
                </View>
                <BrandIcon name="chevron" size={16} color={C.faint} dot="transparent" />
              </Pressable>
            ))}
          </Card>
        ) : null}

        <Card style={{ gap: 12 }}>
          <SectionTitle right={<Muted style={{ fontSize: 12 }}>since {fmtDate(d.weekly.start)}</Muted>}>This week</SectionTitle>
          {weeklyRows.map(([k, label, goal]) => {
            const v = k === "contributions" ? d.week.contributions : d.weekly.current[k] ?? 0;
            const done = goal > 0 && v >= goal;
            return (
              <View key={k} style={{ gap: 6 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  <Muted>{label}</Muted>
                  <Text style={{ color: done ? C.primary : C.text, fontVariant: ["tabular-nums"] }}>
                    {v} <Text style={{ color: C.muted }}>/ {goal}</Text>{done ? "  ✓" : ""}
                  </Text>
                </View>
                <View style={st.track}><View style={[st.fill, { width: `${goal ? Math.min(100, (v / goal) * 100) : 0}%` }]} /></View>
              </View>
            );
          })}
        </Card>

        <Card style={{ gap: 12 }}>
          <SectionTitle>Pipeline</SectionTitle>
          <View style={st.pipeBar}>
            {STATUSES.map((x) => {
              const n = d.pipeline.find((p) => p.status === x.key)?.n ?? 0;
              return n ? <View key={x.key} style={{ flex: n, backgroundColor: x.color }} /> : null;
            })}
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {d.pipeline.map((p) => (
              <Pressable key={p.status} onPress={() => nav.navigate("Main", { screen: "Applications" })} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <StatusBadge status={p.status} />
                <Text style={{ color: C.text, fontVariant: ["tabular-nums"] }}>{p.n}</Text>
              </Pressable>
            ))}
          </View>
        </Card>

        {d.followUps.length ? (
          <Card style={{ gap: 10 }}>
            <SectionTitle>Follow-ups</SectionTitle>
            {d.followUps.map((f) => (
              <Pressable key={f.id} onPress={() => nav.navigate("ApplicationDetail", { id: f.id })} style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 10 }, pressed && { opacity: 0.7 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: C.text }} numberOfLines={1}>{f.company}</Text>
                  <Muted style={{ fontSize: 12 }} numberOfLines={1}>{f.title}</Muted>
                </View>
                <Text style={{ color: (f.nextFollowUp ?? "") < d.today ? C.danger : C.muted, fontSize: 12 }}>
                  {f.nextFollowUp ? relDay(f.nextFollowUp, d.today) : "—"}
                </Text>
              </Pressable>
            ))}
          </Card>
        ) : null}

        <Card style={{ gap: 10 }}>
          <SectionTitle right={<Pressable onPress={() => nav.navigate("Main", { screen: "Activity" })} hitSlop={8}><Text style={st.link}>All activity</Text></Pressable>}>
            Recent activity
          </SectionTitle>
          {d.recent.length ? d.recent.map((a) => (
            <View key={a.id} style={{ flexDirection: "row", gap: 10 }}>
              <View style={[st.dueDot, { marginTop: 6, backgroundColor: activityMeta(a.type).color }]} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: C.text }} numberOfLines={1}>{a.title}</Text>
                <Muted style={{ fontSize: 12 }}>{activityMeta(a.type).short} · {fmtDate(a.occurred_at)}</Muted>
              </View>
            </View>
          )) : <Muted>Nothing logged yet. Your first step shows up here.</Muted>}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const st = themed(() => ({
  streak: { flexDirection: "row", alignItems: "center", gap: 14, borderColor: "rgba(255,176,32,0.22)" },
  flame: {
    width: 48, height: 48, borderRadius: 14, backgroundColor: "rgba(255,176,32,0.10)", alignItems: "center",
    justifyContent: "center", borderWidth: 1, borderColor: "rgba(255,176,32,0.25)",
  },
  /** Two buttons side by side: less side padding, so the labels keep their size. */
  half: { flex: 1, paddingHorizontal: 10 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  stat: { flexGrow: 1, flexBasis: "45%", padding: 12, gap: 2 },
  statValue: { color: C.text, fontSize: 26, fontWeight: "700", marginTop: 4 },
  cardTitle: { color: C.text, fontSize: 15, fontWeight: "700" },
  track: { height: 6, borderRadius: 3, backgroundColor: C.surface2, overflow: "hidden" },
  fill: { height: 6, borderRadius: 3, backgroundColor: C.primary },
  pipeBar: { flexDirection: "row", height: 8, borderRadius: 4, overflow: "hidden", backgroundColor: C.surface2, gap: 2 },
  dueDot: { width: 8, height: 8, borderRadius: 4 },
  link: { color: C.primary, fontSize: 13, fontWeight: "600" },
}));
