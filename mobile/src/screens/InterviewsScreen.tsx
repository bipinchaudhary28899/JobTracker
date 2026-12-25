// Interviews: weak topics across all interviews, every question asked, and every round. The server works out
// the report and writes its sentences (src/lib/interview-intel.ts in the web app); this lays them out.
import * as Haptics from "expo-haptics";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { FlatList, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, errorMessage, type AskedQuestion, type QuestionResult, type Round } from "../api";
import { useAuth } from "../auth";
import { BrandIcon, type IconName } from "../components/BrandIcon";
import { QuestionList, RESULTS, ResultPicker, RoundSheet } from "../components/RoundSheet";
import { Text } from "../components/Typography";
import { Button, Card, Chip, EmptyState, ErrorState, Field, Loading, Muted, SectionTitle, Sheet, useToast } from "../components/ui";
import { useNav } from "../nav";
import { C, fmtDate, ink, OUTCOMES, parseTs, roundLabel, themed } from "../theme";
import { useLoad } from "../useLoad";
import { LIST_PERF, usePaged } from "../usePaged";

// ---- Types (GET /interviews)
type Topic = {
  topic: string; level: "weak" | "mixed" | "strong" | "unknown"; early: boolean; rounds: number; questions: number; companies: string[];
  solved: number; partial: number; missed: number; unrated: number; why: string;
  quotes: { companies: string[]; text: string }[]; practise: { question: string; company: string }[];
};
type BankQuestion = AskedQuestion & { roundId: string; index: number; company: string; round: string; at: string | null; skill: boolean };
type InterviewRound = {
  id: string; applicationId: string; company: string; role: string; roundType: string; title: string | null; at: string | null; outcome: string;
  difficulty: number | null; topics: string[]; questions: string | null; questionLog: AskedQuestion[]; performanceNotes: string | null;
  feedback: string | null; nextSteps: string | null; interviewerName: string | null; interviewerRole: string | null;
  interviewerLinkedin: string | null; interviewerNotes: string | null;
};
type App = { id: string; company: string; title: string };
type Payload = {
  rounds: InterviewRound[]; apps: App[];
  report: {
    headline: string; detail: string; asked: number; toRate: number; focus: Topic[]; topics: Topic[]; questions: BankQuestion[];
    roundTypes: { type: string; label: string; passed: number; failed: number; waiting: number; avgDifficulty: number | null }[];
  };
};

const LEVELS: Record<Topic["level"], { label: string; icon: IconName; color: "danger" | "warn" | "primary" | "muted" }> = {
  weak: { label: "Weak", icon: "alert", color: "danger" },
  mixed: { label: "Mixed", icon: "info", color: "warn" },
  strong: { label: "Strong", icon: "offer", color: "primary" },
  unknown: { label: "Can't tell yet", icon: "help", color: "muted" },
};
const NO_TOPIC = "No topic";
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
const when = (at: string | null) =>
  at ? parseTs(at).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "No date";

/** The shape the round form edits (the same as an application's rounds). */
const toRound = (r: InterviewRound): Round => ({
  id: r.id, round_type: r.roundType, title: r.title, scheduled_at: r.at, outcome: r.outcome, difficulty: r.difficulty, topics: r.topics,
  questions: r.questions, question_log: r.questionLog, performance_notes: r.performanceNotes, feedback: r.feedback, next_steps: r.nextSteps,
  interviewer_name: r.interviewerName, interviewer_role: r.interviewerRole, interviewer_linkedin: r.interviewerLinkedin, interviewer_notes: r.interviewerNotes,
});

type Tab = "overview" | "questions" | "rounds";
type ResultFilter = "" | "unrated" | QuestionResult;

export function InterviewsScreen() {
  const nav = useNav();
  const toast = useToast();
  const { me } = useAuth();
  const { data, setData, error, reload, refreshing, onRefresh } = useLoad(() => api<Payload>("/interviews"), "Couldn't load your interviews.");
  const [tab, setTab] = useState<Tab>("overview");
  const [topic, setTopic] = useState("");
  const [result, setResult] = useState<ResultFilter>("");
  const [picking, setPicking] = useState(false);
  const [form, setForm] = useState<{ app: App; round: InterviewRound | null } | null>(null);
  const saving = useRef(0);

  const loaded = !!data;
  useLayoutEffect(() => {
    nav.setOptions({
      headerRight: () =>
        loaded ? (
          <Pressable onPress={() => setPicking(true)} hitSlop={10} accessibilityRole="button">
            <Text style={{ color: C.primary, fontWeight: "600" }}>Add round</Text>
          </Pressable>
        ) : null,
    });
  }, [nav, loaded]);

  if (!data && error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading />;

  const rate = async (q: BankQuestion, next: QuestionResult | null) => {
    const show = (value: QuestionResult | null) => setData((prev) => prev && {
      ...prev,
      report: { ...prev.report, questions: prev.report.questions.map((x) => (x.roundId === q.roundId && x.index === q.index ? { ...x, result: value } : x)) },
    });
    show(next);
    Haptics.selectionAsync().catch(() => {});
    saving.current++;
    try {
      await api("/interviews/question", { method: "PATCH", body: { roundId: q.roundId, index: q.index, question: q.question, result: next } });
    } catch (e) {
      show(q.result);
      toast(errorMessage(e, "Couldn't save the rating."), "error");
    } finally {
      saving.current--;
    }
    // Several quick ratings refresh the report once, after the last one is saved.
    if (!saving.current) reload();
  };
  const showQuestions = (t: string, r: ResultFilter = "") => { setTopic(t); setResult(r); setTab("questions"); };
  const refresh = <RefreshControl refreshing={refreshing} tintColor={C.primary} colors={[C.primaryText]} progressBackgroundColor={C.primary} onRefresh={onRefresh} />;

  const tabs = (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      <Chip label="Overview" active={tab === "overview"} onPress={() => setTab("overview")} />
      <Chip label={`Questions ${data.report.asked || ""}`.trim()} active={tab === "questions"} onPress={() => setTab("questions")} />
      <Chip label={`Rounds ${data.rounds.length || ""}`.trim()} active={tab === "rounds"} onPress={() => setTab("rounds")} />
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {tab === "overview" ? <Overview report={data.report} tabs={tabs} refresh={refresh} onTopic={showQuestions} /> : null}
      {tab === "questions" ? (
        <Questions all={data.report.questions} tabs={tabs} refresh={refresh} topic={topic} setTopic={setTopic} result={result} setResult={setResult} onRate={rate} />
      ) : null}
      {tab === "rounds" ? (
        <Rounds
          rounds={data.rounds} tabs={tabs} refresh={refresh} onAdd={() => setPicking(true)}
          onEdit={(r) => setForm({ app: { id: r.applicationId, company: r.company, title: r.role }, round: r })}
        />
      ) : null}

      {picking ? <AppPicker apps={data.apps} onClose={() => setPicking(false)} onPick={(app) => { setPicking(false); setForm({ app, round: null }); }} /> : null}
      {form ? (
        <RoundSheet
          key={form.round?.id ?? "new"}
          visible
          onClose={() => setForm(null)}
          subtitle={`${form.app.company} · ${form.app.title}`}
          applicationId={form.app.id}
          round={form.round && toRound(form.round)}
          roundTypes={me?.track.rounds ?? []}
          topicSuggestions={me?.track.skills ?? []}
          today={me?.user.today ?? new Date().toISOString().slice(0, 10)}
          onSaved={(msg) => { setForm(null); toast(msg); reload(); }}
        />
      ) : null}
    </View>
  );
}

function LevelTag({ t }: { t: Topic }) {
  // The app can be older than the server, so a word it doesn't know must not crash it.
  const l = LEVELS[t.level] ?? LEVELS.unknown;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
      <BrandIcon name={l.icon} size={16} color={C[l.color]} dot="transparent" />
      <Text style={{ color: C[l.color], fontSize: 12, lineHeight: 16, fontWeight: "600" }}>{l.label}</Text>
      {t.early ? <Muted style={{ fontSize: 12 }}>early sign</Muted> : null}
    </View>
  );
}

function Overview({ report: r, tabs, refresh, onTopic }: {
  report: Payload["report"]; tabs: React.ReactElement; refresh: React.ReactElement<React.ComponentProps<typeof RefreshControl>>; onTopic: (t: string, r?: ResultFilter) => void;
}) {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const [all, setAll] = useState(false);
  const topics = all ? r.topics : r.topics.slice(0, 8);
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 32 }} refreshControl={refresh}>
      {tabs}
      <Card style={{ gap: 14 }}>
        <View style={{ gap: 5 }}>
          <Text style={st.headline} accessibilityRole="header">{r.headline}</Text>
          <Muted style={st.body}>{r.detail}</Muted>
        </View>
        {r.toRate ? <Button title={`Rate ${plural(r.toRate, "question")}`} variant="outline" small onPress={() => onTopic("", "unrated")} /> : null}
        {r.focus.slice(0, 6).map((t) => (
          <View key={t.topic} style={st.focus}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 10, rowGap: 2 }}>
              <Text style={st.strong}>{t.topic}</Text>
              <LevelTag t={t} />
            </View>
            <Muted style={st.body}>{t.why}</Muted>
            {t.quotes.map((q) => (
              <Text key={q.text} style={st.text}>“{q.text}” <Text style={st.small}>{q.companies.join(", ")}</Text></Text>
            ))}
            {t.practise.length ? (
              <View style={{ gap: 4 }}>
                <Text style={st.small}>Practise these again</Text>
                {t.practise.map((q, i) => (
                  <View key={i} style={{ flexDirection: "row", gap: 6 }}>
                    <View style={st.bullet} />
                    <Text style={[st.text, { flex: 1 }]}>{q.question} <Text style={st.small}>{q.company}</Text></Text>
                  </View>
                ))}
              </View>
            ) : null}
            <Pressable onPress={() => nav.navigate("LogActivity", { type: "interview_prep" })} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Log practice for ${t.topic}`} style={{ alignSelf: "flex-start" }}>
              <Text style={st.link}>Log practice</Text>
            </Pressable>
          </View>
        ))}
      </Card>

      {topics.length ? (
        <>
          <SectionTitle>Topics that come up</SectionTitle>
          <View style={st.list}>
            {topics.map((t, i) => (
              <Pressable
                key={t.topic} disabled={!t.questions} onPress={() => onTopic(t.topic)} accessibilityRole={t.questions ? "button" : undefined}
                style={({ pressed }) => [st.row, i > 0 && st.rowBorder, pressed && { backgroundColor: C.surface2 }]}
              >
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={st.strong}>{t.topic}</Text>
                  <Counts t={t} />
                </View>
                <LevelTag t={t} />
                {t.questions ? <BrandIcon name="chevron" size={16} color={C.faint} dot="transparent" /> : <View style={{ width: 16 }} />}
              </Pressable>
            ))}
          </View>
          {r.topics.length > 8 ? <Button title={all ? "Show fewer" : `Show all ${r.topics.length}`} variant="ghost" small onPress={() => setAll(!all)} /> : null}
        </>
      ) : null}

      {r.roundTypes.length ? (
        <>
          <SectionTitle>Results by round</SectionTitle>
          <View style={st.list}>
            {r.roundTypes.map((x, i) => (
              <View key={x.type} style={[st.row, i > 0 && st.rowBorder]}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={st.strong}>{x.label}</Text>
                  <Text style={st.small}>
                    {[x.passed && `${x.passed} passed`, x.failed && `${x.failed} not cleared`, x.waiting && `${x.waiting} awaiting result`].filter(Boolean).join(" · ")}
                  </Text>
                </View>
                {x.avgDifficulty ? <Text style={st.small}>Difficulty {x.avgDifficulty} of 5</Text> : null}
              </View>
            ))}
          </View>
        </>
      ) : null}
    </ScrollView>
  );
}

function Counts({ t }: { t: Topic }) {
  const n = { solved: t.solved, partial: t.partial, missed: t.missed };
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 10, rowGap: 2 }}>
      <Text style={st.small}>{plural(t.rounds, "round")}</Text>
      {RESULTS.filter((r) => n[r.key]).map((r) => <Text key={r.key} style={[st.small, { color: ink(r.color) }]}>{n[r.key]} {r.label.toLowerCase()}</Text>)}
      {t.unrated ? <Text style={st.small}>{t.unrated} not rated</Text> : null}
    </View>
  );
}

function Questions({ all, tabs, refresh, topic, setTopic, result, setResult, onRate }: {
  all: BankQuestion[]; tabs: React.ReactElement; refresh: React.ReactElement<React.ComponentProps<typeof RefreshControl>>; topic: string; setTopic: (t: string) => void;
  result: ResultFilter; setResult: (r: ResultFilter) => void; onRate: (q: BankQuestion, r: QuestionResult | null) => void;
}) {
  const insets = useSafeAreaInsets();
  const [search, setSearch] = useState("");
  const [choosing, setChoosing] = useState(false);
  const topics = useMemo(() => [...new Set(all.map((q) => q.topic ?? NO_TOPIC))].sort((a, b) => a.localeCompare(b)), [all]);
  const rows = useMemo(() => {
    const s = search.trim().toLowerCase();
    return all.filter((q) =>
      (!topic || (q.topic ?? NO_TOPIC) === topic) && (!result || (result === "unrated" ? q.skill && !q.result : q.result === result)) &&
      `${q.question} ${q.company} ${q.notes ?? ""}`.toLowerCase().includes(s));
  }, [all, topic, result, search]);
  const paged = usePaged(rows);

  const header = (
    <View style={{ gap: 12, paddingBottom: 2 }}>
      {tabs}
      {all.length ? (
        <>
          <Field label="Search" value={search} onChangeText={setSearch} placeholder="Question or company" returnKeyType="search" autoCorrect={false} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled">
            <Chip label={topic ? `Topic: ${topic}` : "All topics"} active={!!topic} onPress={() => setChoosing(true)} />
            <Chip label="Not rated" active={result === "unrated"} onPress={() => setResult(result === "unrated" ? "" : "unrated")} />
            {RESULTS.map((r) => <Chip key={r.key} label={r.label} color={r.color} active={result === r.key} onPress={() => setResult(result === r.key ? "" : r.key)} />)}
          </ScrollView>
          <Muted style={{ fontSize: 12 }}>{rows.length} of {plural(all.length, "question")}</Muted>
        </>
      ) : null}
    </View>
  );
  return (
    <>
      <FlatList
        {...LIST_PERF}
        data={paged.items}
        keyExtractor={(q) => `${q.roundId}-${q.index}`}
        onEndReached={paged.more}
        ListHeaderComponent={header}
        keyboardShouldPersistTaps="handled"
        refreshControl={refresh}
        contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: insets.bottom + 32 }}
        ListEmptyComponent={
          all.length
            ? <EmptyState icon="search" title={result === "unrated" && !search && !topic ? "Every question is rated" : "No questions match"} />
            : <EmptyState icon="interview" title="No questions yet" text="Write down what you were asked right after a round, while you still remember it." />
        }
        renderItem={({ item: q }) => (
          <Card style={{ gap: 10 }}>
            <View style={{ gap: 3 }}>
              <Text style={st.strong}>{q.question}</Text>
              <Text style={st.small}>{[q.topic ?? NO_TOPIC, q.company, q.round, q.at ? fmtDate(q.at, true) : "No date"].join(" · ")}</Text>
              {q.notes ? <Muted style={st.body}>{q.notes}</Muted> : null}
            </View>
            {q.skill ? <ResultPicker value={q.result} onChange={(r) => onRate(q, r)} label={q.question} /> : null}
          </Card>
        )}
      />
      {choosing ? (
        <Sheet visible onClose={() => setChoosing(false)} title="Topic">
          <ScrollView style={{ maxHeight: 440 }}>
            {["", ...topics].map((t) => (
              <Option key={t} label={t || "All topics"} on={topic === t} onPress={() => { setTopic(t); setChoosing(false); }} />
            ))}
          </ScrollView>
        </Sheet>
      ) : null}
    </>
  );
}

function Rounds({ rounds, tabs, refresh, onAdd, onEdit }: {
  rounds: InterviewRound[]; tabs: React.ReactElement; refresh: React.ReactElement<React.ComponentProps<typeof RefreshControl>>; onAdd: () => void; onEdit: (r: InterviewRound) => void;
}) {
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const paged = usePaged(rounds);
  return (
    <FlatList
      {...LIST_PERF}
      data={paged.items}
      keyExtractor={(r) => r.id}
      onEndReached={paged.more}
      ListHeaderComponent={<View style={{ paddingBottom: 2 }}>{tabs}</View>}
      refreshControl={refresh}
      contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: insets.bottom + 32 }}
      ListEmptyComponent={
        <EmptyState icon="interview" title="No rounds yet" text="Add one when you get an assessment link or an interview invite." action={{ label: "Add round", onPress: onAdd }} />
      }
      renderItem={({ item: r }) => {
        const o = OUTCOMES[r.outcome] ?? OUTCOMES.scheduled;
        const person = [r.interviewerName, r.interviewerRole].filter(Boolean).join(", ");
        return (
          <Pressable onPress={() => onEdit(r)} accessibilityRole="button" accessibilityHint="Opens the round to edit it" style={({ pressed }) => pressed && { opacity: 0.8 }}>
            <Card style={{ gap: 8 }}>
              <View style={{ gap: 3 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Text style={[st.strong, { flex: 1 }]} numberOfLines={1}>{r.company}</Text>
                  <Text style={{ color: ink(o.color), fontSize: 12, fontWeight: "600" }}>{o.label}</Text>
                </View>
                <Text style={st.small}>{r.role}</Text>
                <Text style={st.small}>
                  {[r.title?.trim(), roundLabel(r.roundType), when(r.at), r.difficulty && `Difficulty ${r.difficulty} of 5`].filter(Boolean).join(" · ")}
                </Text>
              </View>
              {person ? <Line label="Interviewer">{person}</Line> : null}
              {r.interviewerNotes ? <Line label="About the interviewer">{r.interviewerNotes}</Line> : null}
              {r.interviewerLinkedin ? (
                <Pressable
                  onPress={() => Linking.openURL(r.interviewerLinkedin!).catch(() => toast("Couldn't open the link.", "error"))}
                  hitSlop={8} accessibilityRole="link" style={{ alignSelf: "flex-start" }}
                >
                  <Text style={st.link}>Interviewer&apos;s LinkedIn</Text>
                </Pressable>
              ) : null}
              {r.topics.length ? <Line label="Topics">{r.topics.join(", ")}</Line> : null}
              <QuestionList questions={r.questionLog} />
              {r.performanceNotes ? <Line label="How it went">{r.performanceNotes}</Line> : null}
              {r.feedback ? <Line label="Feedback">{r.feedback}</Line> : null}
              {r.nextSteps ? <Line label="Next">{r.nextSteps}</Line> : null}
            </Card>
          </Pressable>
        );
      }}
    />
  );
}

/** Which application a new round belongs to. */
function AppPicker({ apps, onClose, onPick }: { apps: App[]; onClose: () => void; onPick: (a: App) => void }) {
  const [q, setQ] = useState("");
  const s = q.trim().toLowerCase();
  const found = apps.filter((a) => `${a.company} ${a.title}`.toLowerCase().includes(s));
  return (
    <Sheet visible onClose={onClose} title="Which application?">
      {apps.length ? (
        <View style={{ gap: 10 }}>
          <Field label="Search" value={q} onChangeText={setQ} placeholder="Company or role" autoCorrect={false} />
          <ScrollView style={{ maxHeight: 340 }} keyboardShouldPersistTaps="handled">
            {found.slice(0, 30).map((a) => <Option key={a.id} label={a.company} sub={a.title} onPress={() => onPick(a)} />)}
            {found.length > 30 ? <Muted style={{ padding: 8 }}>Search to see the other {found.length - 30}.</Muted> : null}
            {!found.length ? <Muted style={{ padding: 8 }}>No application matches. Add the application first.</Muted> : null}
          </ScrollView>
        </View>
      ) : <Muted>Add the application first, then its interview rounds.</Muted>}
    </Sheet>
  );
}

function Option({ label, sub, on, onPress }: { label: string; sub?: string; on?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!on }} style={({ pressed }) => [st.option, pressed && { backgroundColor: C.surface }]}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: C.text, fontSize: 15 }}>{label}</Text>
        {sub ? <Muted style={{ fontSize: 12 }}>{sub}</Muted> : null}
      </View>
      {on ? <Text style={{ color: C.primary, fontWeight: "700" }}>✓</Text> : null}
    </Pressable>
  );
}

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 1 }}>
      <Text style={st.small}>{label}</Text>
      <Text style={st.text}>{children}</Text>
    </View>
  );
}

const st = themed(() => ({
  headline: { color: C.text, fontSize: 18, fontWeight: "700", lineHeight: 24 },
  strong: { color: C.text, fontSize: 15, fontWeight: "600", lineHeight: 20 },
  text: { color: C.text, fontSize: 14, lineHeight: 20 },
  body: { lineHeight: 19 },
  small: { color: C.muted, fontSize: 12, lineHeight: 17 },
  link: { color: C.primary, fontSize: 13, fontWeight: "600" },
  focus: { gap: 7, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border, paddingTop: 14 },
  bullet: { width: 5, height: 5, borderRadius: 3, backgroundColor: C.muted, marginTop: 8, marginHorizontal: 4 },
  list: { backgroundColor: C.surface, borderColor: C.border, borderWidth: 1, borderRadius: 16, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 12 },
  rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
  option: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 8, borderRadius: 10 },
}));
