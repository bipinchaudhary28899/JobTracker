// Daily tasks: the habits that move a search along, with a count for each day, a streak and the last 7 days
// (the web app's src/components/daily-tasks-view.tsx on a phone).
import * as Haptics from "expo-haptics";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, errorMessage } from "../api";
import { BrandIcon } from "../components/BrandIcon";
import { Text } from "../components/Typography";
import { Button, Card, Chip, DateStepper, EmptyState, ErrorBox, ErrorState, Field, IconButton, Loading, Muted, Sheet, useToast } from "../components/ui";
import { TASK_CADENCES, cadenceLabel, targetText, type DailyTask, type TaskCadence, type TasksPage } from "../daily-tasks";
import { useNav } from "../nav";
import { C, fmtDate, themed } from "../theme";
import { useLoad } from "../useLoad";

type Payload = TasksPage & { day: string };
const isTick = (t: DailyTask) => t.target === 1 && !t.unit;

export function DailyTasksScreen() {
  const nav = useNav();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  /** null follows the student's today, also past midnight. */
  const [day, setDay] = useState<string | null>(null);
  const [editing, setEditing] = useState<DailyTask | "new" | null>(null);
  const [noting, setNoting] = useState<DailyTask | null>(null);
  const [finished, setFinished] = useState(false);
  const wanted = useRef(day);
  wanted.current = day;
  const { data, setData, error, reload, refreshing, onRefresh } = useLoad(async () => {
    // If the day changed while a request was in flight, fetch again for the day now shown.
    for (;;) {
      const d = wanted.current;
      const r = await api<Payload>(`/tasks${d ? `?day=${d}` : ""}`);
      if (d === wanted.current) return r;
    }
  }, "Couldn't load your tasks.");

  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    reload();
  }, [day, reload]);

  const loaded = !!data;
  useLayoutEffect(() => {
    nav.setOptions({ headerRight: loaded ? () => <IconButton icon="plus" label="Add task" onPress={() => setEditing("new")} /> : undefined });
  }, [nav, loaded]);

  // Saves go out one at a time, in the order they were tapped, so the last tap is what's kept.
  const queue = useRef(Promise.resolve());
  const waiting = useRef(0);
  const log = (t: DailyTask, to: number, note?: string) => {
    if (!data) return;
    const on = data.day;
    const count = Math.max(0, Math.min(1000, to));
    const change = count - t.dayCount;
    if (t.progress < t.target && t.progress + change >= t.target) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    else Haptics.selectionAsync().catch(() => {});
    setData((d) => d && {
      ...d,
      tasks: d.tasks.map((x) => (x.id !== t.id ? x : {
        ...x, dayCount: count, progress: x.progress + change, dayNote: note === undefined ? x.dayNote : note.trim() || null,
        week: x.week.map((w) => (w.day === on ? { ...w, count } : w)),
      })),
    });
    waiting.current++;
    queue.current = queue.current.then(async () => {
      try {
        await api(`/tasks/${t.id}/log`, { method: "PUT", body: { day: on, count, note } });
      } catch (e) {
        toast(errorMessage(e, "That didn't save."), "error");
      } finally {
        if (--waiting.current === 0) await reload();
      }
    });
  };

  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />;
  const isToday = data.day === data.today;
  const switching = day !== null && day !== data.day;
  const dated = data.tasks.filter((t) => t.cadence !== "once");
  const met = dated.filter((t) => t.progress >= t.target).length;

  return (
    <>
      <ScrollView
        style={{ flex: 1, backgroundColor: C.bg }}
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 32 }}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.primary} colors={[C.primaryText]} progressBackgroundColor={C.primary} onRefresh={onRefresh} />}
      >
        <Muted>Small things, every day. Tick them off as you go and keep your streak alive.</Muted>
        <DateStepper value={day ?? data.today} onChange={(d) => setDay(d >= data.today ? null : d)} today={data.today} quick={[]} />
        {!isToday ? <Button small variant="outline" title="Back to today" onPress={() => setDay(null)} style={{ alignSelf: "flex-start" }} /> : null}
        {dated.length ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View style={[st.track, { flex: 1 }]}><View style={[st.fill, { width: `${(met / dated.length) * 100}%` }]} /></View>
            <Muted style={st.tab}>{met} of {dated.length} done</Muted>
          </View>
        ) : null}

        <View style={{ gap: 10, opacity: switching ? 0.5 : 1 }} pointerEvents={switching ? "none" : "auto"}>
          {data.tasks.map((t) => <TaskCard key={t.id} task={t} onLog={(n) => log(t, n)} onNote={() => setNoting(t)} onEdit={() => setEditing(t)} />)}
        </View>
        {!data.tasks.length ? (
          <EmptyState icon="streak" title="No tasks yet" text="Add the habits you want to keep: apply to 3 jobs, message a recruiter, comment on 5 posts in your field."
            action={{ label: "Add your first task", onPress: () => setEditing("new") }} />
        ) : null}

        {data.doneOnce.length ? (
          <Card style={{ gap: 10 }}>
            <Pressable onPress={() => setFinished(!finished)} accessibilityRole="button" accessibilityState={{ expanded: finished }} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Text style={[st.title, { flex: 1, fontSize: 14 }]}>Finished one-off tasks ({data.doneOnce.length})</Text>
              <View style={{ transform: [{ rotate: finished ? "270deg" : "90deg" }] }}><BrandIcon name="chevron" size={18} color={C.muted} dot="transparent" /></View>
            </Pressable>
            {finished ? data.doneOnce.map((d) => <Muted key={d.id}>{d.title} · {fmtDate(d.doneOn)}</Muted>) : null}
          </Card>
        ) : null}
      </ScrollView>

      <Sheet visible={!!editing} onClose={() => setEditing(null)} title={editing === "new" ? "Add task" : "Edit task"}>
        {editing ? (
          <TaskForm task={editing === "new" ? null : editing} first={editing !== "new" && data.tasks[0]?.id === editing.id} last={editing !== "new" && data.tasks[data.tasks.length - 1]?.id === editing.id}
            onSaved={reload} onDone={() => setEditing(null)} />
        ) : null}
      </Sheet>
      <Sheet visible={!!noting} onClose={() => setNoting(null)} title={noting?.title}>
        {noting ? <NoteForm task={noting} onSave={(note) => { log(data.tasks.find((t) => t.id === noting.id) ?? noting, (data.tasks.find((t) => t.id === noting.id) ?? noting).dayCount, note); setNoting(null); }} /> : null}
      </Sheet>
    </>
  );
}

function TaskCard({ task: t, onLog, onNote, onEdit }: { task: DailyTask; onLog: (n: number) => void; onNote: () => void; onEdit: () => void }) {
  const done = t.progress >= t.target;
  const tick = isTick(t);
  return (
    <View style={[st.card, done && { borderColor: C.primary }]}>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <Pressable
          onPress={tick ? () => onLog(t.dayCount ? 0 : 1) : undefined}
          disabled={!tick}
          hitSlop={12}
          accessibilityRole={tick ? "checkbox" : "text"}
          accessibilityState={tick ? { checked: done } : undefined}
          accessibilityLabel={tick ? t.title : `${t.progress} of ${t.target}`}
          style={[st.box, tick && { borderWidth: 1.5, borderColor: C.muted, backgroundColor: "transparent" }, done && { backgroundColor: C.primary, borderColor: C.primary }]}
        >
          {done ? <Text style={{ color: C.primaryText, fontSize: 15, fontWeight: "700", lineHeight: 19 }}>✓</Text> : tick ? null : <Text style={[st.tab, { color: C.muted, fontSize: 12, fontWeight: "700" }]}>{Math.min(99, t.progress)}</Text>}
        </Pressable>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={[st.title, done && { color: C.muted }]}>{t.title}</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 10 }}>
            <Muted style={{ fontSize: 12 }}>{targetText(t)}</Muted>
            {t.streak > 1 ? <Text style={{ color: C.warn, fontSize: 12, fontWeight: "600" }}>{t.streak} days in a row</Text> : null}
          </View>
          {t.details ? <Muted style={{ lineHeight: 18 }}>{t.details}</Muted> : null}
        </View>
      </View>

      {!tick ? (
        <View style={{ gap: 6 }}>
          <View style={st.track}><View style={[st.fill, { width: `${Math.min(100, (t.progress / t.target) * 100)}%` }]} /></View>
          <Muted style={[st.tab, { fontSize: 12 }]}>{t.progress}/{t.target}{t.unit ? ` ${t.unit}` : ""}{t.cadence === "weekly" ? " this week" : ""}</Muted>
        </View>
      ) : null}
      {t.cadence === "daily" && t.week.length ? (
        <View style={{ flexDirection: "row", gap: 5 }} accessible accessibilityLabel={`Last 7 days: done on ${t.week.filter((w) => w.count >= t.target).length}`}>
          {t.week.map((w) => <View key={w.day} style={[st.day, w.count > 0 && { backgroundColor: C.primary, opacity: w.count >= t.target ? 1 : 0.4 }]} />)}
        </View>
      ) : null}
      {t.dayNote ? <Pressable onPress={onNote} accessibilityRole="button" accessibilityLabel={`Note: ${t.dayNote}`} style={st.note}><Muted style={{ lineHeight: 18 }}>{t.dayNote}</Muted></Pressable> : null}

      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
        {!tick ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Step label="One less" text="−" disabled={!t.dayCount} onPress={() => onLog(t.dayCount - 1)} />
            <Text style={[st.tab, { color: C.text, fontSize: 16, fontWeight: "700", minWidth: 34, textAlign: "center" }]}>{t.dayCount}</Text>
            <Step label="One more" text="+" onPress={() => onLog(t.dayCount + 1)} />
          </View>
        ) : null}
        {!tick && !done ? <Button small variant="ghost" title="All done" onPress={() => onLog(t.dayCount + t.target - t.progress)} /> : null}
        <View style={{ flexDirection: "row", marginLeft: "auto" }}>
          <Button small variant="ghost" title={t.dayNote ? "Edit note" : "Add note"} onPress={onNote} />
          <Button small variant="ghost" title="Edit" onPress={onEdit} />
        </View>
      </View>
    </View>
  );
}

function Step({ label, text, disabled, onPress }: { label: string; text: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [st.step, disabled && { opacity: 0.35 }, pressed && { backgroundColor: C.surface2 }]}>
      <Text style={{ color: C.text, fontSize: 20, lineHeight: 24 }}>{text}</Text>
    </Pressable>
  );
}

function NoteForm({ task: t, onSave }: { task: DailyTask; onSave: (note: string) => void }) {
  const [note, setNote] = useState(t.dayNote ?? "");
  return (
    <View style={{ gap: 14, flexShrink: 1 }}>
      <Field label="Note for this day" value={note} onChangeText={setNote} multiline maxLength={2000} autoFocus placeholder="What you did, who you reached, links" />
      <Button title="Save note" disabled={note.trim() === (t.dayNote ?? "")} onPress={() => onSave(note)} />
    </View>
  );
}

function TaskForm({ task: t, first, last, onSaved, onDone }: { task: DailyTask | null; first: boolean; last: boolean; onSaved: () => Promise<void>; onDone: () => void }) {
  const toast = useToast();
  const [v, setV] = useState({ title: t?.title ?? "", details: t?.details ?? "", target: String(t?.target ?? 1), unit: t?.unit ?? "", cadence: (t?.cadence ?? "daily") as TaskCadence });
  const set = (part: Partial<typeof v>) => setV((s) => ({ ...s, ...part }));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const send = async (call: () => Promise<unknown>, done: string | null) => {
    setBusy(true);
    setProblem("");
    try {
      await call();
      await onSaved();
      if (done) { onDone(); toast(done); }
    } catch (e) {
      setProblem(errorMessage(e, "That didn't save. Try again."));
    } finally {
      setBusy(false);
    }
  };
  const remove = () => t && Alert.alert(`Remove "${t.title}" from your list?`, "Its history is kept.", [
    { text: "Cancel", style: "cancel" },
    { text: "Remove", style: "destructive", onPress: () => send(() => api(`/tasks/${t.id}`, { method: "DELETE" }), "Task removed") },
  ]);
  const move = (to: "up" | "down") => t && send(() => api(`/tasks/${t.id}`, { method: "PATCH", body: { move: to } }), null);
  return (
    <>
      <ScrollView style={{ maxHeight: 600 }} contentContainerStyle={{ gap: 14, paddingBottom: 14 }} keyboardShouldPersistTaps="handled">
        <Field label="Task" value={v.title} onChangeText={(title) => set({ title })} maxLength={120} autoFocus={!t} placeholder="e.g. Comment on HR posts" />
        <View style={{ gap: 8 }}>
          <Muted>How often</Muted>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {TASK_CADENCES.map((c) => <Chip key={c.key} label={c.label} active={v.cadence === c.key} onPress={() => set({ cadence: c.key })} />)}
          </View>
        </View>
        <View style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ width: 92 }}><Field label="Target" value={v.target} onChangeText={(target) => set({ target })} keyboardType="number-pad" maxLength={3} /></View>
          <View style={{ flex: 1 }}><Field label="Of what (optional)" value={v.unit} onChangeText={(unit) => set({ unit })} maxLength={40} autoCapitalize="none" placeholder="e.g. comments, invites" /></View>
        </View>
        <Muted style={{ fontSize: 12, lineHeight: 17 }}>
          {v.cadence === "once" ? "A one-off: it leaves the list once done." : `${cadenceLabel(v.cadence)}: ${targetText({ target: Number(v.target) || 1, unit: v.unit.trim() || null, cadence: v.cadence })}.`}
          {" "}Leave “Of what” empty with a target of 1 for a simple tick box.
        </Muted>
        <Field label="Details (optional)" value={v.details} onChangeText={(details) => set({ details })} multiline maxLength={1000} placeholder="Why it matters, or how to do it" />
        {t ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <Button small variant="outline" title="Move up" disabled={busy || first} onPress={() => move("up")} />
            <Button small variant="outline" title="Move down" disabled={busy || last} onPress={() => move("down")} />
            <Button small variant="dangerOutline" title="Remove" disabled={busy} onPress={remove} />
          </View>
        ) : null}
      </ScrollView>
      {problem ? <View style={{ marginBottom: 12 }}><ErrorBox message={problem} /></View> : null}
      <Button title={t ? "Save" : "Add task"} loading={busy} disabled={!v.title.trim()}
        onPress={() => send(() => api(t ? `/tasks/${t.id}` : "/tasks", { method: t ? "PATCH" : "POST", body: v }), t ? "Task saved" : "Task added")} />
    </>
  );
}

const st = themed(() => ({
  tab: { fontVariant: ["tabular-nums"] },
  card: { backgroundColor: C.surface, borderColor: C.border, borderWidth: 1, borderRadius: 16, padding: 14, gap: 12 },
  title: { color: C.text, fontSize: 15, fontWeight: "600", lineHeight: 21 },
  box: { width: 28, height: 28, borderRadius: 8, backgroundColor: C.surface2, alignItems: "center", justifyContent: "center" },
  track: { height: 6, borderRadius: 3, backgroundColor: C.surface2, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 3, backgroundColor: C.primary },
  day: { width: 22, height: 6, borderRadius: 3, backgroundColor: C.surface2 },
  note: { backgroundColor: C.surface2, borderRadius: 10, padding: 10 },
  step: { width: 40, height: 40, borderRadius: 12, borderWidth: 1, borderColor: C.inputBorder, alignItems: "center", justifyContent: "center" },
}));
