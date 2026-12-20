// Application questions: what job forms keep asking (same list as the web profile's Saved answers
// tab). Optional; with every one answered, an AI agent applying for you never stops to ask.
import { useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { api, errorMessage, type CandidateProfile, type ProfileOverview } from "../api";
import { QUESTION_GROUPS, answerPatch, questionChecklist, type ChecklistItem } from "../application-questions";
import { Text } from "../components/Typography";
import { Card, Chip, ErrorState, Field, FormScroll, Loading, Muted, useToast } from "../components/ui";
import { C, themed } from "../theme";
import { useLoad } from "../useLoad";

export function ApplicationQuestionsScreen() {
  const toast = useToast();
  const { data, setData, error, reload } = useLoad(() => api<ProfileOverview>("/profile"), "Couldn't load your profile.");
  const [showAll, setShowAll] = useState(false);

  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading />;

  const p = data.profile;
  const list = questionChecklist(p);
  const shown = showAll ? list.items : list.items.filter((i) => i.value === null);
  const percent = list.total ? list.answered / list.total : 1;

  const save = async (item: ChecklistItem, value: string) => {
    if (value.trim() === (item.value ?? "")) return;
    if (item.kind === "number" && value.trim() !== "" && !Number.isFinite(Number(value))) {
      toast("Enter a number.", "error");
      return;
    }
    try {
      setData(await api<ProfileOverview>("/profile", { method: "PATCH", body: { profile: answerPatch(p, item, value) } }));
    } catch (e) {
      toast(errorMessage(e, "Couldn't save that answer."), "error");
    }
  };

  return (
    <FormScroll contentStyle={{ gap: 14 }}>
      <Card style={{ gap: 10 }}>
        <Text style={{ color: C.text, fontSize: 16, fontWeight: "700" }}>Answer once, apply without stops</Text>
        <Muted>What job forms keep asking. With all of these answered, your AI agent fills every application without stopping to ask you. Optional, and you can change any answer later.</Muted>
        <View style={st.track}><View style={[st.fill, { width: `${Math.round(percent * 100)}%` }]} /></View>
        <Text style={{ color: C.muted, fontSize: 13 }}>
          <Text style={{ color: C.text, fontWeight: "700" }}>{list.answered} of {list.total}</Text> answered
        </Text>
        <View style={{ flexDirection: "row", gap: 6 }}>
          <Chip label={`Unanswered (${list.missing.length})`} active={!showAll} onPress={() => setShowAll(false)} />
          <Chip label={`All (${list.total})`} active={showAll} onPress={() => setShowAll(true)} />
        </View>
      </Card>

      {shown.length === 0 ? (
        <Card><Text style={{ color: C.primary, fontWeight: "600" }}>All set: your AI agent has every answer it needs.</Text></Card>
      ) : (
        QUESTION_GROUPS.map((g) => {
          const items = shown.filter((i) => i.group === g.key);
          if (!items.length) return null;
          return (
            <View key={g.key} style={{ gap: 8 }}>
              <Text style={st.groupTitle}>{g.label}</Text>
              <Card style={{ gap: 16 }}>
                {items.map((item) => <QuestionRow key={item.key} item={item} profile={p} onSave={save} />)}
              </Card>
            </View>
          );
        })
      )}
      {p.skills.length === 0 ? <Muted style={{ fontSize: 12 }}>Add skills to your profile to get a question for years with each skill.</Muted> : null}
    </FormScroll>
  );
}

function QuestionRow({ item, onSave }: { item: ChecklistItem; profile: CandidateProfile; onSave: (item: ChecklistItem, value: string) => Promise<void> }) {
  const [draft, setDraft] = useState(item.value ?? "");
  const [busy, setBusy] = useState(false);
  const [seen, setSeen] = useState(item.value);
  if (seen !== item.value) {
    setSeen(item.value);
    setDraft(item.value ?? "");
  }
  const run = async (v: string) => {
    setBusy(true);
    try {
      await onSave(item, v);
    } finally {
      setBusy(false);
    }
  };

  if (item.options) {
    const cur = (item.value ?? "").toLowerCase();
    return (
      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={[st.q, { flex: 1 }]}>{item.q}</Text>
          {busy ? <ActivityIndicator size="small" color={C.muted} /> : null}
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {item.options.map((o) => (
            <Chip key={o} label={o} active={cur === o.toLowerCase() || cur.startsWith(`${o.toLowerCase()} `)} onPress={() => run(o)} />
          ))}
        </View>
      </View>
    );
  }
  return (
    <Field
      label={item.unit ? `${item.q} (${item.unit})` : item.q}
      hint={item.hint}
      value={draft}
      onChangeText={setDraft}
      onEndEditing={() => run(draft)}
      onSubmitEditing={() => run(draft)}
      returnKeyType="done"
      keyboardType={item.kind === "number" ? "decimal-pad" : "default"}
      placeholder={item.placeholder ?? (item.kind === "number" ? "0" : "Your answer")}
      maxLength={item.kind === "number" ? 12 : 300}
    />
  );
}

const st = themed(() => StyleSheet.create({
  groupTitle: { color: C.muted, fontSize: 11, fontWeight: "700", letterSpacing: 0.6, textTransform: "uppercase", paddingHorizontal: 4 },
  q: { color: C.text, fontSize: 14 },
  track: { height: 6, borderRadius: 3, backgroundColor: C.surface2, overflow: "hidden" },
  fill: { height: 6, borderRadius: 3, backgroundColor: C.primary },
}));
