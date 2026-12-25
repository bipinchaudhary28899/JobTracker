import * as Haptics from "expo-haptics";
import { useEffect, useRef, useState } from "react";
import { Alert, Pressable, ScrollView, View } from "react-native";
import { api, ApiError, errorMessage, type AskedQuestion, type QuestionResult, type Round } from "../api";
import { addDays, C, ink, OUTCOMES, parseTs, roundLabel, themed } from "../theme";
import { Text } from "./Typography";
import { Button, Chip, DateStepper, Field, Muted, Sheet, Toggle, useToast } from "./ui";

const pad = (n: number) => String(n).padStart(2, "0");
/** ISO instant → "YYYY-MM-DDTHH:MM" in device local time (what the API expects back). */
const toLocalInput = (iso: string) => {
  const d = parseTs(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const TIMES = ["09:30", "11:00", "14:00", "16:00", "18:00"];

/** Adds or edits an interview round of one application. */
export function RoundSheet({
  visible, onClose, applicationId, round, roundTypes, topicSuggestions, today, subtitle, onSaved,
}: {
  visible: boolean; subtitle?: string; onClose: () => void; applicationId: string; round: Round | null; roundTypes: string[];
  topicSuggestions: string[]; today: string; onSaved: (msg: string) => void;
}) {
  const toast = useToast();
  const types = round && !roundTypes.includes(round.round_type) ? [...roundTypes, round.round_type] : roundTypes;
  const [type, setType] = useState(round?.round_type ?? roundTypes[0] ?? "recruiter_screen");
  const [label, setLabel] = useState(round?.title ?? "");
  const [scheduled, setScheduled] = useState(round ? !!round.scheduled_at : true);
  const [date, setDate] = useState(round?.scheduled_at ? toLocalInput(round.scheduled_at).slice(0, 10) : addDays(today, 2));
  const [time, setTime] = useState(round?.scheduled_at ? toLocalInput(round.scheduled_at).slice(11) : "11:00");
  const [outcome, setOutcome] = useState(round?.outcome ?? "scheduled");
  const [difficulty, setDifficulty] = useState(round?.difficulty ?? 0);
  const [topics, setTopics] = useState<string[]>(round?.topics ?? []);
  const [topicDraft, setTopicDraft] = useState("");
  const [questions, setQuestions] = useState<AskedQuestion[]>(() => (round ? roundQuestions(round) : []));
  const [person, setPerson] = useState({
    interviewerName: round?.interviewer_name ?? "", interviewerRole: round?.interviewer_role ?? "",
    interviewerLinkedin: round?.interviewer_linkedin ?? "", interviewerNotes: round?.interviewer_notes ?? "",
  });
  const [notes, setNotes] = useState(round?.performance_notes ?? "");
  const [feedback, setFeedback] = useState(round?.feedback ?? "");
  const [nextSteps, setNextSteps] = useState(round?.next_steps ?? "");
  const [fe, setFe] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);

  const addTopics = (raw: string) => {
    const next = [...topics];
    for (const x of raw.split(",").map((y) => y.trim()).filter(Boolean))
      if (!next.some((v) => v.toLowerCase() === x.toLowerCase())) next.push(x);
    setTopics(next);
    setTopicDraft("");
  };
  const q = topicDraft.trim().toLowerCase();
  const topicMatches = topicSuggestions
    .filter((t) => !topics.some((v) => v.toLowerCase() === t.toLowerCase()) && (!q || t.toLowerCase().includes(q)))
    .slice(0, q ? 8 : 6);

  const save = async () => {
    if (scheduled && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) { setFe({ scheduledAt: ["Enter a time like 14:30."] }); return; }
    setBusy(true);
    setFe({});
    const allTopics = topicDraft.trim() ? [...topics, ...topicDraft.split(",").map((x) => x.trim()).filter(Boolean)] : topics;
    const body = {
      applicationId,
      roundType: type,
      title: label.trim() || undefined,
      scheduledAt: scheduled ? `${date}T${time}` : "",
      outcome,
      difficulty: difficulty || "",
      topics: allTopics.join(","),
      // `questions` is for servers that don't know questionLog yet; newer ones use questionLog.
      questions: questions.map((x) => x.question.trim()).filter(Boolean).join("\n") || undefined,
      questionLog: questions,
      ...Object.fromEntries(Object.entries(person).map(([k, v]) => [k, v.trim()])),
      performanceNotes: notes.trim() || undefined,
      feedback: feedback.trim() || undefined,
      nextSteps: nextSteps.trim() || undefined,
    };
    try {
      if (round) await api(`/rounds/${round.id}`, { method: "PATCH", body });
      else await api(`/applications/${applicationId}/rounds`, { method: "POST", body });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onSaved(round ? "Round updated" : `${roundLabel(type)} added`);
    } catch (e) {
      if (e instanceof ApiError && e.fieldErrors) setFe(e.fieldErrors);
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

  const err = (k: string) => fe[k]?.[0];
  return (
    <Sheet visible={visible} onClose={onClose} title={round ? "Edit round" : "Add interview round"}>
      <ScrollView style={{ maxHeight: 600 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 14, paddingBottom: 8 }}>
        {subtitle ? <Muted>{subtitle}</Muted> : null}
        <View style={{ gap: 8 }}>
          <Muted>Round type</Muted>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {types.map((k) => <Chip key={k} label={roundLabel(k)} active={type === k} onPress={() => setType(k)} />)}
          </View>
          {err("roundType") ? <Text style={st.err}>{err("roundType")}</Text> : null}
        </View>
        <Field label="Label (optional)" value={label} onChangeText={setLabel} placeholder="e.g. Round 2 with the team lead" error={err("title")} />

        <View style={{ gap: 8 }}>
          <Toggle value={scheduled} onChange={setScheduled} label="Date & time" sub={scheduled ? "You'll get a reminder before it." : "Not scheduled yet"} />
          {scheduled ? (
            <>
              <DateStepper value={date} onChange={setDate} today={today} max={addDays(today, 365)} quick={[0, 1, 2, 7]} />
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                {TIMES.map((t) => <Chip key={t} label={t} active={time === t} onPress={() => setTime(t)} />)}
              </View>
              <Field label="Time (24h)" value={time} onChangeText={setTime} keyboardType="numbers-and-punctuation" placeholder="14:30" maxLength={5} error={err("scheduledAt")} />
            </>
          ) : err("scheduledAt") ? <Text style={st.err}>{err("scheduledAt")}</Text> : null}
        </View>

        <View style={{ gap: 8 }}>
          <Muted>Outcome</Muted>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {Object.entries(OUTCOMES).map(([k, o]) => <Chip key={k} label={o.label} color={o.color} active={outcome === k} onPress={() => setOutcome(k)} />)}
          </View>
        </View>

        <QuestionsEditor questions={questions} onChange={setQuestions} error={err("questionLog") ?? err("questions")} />

        <View style={{ gap: 6 }}>
          <Muted>Difficulty{difficulty ? ` · ${difficulty}/5` : ""}</Muted>
          <View style={{ flexDirection: "row", gap: 4 }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable
                key={n}
                onPress={() => setDifficulty(difficulty === n ? 0 : n)}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityLabel={`Difficulty ${n}`}
                accessibilityState={{ selected: n <= difficulty }}
                style={{ padding: 4 }}
              >
                <Text style={{ fontSize: 26, color: n <= difficulty ? C.warn : C.faint }}>★</Text>
              </Pressable>
            ))}
          </View>
          {err("difficulty") ? <Text style={st.err}>{err("difficulty")}</Text> : null}
        </View>

        <View style={{ gap: 8 }}>
          <Field
            label="Topics tested"
            value={topicDraft}
            onChangeText={(v) => (v.includes(",") ? addTopics(v) : setTopicDraft(v))}
            onSubmitEditing={() => addTopics(topicDraft)}
            submitBehavior="submit"
            returnKeyType="done"
            placeholder={topics.length ? "Add another" : "Arrays, React hooks, SQL joins…"}
            autoCorrect={false}
            hint="Separate with commas. Tap a topic to remove it."
            error={err("topics")}
          />
          {topics.length ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {topics.map((t) => (
                <Pressable key={t} onPress={() => setTopics(topics.filter((x) => x !== t))} accessibilityRole="button" accessibilityLabel={`Remove ${t}`}>
                  <Text style={st.tag}>{t}  ×</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          {topicMatches.length ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {topicMatches.map((t) => <Chip key={t} label={`+ ${t}`} onPress={() => addTopics(t)} />)}
            </View>
          ) : null}
        </View>

        <Field label="How it went" value={notes} onChangeText={setNotes} multiline placeholder="What went well, what to improve" error={err("performanceNotes")} />
        <Field label="Feedback" value={feedback} onChangeText={setFeedback} multiline placeholder="Anything the interviewer or recruiter shared" error={err("feedback")} />
        <Field label="Interviewer" value={person.interviewerName} onChangeText={(v) => setPerson({ ...person, interviewerName: v })} maxLength={200} autoCapitalize="words" placeholder="Name, or several names" error={err("interviewerName")} />
        <Field label="Their role" value={person.interviewerRole} onChangeText={(v) => setPerson({ ...person, interviewerRole: v })} maxLength={200} placeholder="e.g. Engineering manager" error={err("interviewerRole")} />
        <Field label="Their LinkedIn" value={person.interviewerLinkedin} onChangeText={(v) => setPerson({ ...person, interviewerLinkedin: v })} keyboardType="url" autoCapitalize="none" autoCorrect={false} placeholder="https://www.linkedin.com/in/…" error={err("interviewerLinkedin")} />
        <Field label="About the interviewer" value={person.interviewerNotes} onChangeText={(v) => setPerson({ ...person, interviewerNotes: v })} multiline placeholder="e.g. Kept asking why, wanted trade-offs" error={err("interviewerNotes")} />
        <Field label="Next round details" value={nextSteps} onChangeText={setNextSteps} multiline placeholder="What's next and when" error={err("nextSteps")} />
        <Button title={round ? "Save round" : "Add round"} loading={busy} onPress={save} />
        {round ? <Button title="Delete round" variant="ghost" onPress={del} /> : null}
      </ScrollView>
    </Sheet>
  );
}

// ---- Questions
export const RESULTS: { key: QuestionResult; label: string; color: string }[] = [
  { key: "solved", label: "Got it", color: "#22c55e" },
  { key: "partial", label: "Partly", color: "#f59e0b" },
  { key: "missed", label: "Missed", color: "#f43f5e" },
];
const MAX_QUESTIONS = 100;
const blank = (question = ""): AskedQuestion => ({ question, topic: null, result: null, notes: null });
const lines = (text: string) => text.split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•–]|\(?\d{1,2}[.)])\s+/, "").trim()).filter(Boolean);

/** A round's questions. Servers older than the Interviews screen send only the text. */
export const roundQuestions = (r: Round): AskedQuestion[] => r.question_log ?? lines(r.questions ?? "").map(blank);

/** Got it, Partly or Missed. Tapping the chosen one again clears it. */
export function ResultPicker({ value, onChange, label }: { value: QuestionResult | null; onChange: (r: QuestionResult | null) => void; label: string }) {
  return (
    <View style={st.picker} accessibilityLabel={label}>
      {RESULTS.map((r, i) => {
        const on = value === r.key;
        return (
          <Pressable
            key={r.key}
            onPress={() => onChange(on ? null : r.key)}
            accessibilityRole="button"
            accessibilityLabel={`${r.label}: ${label}`}
            accessibilityState={{ selected: on }}
            style={({ pressed }) => [st.pick, i > 0 && st.pickBorder, on && { backgroundColor: C.surface2 }, pressed && { opacity: 0.7 }]}
          >
            <View style={[st.dot, { borderColor: r.color, backgroundColor: on ? r.color : "transparent" }]} />
            <Text style={{ color: on ? C.text : C.muted, fontSize: 13, fontWeight: on ? "600" : "400" }}>{r.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Questions with result and topic, read-only. */
export function QuestionList({ questions }: { questions: AskedQuestion[] }) {
  if (!questions.length) return null;
  return (
    <View style={{ gap: 5 }}>
      <Muted style={{ fontSize: 12 }}>Questions</Muted>
      {questions.map((q, i) => {
        const r = RESULTS.find((x) => x.key === q.result);
        const about = [r?.label, q.topic].filter(Boolean).join(" · ");
        return (
          <View key={i} style={{ flexDirection: "row", gap: 8 }}>
            <View style={[st.dot, { marginTop: 5, borderColor: r?.color ?? C.faint, backgroundColor: r?.color ?? "transparent" }]} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: C.text, fontSize: 13, lineHeight: 18 }}>{q.question}</Text>
              {about ? <Text style={{ color: r ? ink(r.color) : C.muted, fontSize: 12 }}>{about}</Text> : null}
              {q.notes ? <Muted style={{ fontSize: 12, lineHeight: 17 }}>{q.notes}</Muted> : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

function QuestionsEditor({ questions, onChange, error }: { questions: AskedQuestion[]; onChange: (q: AskedQuestion[]) => void; error?: string }) {
  // One empty row to type into, so the first question takes no extra tap.
  const rows = questions.length ? questions : [blank()];
  // The row to move the cursor to, once it's on screen.
  const inputs = useRef<({ focus: () => void } | null)[]>([]);
  const next = useRef<number | null>(null);
  useEffect(() => {
    if (next.current === null) return;
    inputs.current[next.current]?.focus();
    next.current = null;
  });
  const set = (i: number, patch: Partial<AskedQuestion>) => onChange(rows.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  // A pasted or dictated list becomes one question per line. Return starts the next question.
  const type = (i: number, text: string) => {
    if (!text.includes("\n")) return set(i, { question: text });
    const [first = "", ...more] = lines(text);
    const added = more.length ? more : first && rows.length < MAX_QUESTIONS && rows[i + 1]?.question !== "" ? [""] : [];
    if (first) next.current = Math.min(i + Math.max(added.length, 1), MAX_QUESTIONS - 1);
    onChange([...rows.slice(0, i), { ...rows[i], question: first }, ...added.map(blank), ...rows.slice(i + 1)].slice(0, MAX_QUESTIONS));
  };
  return (
    <View style={{ gap: 10 }}>
      <View style={{ gap: 2 }}>
        <Text style={{ color: C.text, fontSize: 15, fontWeight: "600" }}>Questions asked</Text>
        <Muted style={{ fontSize: 12 }}>Rate how you did on each one. Paste a list to add several at once.</Muted>
      </View>
      {rows.map((q, i) => (
        <View key={i} style={st.question}>
          <Field
            ref={(el) => { inputs.current[i] = el; }}
            label={`Question ${i + 1}`} value={q.question} onChangeText={(v) => type(i, v)} multiline placeholder="What were you asked?"
            style={{ minHeight: 44, paddingTop: 11 }}
          />
          {q.question.trim() ? (
            <>
              <ResultPicker value={q.result} onChange={(result) => set(i, { result })} label={`Question ${i + 1}`} />
              <Field
                label="Topic" value={q.topic ?? ""} onChangeText={(v) => set(i, { topic: v || null })} maxLength={60} autoCorrect={false}
                placeholder="Left empty, it's worked out for you"
              />
              <Field label="Notes" value={q.notes ?? ""} onChangeText={(v) => set(i, { notes: v || null })} maxLength={2000} placeholder="Your answer, or the right one" />
            </>
          ) : null}
          {rows.length > 1 || q.question ? (
            <Pressable onPress={() => onChange(rows.filter((_, j) => j !== i))} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Remove question ${i + 1}`} style={{ alignSelf: "flex-end" }}>
              <Text style={{ color: C.muted, fontSize: 13 }}>Remove</Text>
            </Pressable>
          ) : null}
        </View>
      ))}
      {error ? <Text style={st.err}>{error}</Text> : null}
      {rows.length < MAX_QUESTIONS ? <Button title="Add question" icon="plus" variant="outline" small onPress={() => { next.current = rows.length; onChange([...rows, blank()]); }} /> : null}
    </View>
  );
}

const st = themed(() => ({
  tag: { color: C.text, backgroundColor: C.surface2, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, fontSize: 12, overflow: "hidden" },
  err: { color: C.danger, fontSize: 12 },
  picker: { flexDirection: "row", borderWidth: 1, borderColor: C.inputBorder, borderRadius: 10, overflow: "hidden" },
  pick: { flex: 1, minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7 },
  pickBorder: { borderLeftWidth: 1, borderLeftColor: C.inputBorder },
  dot: { width: 9, height: 9, borderRadius: 5, borderWidth: 1.5 },
  question: { gap: 10, borderWidth: 1, borderColor: C.border, borderRadius: 14, padding: 12 },
}));
