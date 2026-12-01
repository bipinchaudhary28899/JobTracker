import * as Haptics from "expo-haptics";
import { useLayoutEffect, useState } from "react";
import { Alert, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useRoute, type RouteProp } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, errorMessage, type Application, type Round } from "../api";
import { useAuth } from "../auth";
import { BrandIcon } from "../components/BrandIcon";
import { Text } from "../components/Typography";
import {
  Button, Card, Chip, DateStepper, ErrorState, Field, Loading, Muted, SectionTitle, Sheet, StatusBadge, useToast,
} from "../components/ui";
import { useNav, type RootStackParams } from "../nav";
import { activityMeta, addDays, C, fmtDate, OUTCOMES, relDay, roundLabel, statusMeta, STATUSES } from "../theme";
import { useLoad } from "../useLoad";

type Detail = {
  application: Application;
  rounds: Round[];
  events: { from_status: string | null; to_status: string; changed_at: string }[];
  activities: { id: string; type: string; title: string; occurred_at: string }[];
};

const pad = (n: number) => String(n).padStart(2, "0");
/** ISO instant → "YYYY-MM-DDTHH:MM" in device local time (what the API expects back). */
const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const TIMES = ["09:30", "11:00", "14:00", "16:00", "18:00"];

export function ApplicationDetailScreen() {
  const { id } = useRoute<RouteProp<RootStackParams, "ApplicationDetail">>().params;
  const nav = useNav();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { me } = useAuth();
  const today = me?.user.today ?? new Date().toISOString().slice(0, 10);
  const { data: d, setData, error, reload, refreshing, onRefresh } = useLoad(() => api<Detail>(`/applications/${id}`), "Couldn't load this application.");
  const [sheet, setSheet] = useState<null | "status" | "followup" | "round">(null);
  const [roundEdit, setRoundEdit] = useState<Round | null>(null);
  const [busy, setBusy] = useState(false);

  const a = d?.application;
  useLayoutEffect(() => {
    nav.setOptions({ title: a?.company ?? "" });
  }, [nav, a?.company]);

  if (!d && error) return <ErrorState message={error} onRetry={reload} />;
  if (!d || !a) return <Loading />;

  const setStatus = async (status: string) => {
    setSheet(null);
    if (status === a.status) return;
    setData({ ...d, application: { ...a, status } });
    try {
      await api(`/applications/${id}`, { method: "PATCH", body: { status } });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      toast(`Moved to ${statusMeta(status).label}`);
      reload();
    } catch (e) {
      setData(d);
      toast(errorMessage(e, "Couldn't update the status."), "error");
    }
  };

  const setFollowUp = async (date: string | null) => {
    setBusy(true);
    try {
      await api(`/applications/${id}`, { method: "PATCH", body: { nextFollowUp: date } });
      setSheet(null);
      toast(date ? `Follow-up set for ${relDay(date, today)}` : "Follow-up cleared");
      reload();
    } catch (e) {
      toast(errorMessage(e, "Couldn't save the follow-up date."), "error");
    } finally {
      setBusy(false);
    }
  };

  const remove = () =>
    Alert.alert("Delete application?", `${a.company} — ${a.title} and its interview rounds will be removed. This can't be undone.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete", style: "destructive",
        onPress: async () => {
          try {
            await api(`/applications/${id}`, { method: "DELETE" });
            toast(`Deleted ${a.company}`);
            nav.goBack();
          } catch (e) {
            toast(errorMessage(e, "Couldn't delete it."), "error");
          }
        },
      },
    ]);

  const timeline = [
    ...d.events.map((e) => ({ at: e.changed_at, label: `Moved to ${statusMeta(e.to_status).label}`, color: statusMeta(e.to_status).color })),
    ...d.activities.map((x) => ({ at: x.occurred_at, label: x.title, color: activityMeta(x.type).color })),
  ].sort((x, y) => +new Date(y.at) - +new Date(x.at));

  const facts: [string, string | null][] = [
    ["Source", a.portalName],
    ["Location", [a.location, a.workMode].filter(Boolean).join(" · ") || null],
    ["Applied", a.dateApplied ? fmtDate(a.dateApplied, true) : null],
    ["Salary", a.salaryMinLpa || a.salaryMaxLpa ? `${a.salaryMinLpa ?? "?"}–${a.salaryMaxLpa ?? "?"} LPA` : null],
    ["Recruiter", [a.recruiterName, a.recruiterEmail].filter(Boolean).join(" · ") || null],
  ];

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.primary} colors={[C.primaryText]} progressBackgroundColor={C.primary} onRefresh={onRefresh} />}
      >
        <View style={{ flexDirection: "row", gap: 14, alignItems: "center" }}>
          <View style={st.logo}><Text style={{ color: C.text, fontWeight: "700", fontSize: 20 }}>{a.company[0]?.toUpperCase()}</Text></View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: C.text, fontSize: 22, fontWeight: "700" }} numberOfLines={2}>{a.company}</Text>
            <Muted style={{ fontSize: 14 }}>{a.title}</Muted>
          </View>
        </View>

        <View style={{ flexDirection: "row", gap: 10 }}>
          <Pressable onPress={() => setSheet("status")} style={({ pressed }) => [st.action, { flex: 1.4 }, pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityLabel="Change status">
            <Muted style={{ fontSize: 11 }}>Status</Muted>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <StatusBadge status={a.status} />
              <BrandIcon name="chevron" size={16} color={C.muted} dot="transparent" />
            </View>
          </Pressable>
          <Pressable onPress={() => setSheet("followup")} style={({ pressed }) => [st.action, { flex: 1 }, pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityLabel="Set follow-up date">
            <Muted style={{ fontSize: 11 }}>Follow up</Muted>
            <Text style={{ color: a.nextFollowUp && a.nextFollowUp < today ? C.danger : C.text, fontWeight: "600" }}>
              {a.nextFollowUp ? relDay(a.nextFollowUp, today) : "Set date"}
            </Text>
          </Pressable>
        </View>

        <Card style={{ gap: 12 }}>
          {facts.map(([k, v]) => (
            <View key={k} style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
              <Muted>{k}</Muted>
              <Text style={{ color: v ? C.text : C.faint, flexShrink: 1, textAlign: "right" }}>{v ?? "—"}</Text>
            </View>
          ))}
          {a.techStack.length ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {a.techStack.map((t) => <Text key={t} style={st.tag}>{t}</Text>)}
            </View>
          ) : null}
          {a.notes ? <Muted style={{ lineHeight: 19 }}>{a.notes}</Muted> : null}
          {a.jobUrl ? <Button title="Open job posting" icon="job-link" variant="outline" onPress={() => Linking.openURL(a.jobUrl!).catch(() => toast("Couldn't open the link.", "error"))} /> : null}
        </Card>

        <SectionTitle right={<Pressable onPress={() => { setRoundEdit(null); setSheet("round"); }} hitSlop={8}><Text style={st.link}>+ Add round</Text></Pressable>}>
          Interview rounds{d.rounds.length ? ` (${d.rounds.length})` : ""}
        </SectionTitle>
        {d.rounds.length ? (
          d.rounds.map((r, i) => {
            const o = OUTCOMES[r.outcome] ?? OUTCOMES.scheduled;
            return (
              <Pressable key={r.id} onPress={() => { setRoundEdit(r); setSheet("round"); }} style={({ pressed }) => [pressed && { opacity: 0.8 }]}>
                <Card style={{ gap: 6 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Text style={st.num}>{i + 1}</Text>
                    <Text style={{ color: C.text, fontWeight: "600", flex: 1 }}>{r.title || roundLabel(r.round_type)}</Text>
                    <Text style={[st.outcome, { color: o.color, backgroundColor: o.color + "22" }]}>{o.label}</Text>
                  </View>
                  <Muted style={{ fontSize: 12 }}>
                    {roundLabel(r.round_type)} · {r.scheduled_at ? new Date(r.scheduled_at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "Not scheduled"}
                    {r.difficulty ? ` · ${"★".repeat(r.difficulty)}` : ""}
                  </Muted>
                  {r.topics.length ? <Muted style={{ fontSize: 12 }}>Topics: {r.topics.join(", ")}</Muted> : null}
                  {r.questions ? <Text style={{ color: C.text, fontSize: 13 }}>{r.questions}</Text> : null}
                  {r.feedback ? <Muted style={{ fontSize: 12 }}>Feedback: {r.feedback}</Muted> : null}
                </Card>
              </Pressable>
            );
          })
        ) : (
          <Card><Muted>No rounds yet. Add one when an interview or assessment is scheduled, and you'll get a reminder.</Muted></Card>
        )}

        <SectionTitle>Timeline</SectionTitle>
        <Card style={{ gap: 12 }}>
          {timeline.length ? timeline.map((t, i) => (
            <View key={i} style={{ flexDirection: "row", gap: 10 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 6, backgroundColor: t.color }} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: C.text }}>{t.label}</Text>
                <Muted style={{ fontSize: 12 }}>{fmtDate(t.at, true)}</Muted>
              </View>
            </View>
          )) : <Muted>No history yet.</Muted>}
        </Card>

        <Button title="Delete application" icon="trash" variant="dangerOutline" onPress={remove} style={{ marginTop: 8 }} />
      </ScrollView>

      <Sheet visible={sheet === "status"} onClose={() => setSheet(null)} title="Move to">
        <ScrollView style={{ maxHeight: 440 }}>
          {STATUSES.map((s) => (
            <Pressable key={s.key} onPress={() => setStatus(s.key)} style={({ pressed }) => [st.option, pressed && { backgroundColor: C.surface }]}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: s.color }} />
              <Text style={{ color: C.text, flex: 1, fontSize: 15 }}>{s.label}</Text>
              {a.status === s.key ? <Text style={{ color: C.primary, fontWeight: "700" }}>✓</Text> : null}
            </Pressable>
          ))}
        </ScrollView>
      </Sheet>

      {sheet === "followup" ? <FollowUpSheet
        visible
        onClose={() => setSheet(null)}
        today={today}
        initial={a.nextFollowUp}
        busy={busy}
        onSave={setFollowUp}
      /> : null}

      {sheet === "round" ? <RoundSheet
        key={roundEdit?.id ?? "new"}
        visible
        onClose={() => setSheet(null)}
        applicationId={id}
        round={roundEdit}
        roundTypes={me?.track.rounds ?? []}
        today={today}
        onSaved={(msg) => { setSheet(null); toast(msg); reload(); }}
      /> : null}
    </View>
  );
}

function FollowUpSheet({
  visible, onClose, today, initial, busy, onSave,
}: { visible: boolean; onClose: () => void; today: string; initial: string | null; busy: boolean; onSave: (d: string | null) => void }) {
  const [date, setDate] = useState(initial ?? addDays(today, 7));
  return (
    <Sheet visible={visible} onClose={onClose} title="Follow up on">
      <View style={{ gap: 14 }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {[1, 3, 7, 14].map((n) => (
            <Chip key={n} label={n === 1 ? "Tomorrow" : `In ${n} days`} active={date === addDays(today, n)} onPress={() => setDate(addDays(today, n))} />
          ))}
        </View>
        <DateStepper value={date} onChange={setDate} today={today} max={addDays(today, 365)} quick={[]} />
        <Button title="Save follow-up" loading={busy} onPress={() => onSave(date)} />
        {initial ? <Button title="Clear follow-up" variant="ghost" onPress={() => onSave(null)} /> : null}
      </View>
    </Sheet>
  );
}

function RoundSheet({
  visible, onClose, applicationId, round, roundTypes, today, onSaved,
}: {
  visible: boolean; onClose: () => void; applicationId: string; round: Round | null; roundTypes: string[]; today: string;
  onSaved: (msg: string) => void;
}) {
  const toast = useToast();
  const [type, setType] = useState(round?.round_type ?? roundTypes[0] ?? "recruiter_screen");
  const [date, setDate] = useState(round?.scheduled_at ? toLocalInput(round.scheduled_at).slice(0, 10) : addDays(today, 2));
  const [time, setTime] = useState(round?.scheduled_at ? toLocalInput(round.scheduled_at).slice(11) : "11:00");
  const [outcome, setOutcome] = useState(round?.outcome ?? "scheduled");
  const [notes, setNotes] = useState(round?.performance_notes ?? "");
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!/^\d{2}:\d{2}$/.test(time)) { toast("Enter a time like 14:30.", "error"); return; }
    setBusy(true);
    const body = {
      applicationId,
      roundType: type,
      title: round?.title ?? undefined,
      scheduledAt: `${date}T${time}`,
      outcome,
      difficulty: round?.difficulty ?? undefined,
      topics: (round?.topics ?? []).join(","),
      questions: round?.questions ?? undefined,
      performanceNotes: notes.trim() || undefined,
      feedback: round?.feedback ?? undefined,
      nextSteps: round?.next_steps ?? undefined,
    };
    try {
      if (round) await api(`/rounds/${round.id}`, { method: "PATCH", body });
      else await api(`/applications/${applicationId}/rounds`, { method: "POST", body });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onSaved(round ? "Round updated" : `${roundLabel(type)} added`);
    } catch (e) {
      toast(errorMessage(e, "Couldn't save the round."), "error");
    } finally {
      setBusy(false);
    }
  };

  const del = () =>
    round && Alert.alert("Delete this round?", "This can't be undone.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete", style: "destructive",
        onPress: async () => {
          try { await api(`/rounds/${round.id}`, { method: "DELETE" }); onSaved("Round deleted"); }
          catch (e) { toast(errorMessage(e, "Couldn't delete the round."), "error"); }
        },
      },
    ]);

  return (
    <Sheet visible={visible} onClose={onClose} title={round ? "Edit round" : "Add interview round"}>
      <ScrollView style={{ maxHeight: 560 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 14 }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {roundTypes.map((k) => <Chip key={k} label={roundLabel(k)} active={type === k} onPress={() => setType(k)} />)}
        </View>
        <DateStepper value={date} onChange={setDate} today={today} max={addDays(today, 365)} quick={[0, 1, 2, 7]} />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          {TIMES.map((t) => <Chip key={t} label={t} active={time === t} onPress={() => setTime(t)} />)}
        </View>
        <Field label="Time (24h)" value={time} onChangeText={setTime} keyboardType="numbers-and-punctuation" placeholder="14:30" maxLength={5} />
        <View style={{ gap: 8 }}>
          <Muted>Result</Muted>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {Object.entries(OUTCOMES).map(([k, o]) => <Chip key={k} label={o.label} color={o.color} active={outcome === k} onPress={() => setOutcome(k)} />)}
          </View>
        </View>
        <Field label="Notes (optional)" value={notes} onChangeText={setNotes} multiline placeholder="How did it go? What did they ask?" />
        <Button title={round ? "Save round" : "Add round"} loading={busy} onPress={save} />
        {round ? <Button title="Delete round" variant="ghost" onPress={del} /> : null}
      </ScrollView>
    </Sheet>
  );
}

const st = StyleSheet.create({
  logo: { width: 54, height: 54, borderRadius: 16, backgroundColor: C.surface2, alignItems: "center", justifyContent: "center" },
  action: { backgroundColor: C.surface, borderColor: C.border, borderWidth: 1, borderRadius: 14, padding: 12, gap: 6 },
  tag: { color: C.text, backgroundColor: C.surface2, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, fontSize: 12, overflow: "hidden" },
  num: { color: C.text, backgroundColor: C.surface2, width: 24, height: 24, borderRadius: 12, textAlign: "center", lineHeight: 24, fontSize: 12, overflow: "hidden" },
  outcome: { fontSize: 11, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, overflow: "hidden" },
  option: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14, paddingHorizontal: 8, borderRadius: 10 },
  link: { color: C.primary, fontSize: 13, fontWeight: "600" },
});
