import * as Haptics from "expo-haptics";
import { useLayoutEffect, useState } from "react";
import { Alert, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useRoute, type RouteProp } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, errorMessage, type Application, type Round } from "../api";
import { useAuth } from "../auth";
import { BrandIcon } from "../components/BrandIcon";
import { QuestionList, RoundSheet, roundQuestions } from "../components/RoundSheet";
import { Text } from "../components/Typography";
import {
  Button, Card, Chip, DateStepper, ErrorState, Loading, Muted, SectionTitle, Sheet, StatusBadge, useToast,
} from "../components/ui";
import { useNav, type RootStackParams } from "../nav";
import { activityMeta, addDays, C, fmtDate, OUTCOMES, parseTs, relDay, roundLabel, statusMeta, STATUSES, themed } from "../theme";
import { useLoad } from "../useLoad";

/** Fields the detail endpoint returns beyond the shared Application type. */
type DetailApp = Application & {
  jobLevel?: string | null; employmentType?: string | null; companyWebsite?: string | null;
  experienceMin?: number | string | null; experienceMax?: number | string | null; resumeName?: string | null;
  recruiterLinkedin?: string | null; description?: string | null;
};

type Detail = {
  application: DetailApp;
  rounds: Round[];
  events: { from_status: string | null; to_status: string; changed_at: string }[];
  activities: { id: string; type: string; title: string; occurred_at: string }[];
};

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
  const hasApp = !!a;
  useLayoutEffect(() => {
    nav.setOptions({
      title: a?.company ?? "",
      headerRight: () =>
        hasApp ? (
          <Pressable onPress={() => nav.navigate("AddApplication", { id })} hitSlop={10} accessibilityRole="button" accessibilityLabel="Edit application">
            <Text style={{ color: C.primary, fontWeight: "600" }}>Edit</Text>
          </Pressable>
        ) : null,
    });
  }, [nav, a?.company, hasApp, id]);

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
  ].sort((x, y) => +parseTs(y.at) - +parseTs(x.at));

  const facts: [string, string | null][] = [
    ["Source", a.portalName],
    ["Role", [a.roleCategory, a.jobLevel, a.employmentType].filter(Boolean).join(" · ") || null],
    ["Location", [a.location, a.workMode].filter(Boolean).join(" · ") || null],
    ["Applied", a.dateApplied ? fmtDate(a.dateApplied, true) : null],
    ["Salary", a.salaryMinLpa || a.salaryMaxLpa ? `${a.salaryMinLpa ?? "?"}–${a.salaryMaxLpa ?? "?"} LPA` : null],
    ["Experience", a.experienceMin != null || a.experienceMax != null ? `${a.experienceMin ?? "?"}–${a.experienceMax ?? "?"} yrs` : null],
    ["Resume sent", a.resumeName ?? null],
    ["Recruiter", [a.recruiterName, a.recruiterEmail].filter(Boolean).join(" · ") || null],
  ];
  const open = (url: string) => Linking.openURL(url).catch(() => toast("Couldn't open the link.", "error"));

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
          {a.jobUrl ? <Button title="Open job posting" icon="job-link" variant="outline" onPress={() => open(a.jobUrl!)} /> : null}
          <Button title="Add offer or ask" icon="salary" variant="outline" onPress={() => nav.navigate("SalaryStep", { applicationId: id })} />
          {a.companyWebsite || a.recruiterLinkedin ? (
            <View style={{ flexDirection: "row", gap: 10 }}>
              {a.companyWebsite ? <Button title="Company site" icon="globe" variant="outline" small style={{ flex: 1 }} onPress={() => open(a.companyWebsite!)} /> : null}
              {a.recruiterLinkedin ? <Button title="Recruiter" icon="profile" variant="outline" small style={{ flex: 1 }} onPress={() => open(a.recruiterLinkedin!)} /> : null}
            </View>
          ) : null}
        </Card>

        {a.description ? (
          <>
            <SectionTitle>Job description</SectionTitle>
            <Card><Text style={{ color: C.text, fontSize: 13, lineHeight: 19 }}>{a.description}</Text></Card>
          </>
        ) : null}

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
                    {roundLabel(r.round_type)} · {r.scheduled_at ? parseTs(r.scheduled_at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "Not scheduled"}
                    {r.difficulty ? " · " : ""}
                    {r.difficulty ? <Text style={{ color: C.warn, fontSize: 12 }}>{"★".repeat(r.difficulty)}</Text> : null}
                    {r.difficulty ? <Text style={{ color: C.faint, fontSize: 12 }}>{"★".repeat(5 - r.difficulty)}</Text> : null}
                  </Muted>
                  {r.topics.length ? (
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                      {r.topics.map((t) => <Text key={t} style={st.tag}>{t}</Text>)}
                    </View>
                  ) : null}
                  {r.interviewer_name || r.interviewer_role ? (
                    <RoundNote label="Interviewer">{[r.interviewer_name, r.interviewer_role].filter(Boolean).join(", ")}</RoundNote>
                  ) : null}
                  {r.interviewer_notes ? <RoundNote label="About the interviewer">{r.interviewer_notes}</RoundNote> : null}
                  <QuestionList questions={roundQuestions(r)} />
                  {r.performance_notes ? <RoundNote label="How it went">{r.performance_notes}</RoundNote> : null}
                  {r.feedback ? <RoundNote label="Feedback">{r.feedback}</RoundNote> : null}
                  {r.next_steps ? <RoundNote label="Next">{r.next_steps}</RoundNote> : null}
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
        topicSuggestions={me?.track.skills ?? []}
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

function RoundNote({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Text style={{ color: C.text, fontSize: 13, lineHeight: 18 }}>
      <Text style={{ color: C.muted, fontSize: 12 }}>{label}: </Text>
      {children}
    </Text>
  );
}

const st = themed(() => ({
  logo: { width: 54, height: 54, borderRadius: 16, backgroundColor: C.surface2, alignItems: "center", justifyContent: "center" },
  action: { backgroundColor: C.surface, borderColor: C.border, borderWidth: 1, borderRadius: 14, padding: 12, gap: 6 },
  tag: { color: C.text, backgroundColor: C.surface2, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, fontSize: 12, overflow: "hidden" },
  num: { color: C.text, backgroundColor: C.surface2, width: 24, height: 24, borderRadius: 12, textAlign: "center", lineHeight: 24, fontSize: 12, overflow: "hidden" },
  outcome: { fontSize: 11, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, overflow: "hidden" },
  option: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14, paddingHorizontal: 8, borderRadius: 10 },
  link: { color: C.primary, fontSize: 13, fontWeight: "600" },
}));
