import Constants from "expo-constants";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useState } from "react";
import { Alert, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { api, apiUrl, errorMessage, getServerUrl, privacyNoticeUrl, getToken, type Achievements, type ProfileAnswer, type ProfileOverview } from "../api";
import { useAuth } from "../auth";
import { UpdateLink } from "../components/AppUpdate";
import { BrandIcon, type IconName } from "../components/BrandIcon";
import { TopBadges } from "../components/TopBadges";
import { PremiumBadge } from "../components/PremiumBadge";
import { Text } from "../components/Typography";
import { Button, Chip, ErrorBox, Field, Muted, Sheet, useToast } from "../components/ui";
import { useNav } from "../nav";
import { questionChecklist } from "../application-questions";
import { COMMON_QUESTIONS, completeness, copyText, kitFacts, searchStatusMeta } from "../profile";
import { useLoad } from "../useLoad";
import { C, initials, trackLabel, themed } from "../theme";

// `chevron={false}` for rows that act in place (copy) rather than open something.
function Row({ icon, label, value, onPress, danger, chevron = true }: { icon: IconName; label: string; value?: string; onPress?: () => void; danger?: boolean; chevron?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? "button" : undefined}
      style={({ pressed }) => [st.row, pressed && { backgroundColor: C.surface2 }]}
    >
      <View style={st.rowIcon}><BrandIcon name={icon} size={18} color={danger ? C.danger : C.text} dot="transparent" /></View>
      <Text style={{ color: danger ? C.danger : C.text, fontSize: 15, flex: 1 }}>{label}</Text>
      {value ? <Muted style={{ maxWidth: "50%", textAlign: "right" }} numberOfLines={1}>{value}</Muted> : null}
      {onPress && chevron ? <BrandIcon name="chevron" size={16} color={C.faint} dot="transparent" /> : null}
    </Pressable>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={st.groupTitle}>{title}</Text>
      <View style={st.group}>{children}</View>
    </View>
  );
}

export function ProfileScreen() {
  const nav = useNav();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { me, signOut, deleteAccount } = useAuth();
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState("");
  const [deleteErr, setDeleteErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { data: o, setData, onRefresh, refreshing } = useLoad(() => api<ProfileOverview>("/profile"), "Couldn't load your profile.");
  // Optional: the profile still shows if badges can't load.
  const { data: badges } = useLoad(() => api<Achievements>("/achievements").catch(() => null), "");
  const [answerIdx, setAnswerIdx] = useState<number | "new" | null>(null);
  const [draft, setDraft] = useState<ProfileAnswer>({ q: "", a: "" });
  const [savingAnswer, setSavingAnswer] = useState(false);
  if (!me) return null;

  const p = o?.profile;
  const status = searchStatusMeta(p?.searchStatus ?? "active");
  const headline = p ? p.headline || [p.currentTitle, p.currentCompany].filter(Boolean).join(" at ") : "";
  const facts = p ? kitFacts(p) : [];
  const done = p ? completeness(p) : null;
  const answers = p?.answers ?? [];
  const checklist = p ? questionChecklist(p) : null;

  const copy = async (value: string, label: string) => {
    const ok = await copyText(value);
    toast(ok ? `${label} copied` : "Couldn't copy. Try again.", ok ? "success" : "error");
  };

  const openAnswer = (i: number | "new", value: ProfileAnswer = { q: "", a: "" }) => { setDraft(value); setAnswerIdx(i); };

  const saveAnswers = async (next: ProfileAnswer[], message: string) => {
    setSavingAnswer(true);
    try {
      setData(await api<ProfileOverview>("/profile", { method: "PATCH", body: { profile: { answers: next } } }));
      setAnswerIdx(null);
      toast(message, "success");
    } catch (e) {
      toast(errorMessage(e, "Couldn't save that answer."), "error");
    } finally {
      setSavingAnswer(false);
    }
  };

  const version = `${Constants.expoConfig?.version ?? "1.0.0"} (${Constants.expoConfig?.android?.versionCode ?? 1})`;

  const exportCsv = async () => {
    setExporting(true);
    try {
      const dest = new File(Paths.cache, `jobtracker-applications-${me.user.today}.csv`);
      if (dest.exists) dest.delete();
      const file = await File.downloadFileAsync(apiUrl("/export/applications"), dest, {
        headers: { Authorization: `Bearer ${getToken() ?? ""}` },
        idempotent: true,
      });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, { mimeType: "text/csv", dialogTitle: "Export applications", UTI: "public.comma-separated-values-text" });
      } else {
        toast("Saved the export, but sharing isn't available on this device.", "info");
      }
    } catch (e) {
      toast(errorMessage(e, "Couldn't export right now. Try again on Wi-Fi."), "error");
    } finally {
      setExporting(false);
    }
  };

  const confirmSignOut = () =>
    Alert.alert("Sign out?", "Your data stays safe on the server. Phone reminders on this device will stop.", [
      { text: "Cancel", style: "cancel" },
      { text: "Sign out", style: "destructive", onPress: signOut },
    ]);

  const doDelete = async () => {
    setBusy(true);
    setDeleteErr(null);
    try {
      await deleteAccount(confirmEmail);
    } catch (e) {
      setDeleteErr(errorMessage(e, "Couldn't delete the account."));
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={[]}>
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 20, paddingBottom: insets.bottom + 32 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.primary} colors={[C.primary]} />}
      >
        <View style={st.heroCard}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            <View style={st.avatar}><Text style={{ color: C.primaryText, fontSize: 22, fontWeight: "700" }}>{initials(o?.user.name ?? me.user.name)}</Text></View>
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Text style={{ color: C.text, fontSize: 18, fontWeight: "700", flexShrink: 1 }} numberOfLines={1}>{o?.user.name ?? me.user.name}</Text>
                {me.account?.plan === "premium" ? <PremiumBadge /> : null}
              </View>
              <Muted numberOfLines={2}>{headline || me.user.email}</Muted>
              <View style={{ flexDirection: "row", gap: 6, marginTop: 4, flexWrap: "wrap" }}>
                <View style={[st.pill, { backgroundColor: C.surface2 }]}>
                  <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: status.color }} />
                  <Text style={{ color: C.text, fontSize: 11, fontWeight: "600" }}>{status.label}</Text>
                </View>
                <View style={[st.pill, { backgroundColor: "rgba(43,255,136,0.1)" }]}>
                  <Text style={{ color: C.primary, fontSize: 11, fontWeight: "600" }}>{trackLabel(me.user.track)}</Text>
                </View>
              </View>
            </View>
          </View>
          {done && done.percent < 100 ? (
            <View style={{ gap: 6 }}>
              <View style={st.track}><View style={[st.fill, { width: `${done.percent}%` }]} /></View>
              <Muted style={{ fontSize: 12 }}>{done.percent}% complete{done.next ? ` · Next: ${done.next.toLowerCase()}` : ""}</Muted>
            </View>
          ) : null}
          <Button title="Share my journey" icon="upload" small onPress={() => nav.navigate("ShareJourney")} />
          <Button
            title="Edit job profile" icon="notes" variant="outline" small disabled={!o}
            onPress={() => o && nav.navigate("EditProfile", { name: o.user.name, profile: o.profile })}
          />
        </View>

        {o ? (
          <View style={st.tiles}>
            {[
              { label: "Applied", value: String(o.stats.applications) },
              { label: "Response", value: `${o.stats.responseRate}%` },
              { label: "Interviews", value: String(o.stats.interviews) },
              { label: "Streak", value: `${o.stats.currentStreak}d`, accent: true },
            ].map((t) => (
              <View key={t.label} style={st.tile}>
                <Text style={{ color: t.accent ? C.warn : C.text, fontSize: 20, fontWeight: "700" }}>{t.value}</Text>
                <Muted style={{ fontSize: 11 }}>{t.label}</Muted>
              </View>
            ))}
          </View>
        ) : null}

        {badges ? <TopBadges data={badges} onOpen={() => nav.navigate("Achievements")} /> : null}

        {p ? (
          <Group title="Application kit · tap to copy">
            {facts.length ? (
              <>
                {facts.map((f) => <Row key={f.key} icon="copy" label={f.label} value={f.value} chevron={false} onPress={() => copy(f.value, f.label)} />)}
                <Row icon="copy" label="Copy all" chevron={false} onPress={() => copy(facts.map((f) => `${f.label}: ${f.value}`).join("\n"), "Application kit")} />
              </>
            ) : (
              <Row icon="notes" label="Add experience, CTC, notice and links" onPress={() => nav.navigate("EditProfile", { name: o!.user.name, profile: p })} />
            )}
          </Group>
        ) : null}

        {p && p.skills.length ? (
          <View style={{ gap: 8 }}>
            <Text style={st.groupTitle}>Skills</Text>
            <Pressable onLongPress={() => copy(p.skills.join(", "), "Skills")} style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {p.skills.map((s) => <View key={s} style={st.skill}><Text style={{ color: C.text, fontSize: 12 }}>{s}</Text></View>)}
            </Pressable>
          </View>
        ) : null}

        {p ? (
          <View style={{ gap: 8 }}>
            <Text style={st.groupTitle}>Saved answers</Text>
            <View style={st.group}>
              <Row
                icon="notes" label="Application questions"
                value={checklist ? `${checklist.answered} of ${checklist.total}` : undefined}
                onPress={() => nav.navigate("ApplicationQuestions")}
              />
              {answers.map((a, i) => checklist?.usedAnswers.has(i) ? null : (
                <Pressable
                  key={i}
                  onPress={() => (a.a ? copy(a.a, "Answer") : openAnswer(i, a))}
                  onLongPress={() => openAnswer(i, a)}
                  accessibilityRole="button"
                  accessibilityHint="Tap to copy, long-press to edit"
                  style={({ pressed }) => [st.answer, pressed && { backgroundColor: C.surface2 }]}
                >
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text style={{ color: C.text, fontSize: 14, fontWeight: "600" }}>{a.q}</Text>
                    <Muted numberOfLines={3}>{a.a || "No answer yet"}</Muted>
                  </View>
                  <Pressable hitSlop={8} onPress={() => openAnswer(i, a)} accessibilityLabel={`Edit ${a.q}`}>
                    <BrandIcon name="notes" size={16} color={C.faint} dot="transparent" />
                  </Pressable>
                </Pressable>
              ))}
              {answers.length < 150 ? <Row icon="plus" label="Add your own answer" onPress={() => openAnswer("new")} /> : null}
            </View>
            <Muted style={{ fontSize: 12 }}>Tap an answer to copy it. Long-press to edit.</Muted>
          </View>
        ) : null}

        <Group title="Plan">
          <Row icon="trophy" label="Achievements" onPress={() => nav.navigate("Achievements")} />
          <Row icon="calendar" label="Calendar" onPress={() => nav.navigate("Calendar")} />
          <Row icon="inbox" label="Inbox" onPress={() => nav.navigate("Inbox")} />
          <Row icon="reminder" label="Reminders" onPress={() => nav.navigate("Reminders")} />
          <Row icon="key" label="AI connections" onPress={() => nav.navigate("AIConnections")} />
        </Group>

        <Group title="Your data">
          <Row icon="download" label={exporting ? "Preparing export…" : "Export applications (CSV)"} onPress={exporting ? undefined : exportCsv} />
          <Row icon="upload" label="Backup, restore and CSV import" onPress={() => nav.navigate("Data")} />
          <Row icon="globe" label="Open JobTracker on the web" onPress={() => Linking.openURL(getServerUrl()).catch(() => toast("Couldn't open the browser.", "error"))} />
          <Row icon="notes" label="Privacy notice and your rights" onPress={() => Linking.openURL(privacyNoticeUrl()).catch(() => toast("Couldn't open the browser.", "error"))} />
        </Group>

        <Group title="Account">
          <Row icon="target" label="Career track" value={trackLabel(me.user.track)} />
          <Row icon="location" label="Time zone" value={me.user.timezone} />
          <Row icon="globe" label="Server" value={getServerUrl().replace(/^https?:\/\//, "")} />
          <Row icon="logout" label="Sign out" onPress={confirmSignOut} />
          <Row icon="trash" label="Delete account" danger onPress={() => { setConfirmEmail(""); setDeleteErr(null); setDeleting(true); }} />
        </Group>

        <View style={{ alignItems: "center", gap: 2, marginTop: 4 }}>
          <Text style={{ color: C.muted, fontSize: 12, fontWeight: "600" }}>JobTracker {version}</Text>
          <Muted style={{ fontSize: 11, color: C.faint }}>Manifest Your Next Job.</Muted>
          <UpdateLink />
        </View>
      </ScrollView>

      <Sheet visible={answerIdx !== null} onClose={() => !savingAnswer && setAnswerIdx(null)} title={answerIdx === "new" ? "New answer" : "Edit answer"}>
        <View style={{ gap: 12 }}>
          {answerIdx === "new" && !draft.q ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {COMMON_QUESTIONS.filter((q) => !answers.some((a) => a.q.toLowerCase() === q.toLowerCase())).slice(0, 5).map((q) => (
                <Chip key={q} label={q} onPress={() => setDraft({ ...draft, q })} />
              ))}
            </View>
          ) : null}
          <Field label="Question" value={draft.q} onChangeText={(q) => setDraft({ ...draft, q })} maxLength={300} placeholder="e.g. Why are you looking for a change?" />
          <Field label="Answer" value={draft.a} onChangeText={(a) => setDraft({ ...draft, a })} maxLength={2000} multiline style={{ minHeight: 110 }} />
          <Button
            title="Save answer" loading={savingAnswer} disabled={!draft.q.trim()}
            onPress={() => {
              const item = { q: draft.q.trim(), a: draft.a.trim() };
              saveAnswers(answerIdx === "new" ? [...answers, item] : answers.map((x, i) => (i === answerIdx ? item : x)), "Answer saved");
            }}
          />
          {typeof answerIdx === "number" ? (
            <Button
              title="Delete answer" variant="dangerOutline" disabled={savingAnswer}
              onPress={() => saveAnswers(answers.filter((_, i) => i !== answerIdx), "Answer deleted")}
            />
          ) : null}
        </View>
      </Sheet>

      <Sheet visible={deleting} onClose={() => !busy && setDeleting(false)} title="Delete your account?">
        <View style={{ gap: 14 }}>
          <Muted style={{ lineHeight: 19 }}>
            This permanently deletes your account and everything in it: applications, interview rounds, activity, portals and saved logins. It can't be undone.
            Export your applications first if you want a copy.
          </Muted>
          <Field
            label="Type your registered email to confirm"
            value={confirmEmail} onChangeText={setConfirmEmail} placeholder="you@example.com"
            autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="off"
          />
          {deleteErr ? <ErrorBox message={deleteErr} /> : null}
          <Button
            title="Delete account permanently" variant="danger" loading={busy}
            disabled={!confirmEmail.trim()} onPress={doDelete}
          />
          <Button title="Cancel" variant="ghost" onPress={() => setDeleting(false)} disabled={busy} />
        </View>
      </Sheet>
    </SafeAreaView>
  );
}

const st = themed(() => ({
  heroCard: { gap: 14, backgroundColor: C.surface, borderRadius: 18, borderWidth: 1, borderColor: C.border, padding: 16 },
  pill: { flexDirection: "row", alignItems: "center", gap: 5, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  track: { height: 5, borderRadius: 3, backgroundColor: C.surface2, overflow: "hidden" },
  fill: { height: 5, borderRadius: 3, backgroundColor: C.primary },
  tiles: { flexDirection: "row", gap: 8 },
  tile: { flex: 1, backgroundColor: C.surface, borderRadius: 14, borderWidth: 1, borderColor: C.border, paddingVertical: 12, paddingHorizontal: 10, gap: 2 },
  skill: { borderRadius: 8, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface, paddingHorizontal: 9, paddingVertical: 5 },
  answer: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  avatar: { width: 60, height: 60, borderRadius: 30, backgroundColor: C.primary, alignItems: "center", justifyContent: "center" },
  groupTitle: { color: C.muted, fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.6, marginLeft: 4 },
  group: { backgroundColor: C.surface, borderRadius: 16, borderWidth: 1, borderColor: C.border, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  rowIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: C.surface2, alignItems: "center", justifyContent: "center" },
}));
