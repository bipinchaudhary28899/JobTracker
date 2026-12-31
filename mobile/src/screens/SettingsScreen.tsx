// Settings: profile, goals, what counts toward the streak, and the plan
// (mirrors the web app's settings-form.tsx and premium.tsx PlanCard).
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, ApiError, errorMessage } from "../api";
import { useTheme } from "../appearance";
import { useAuth } from "../auth";
import { BrandIcon, type IconName } from "../components/BrandIcon";
import { PremiumBadge } from "../components/PremiumBadge";
import { Text } from "../components/Typography";
import { Button, Chip, ErrorBox, ErrorState, Field, Loading, Muted, useToast } from "../components/ui";
import { useNav } from "../nav";
import { ACTIVITY_TYPES, C, TRACKS, themed, type ThemePref } from "../theme";
import { useLoad } from "../useLoad";

type Preferences = {
  name: string; email: string; timezone: string; track: string;
  weeklyActivityGoal: number; monthlyActivityGoal: number; weeklyApplicationGoal: number; weeklyPortalGoal: number;
  weeklyRecruiterGoal: number; weeklyAssessmentGoal: number; weeklyPrepGoal: number; counted: string[];
};
type Plan = {
  paymentsEnabled: boolean; plan: "free" | "premium"; admin: boolean; requested: boolean;
  premiumFeatures: { key: string; label: string; description: string }[];
};
type GoalKey =
  | "weeklyActivityGoal" | "monthlyActivityGoal" | "weeklyApplicationGoal" | "weeklyPortalGoal"
  | "weeklyRecruiterGoal" | "weeklyAssessmentGoal" | "weeklyPrepGoal";

const GOALS: { key: GoalKey; label: string; hint: string; max: number }[] = [
  { key: "weeklyActivityGoal", label: "Weekly activity goal", hint: "Contributions per week", max: 1000 },
  { key: "monthlyActivityGoal", label: "Monthly activity goal", hint: "Contributions per month", max: 5000 },
  { key: "weeklyApplicationGoal", label: "Weekly applications", hint: "Quality applications per week", max: 500 },
  { key: "weeklyPortalGoal", label: "Portals to explore", hint: "Recruitment platforms per week", max: 100 },
  { key: "weeklyRecruiterGoal", label: "Recruiter interactions", hint: "Outreach + follow-ups per week", max: 200 },
  { key: "weeklyAssessmentGoal", label: "Assessments", hint: "Tests / assignments completed per week", max: 50 },
  { key: "weeklyPrepGoal", label: "Interview prep", hint: "Prep sessions (DSA, LLD, system design)", max: 100 },
];

/** Full labels, as on the web (the theme only has the short ones). */
const ACTIVITY_LABELS: Record<string, string> = {
  applied: "Applied to jobs", explored_portal: "Explored a job portal", searched_jobs: "Searched for jobs", saved_job: "Saved jobs",
  followed_up: "Followed up", recruiter_outreach: "Recruiter outreach", assessment: "Completed an assessment",
  interview: "Attended an interview", interview_prep: "Interview preparation", resume_update: "Updated resume",
  profile_update: "Updated LinkedIn / GitHub / portfolio",
};

type Draft = { name: string; timezone: string; track: string; goals: Record<GoalKey, string>; counted: string[] };

const toDraft = (p: Preferences): Draft => ({
  name: p.name, timezone: p.timezone, track: p.track, counted: p.counted,
  goals: Object.fromEntries(GOALS.map((g) => [g.key, String(p[g.key])])) as Record<GoalKey, string>,
});

const phoneZone = (() => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || null; } catch { return null; }
})();

function Group({ title, children, note, padded = true }: { title: string; children: React.ReactNode; note?: string; padded?: boolean }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={st.groupTitle}>{title}</Text>
      <View style={[st.group, padded && { padding: 14, gap: 14 }]}>{children}</View>
      {note ? <Muted style={{ fontSize: 12, marginHorizontal: 4 }}>{note}</Muted> : null}
    </View>
  );
}

function NavRow({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [st.row, pressed && { backgroundColor: C.surface2 }]}>
      <View style={st.rowIcon}><BrandIcon name={icon} size={18} color={C.text} dot="transparent" /></View>
      <Text style={{ color: C.text, fontSize: 15, flex: 1 }}>{label}</Text>
      <BrandIcon name="chevron" size={16} color={C.faint} dot="transparent" />
    </Pressable>
  );
}

function Check({ on, color, label, onPress }: { on: boolean; color: string; label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={label}
      style={({ pressed }) => [st.check, pressed && { backgroundColor: C.surface2 }]}
    >
      <View style={[st.box, on && { backgroundColor: C.primary, borderColor: C.primary }]}>
        {on ? <Text style={{ color: C.primaryText, fontSize: 13, fontWeight: "700", lineHeight: 16 }}>✓</Text> : null}
      </View>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
      <Text style={{ color: C.text, fontSize: 14, flex: 1 }}>{label}</Text>
    </Pressable>
  );
}

const THEMES: { key: ThemePref; label: string; hint: string }[] = [
  { key: "light", label: "Light", hint: "Paper & Emerald" },
  { key: "dark", label: "Dark", hint: "Ink & Signal" },
  { key: "system", label: "System", hint: "Match the phone" },
];

/** Light / Dark / System, with a small swatch of each palette. Switches instantly. */
function AppearancePicker() {
  const { pref, setPref } = useTheme();
  const swatch: Record<ThemePref, [string, string, string]> = {
    light: ["#F7F6F2", "#FFFFFF", "#0B7F49"],
    dark: ["#0A0A0A", "#1C1C1E", "#2BFF88"],
    system: ["#F7F6F2", "#0A0A0A", "#0B7F49"],
  };
  return (
    <View style={{ flexDirection: "row", gap: 10 }} accessibilityRole="radiogroup">
      {THEMES.map((t) => {
        const on = pref === t.key;
        const [a, b, c] = swatch[t.key];
        return (
          <Pressable
            key={t.key}
            onPress={() => setPref(t.key)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={`${t.label} theme`}
            style={[st.themeOpt, on && { borderColor: C.primary, borderWidth: 2 }]}
          >
            <View style={[st.themeSwatch, { backgroundColor: a }]}>
              <View style={{ flex: 1, margin: 6, borderRadius: 6, backgroundColor: t.key === "system" ? a : b, flexDirection: "row", overflow: "hidden" }}>
                {t.key === "system" ? <View style={{ flex: 1, backgroundColor: b }} /> : null}
              </View>
              <View style={{ position: "absolute", right: 8, bottom: 8, width: 10, height: 10, borderRadius: 5, backgroundColor: c }} />
            </View>
            <Text style={{ color: C.text, fontSize: 13, fontWeight: "600" }}>{t.label}</Text>
            <Muted style={{ fontSize: 11 }}>{t.hint}</Muted>
          </Pressable>
        );
      })}
    </View>
  );
}

export function SettingsScreen() {
  const toast = useToast();
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const { refreshMe } = useAuth();
  const { data, setData, error, reload, refreshing, onRefresh } = useLoad(async () => {
    const [p, plan] = await Promise.all([
      api<{ preferences: Preferences }>("/preferences"),
      api<{ plan: Plan }>("/plan").catch(() => null), // optional: settings still work without it
    ]);
    return { prefs: p.preferences, plan: plan?.plan ?? null };
  }, "Couldn't load your settings.");

  const [draft, setDraft] = useState<Draft | null>(null);
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formErr, setFormErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [adding, setAdding] = useState(false);
  const [note, setNote] = useState("");
  const [requesting, setRequesting] = useState(false);

  // Follow the server until the user starts editing.
  useEffect(() => {
    if (data && !dirty) setDraft(toDraft(data.prefs));
  }, [data, dirty]);

  if (!data && error) return <ErrorState message={error} onRetry={reload} />;
  if (!data || !draft) return <Loading />;

  const edit = (patch: Partial<Draft>) => {
    setDraft({ ...draft, ...patch });
    setDirty(true);
  };
  const setGoal = (k: GoalKey, v: string) => edit({ goals: { ...draft.goals, [k]: v.replace(/[^0-9]/g, "") } });
  const toggleCounted = (k: string) =>
    edit({ counted: draft.counted.includes(k) ? draft.counted.filter((x) => x !== k) : [...draft.counted, k] });

  const save = async () => {
    const errs: Record<string, string> = {};
    const name = draft.name.trim();
    if (name.length < 2) errs.name = "Enter at least 2 characters.";
    else if (name.length > 100) errs.name = "Keep it under 100 characters.";
    if (!draft.timezone.trim()) errs.timezone = "Enter a time zone, e.g. Asia/Kolkata.";
    const goals: Partial<Record<GoalKey, number>> = {};
    for (const g of GOALS) {
      const n = Number(draft.goals[g.key]);
      if (!draft.goals[g.key] || !Number.isInteger(n) || n < 1 || n > g.max) errs[g.key] = `Between 1 and ${g.max}.`;
      else goals[g.key] = n;
    }
    setErrors(errs);
    setFormErr(null);
    if (Object.keys(errs).length) return setFormErr("Please fix the highlighted fields.");
    setSaving(true);
    try {
      await api("/preferences", {
        method: "PATCH",
        body: { name, timezone: draft.timezone.trim(), track: draft.track, counted: draft.counted, ...goals },
      });
      setDirty(false);
      await reload();
      refreshMe().catch(() => {});
      toast("Settings saved");
    } catch (e) {
      if (e instanceof ApiError && e.fieldErrors) {
        setErrors(Object.fromEntries(Object.entries(e.fieldErrors).map(([k, v]) => [k, v[0] ?? ""])));
      }
      setFormErr(errorMessage(e, "Couldn't save your settings."));
    } finally {
      setSaving(false);
    }
  };

  const addPortals = async () => {
    setAdding(true);
    try {
      await api("/portals/suggested", { method: "POST" });
      toast("Suggested portals added");
    } catch (e) {
      toast(errorMessage(e, "Couldn't add the portals."), "error");
    } finally {
      setAdding(false);
    }
  };

  const plan = data.plan;
  const premium = !!plan && (plan.plan === "premium" || plan.admin);

  const requestPremium = async () => {
    setRequesting(true);
    try {
      await api("/plan", { method: "POST", body: { feature: null, note: note.trim() } });
      if (plan) setData({ ...data, plan: { ...plan, requested: true } });
      setNote("");
      toast("Premium requested");
    } catch (e) {
      toast(errorMessage(e, "Couldn't send the request. Try again."), "error");
    } finally {
      setRequesting(false);
    }
  };

  const trackChanged = draft.track !== data.prefs.track;

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: C.bg }} keyboardVerticalOffset={64}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, gap: 22, paddingBottom: insets.bottom + 32 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.primary} colors={[C.primary]} />}
      >
        <Muted>Goals, streak rules and your plan. Only you can see these.</Muted>

        <Group title="Appearance" note="Saved on this phone. System follows your phone's light or dark setting.">
          <AppearancePicker />
        </Group>

        <Group title="Profile">
          <Field label="Name" value={draft.name} onChangeText={(name) => edit({ name })} maxLength={100} autoCapitalize="words" error={errors.name} />
          <Field label="Email" value={data.prefs.email} editable={false} style={{ color: C.muted }} hint="Your sign-in email can't be changed here." />
          <View style={{ gap: 8 }}>
            <Text style={st.label}>Career track</Text>
            <View style={st.chips}>
              {TRACKS.map((t) => <Chip key={t.key} label={t.label} active={draft.track === t.key} onPress={() => edit({ track: t.key })} />)}
            </View>
            {errors.track ? <Text style={st.err}>{errors.track}</Text> : <Text style={st.hint}>Drives suggested roles, skills, interview rounds and portals.</Text>}
            <Button
              title="Add suggested portals for my track" icon="plus" variant="outline" small loading={adding}
              onPress={addPortals} style={{ alignSelf: "flex-start" }}
            />
            {trackChanged ? <Text style={st.hint}>Save first: suggestions follow your saved track.</Text> : null}
          </View>
          <View style={{ gap: 8 }}>
            <Field
              label="Time zone" value={draft.timezone} onChangeText={(timezone) => edit({ timezone })}
              autoCapitalize="none" autoCorrect={false} placeholder="Asia/Kolkata" error={errors.timezone}
              hint="Decides which day an activity counts toward."
            />
            {phoneZone && phoneZone !== draft.timezone ? (
              <View style={st.chips}><Chip label={`Use this phone's: ${phoneZone}`} onPress={() => edit({ timezone: phoneZone })} /></View>
            ) : null}
          </View>
        </Group>

        <Group title="Goals">
          {GOALS.map((g) => (
            <Field
              key={g.key} label={g.label} value={draft.goals[g.key]} onChangeText={(v) => setGoal(g.key, v)}
              keyboardType="number-pad" maxLength={4} error={errors[g.key]} hint={`${g.hint} · 1 to ${g.max}`}
            />
          ))}
        </Group>

        <Group
          title="Count toward my streak and heatmap" padded={false}
          note="Untick activity types you don't want on the heatmap. Each logged activity counts once; applications and saved jobs count per job."
        >
          {ACTIVITY_TYPES.map((a) => (
            <Check key={a.key} on={draft.counted.includes(a.key)} color={a.color} label={ACTIVITY_LABELS[a.key] ?? a.short} onPress={() => toggleCounted(a.key)} />
          ))}
        </Group>

        {formErr ? <ErrorBox message={formErr} /> : null}
        <Button title="Save settings" loading={saving} onPress={save} />

        {plan ? (
          <Group title="Plan">
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              {premium && !plan.admin ? <PremiumBadge /> : (
                <View style={[st.planBadge, premium ? { backgroundColor: C.primary } : { backgroundColor: C.surface2 }]}>
                  <Text style={{ color: premium ? C.primaryText : C.text, fontSize: 12, fontWeight: "700" }}>
                    {plan.admin ? "Admin (everything included)" : "Free"}
                  </Text>
                </View>
              )}
              {!plan.paymentsEnabled ? <Muted style={{ fontSize: 12, flex: 1 }}>Payments are off: everything is free right now.</Muted> : null}
            </View>
            {plan.premiumFeatures.length ? (
              <View style={{ gap: 10 }}>
                <Muted style={{ fontSize: 12 }}>{premium ? "Included in your plan" : "Premium features"}</Muted>
                {plan.premiumFeatures.map((f) => (
                  <View key={f.key} style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
                    <BrandIcon name={premium ? "offer" : "star"} size={16} color={premium ? C.primary : C.muted} dot="transparent" />
                    <Text style={{ color: C.text, fontSize: 14, flex: 1, lineHeight: 19 }}>
                      <Text style={{ color: C.text, fontSize: 14, fontWeight: "600" }}>{f.label}</Text>
                      <Text style={{ color: C.muted, fontSize: 14 }}> · {f.description}</Text>
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
            {!premium && plan.paymentsEnabled ? (
              plan.requested ? (
                <Muted style={{ color: C.primary }}>Requested. You'll get Premium as soon as it's approved.</Muted>
              ) : (
                <View style={{ gap: 10 }}>
                  <Field
                    label="Note (optional)" value={note} onChangeText={setNote} maxLength={500} multiline
                    placeholder="Anything we should know?" style={{ minHeight: 72 }}
                  />
                  <Button title="Request Premium" icon="star" loading={requesting} onPress={requestPremium} />
                </View>
              )
            ) : null}
          </Group>
        ) : null}

        <Group title="More settings" padded={false}>
          <NavRow icon="reminder" label="Reminders" onPress={() => nav.navigate("Reminders")} />
          <NavRow icon="shield" label="Privacy" onPress={() => nav.navigate("Privacy")} />
          <NavRow icon="download" label="Your data" onPress={() => nav.navigate("Data")} />
          <NavRow icon="resume" label="Resumes" onPress={() => nav.navigate("Resumes")} />
        </Group>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const st = themed(() => ({
  themeOpt: { flex: 1, alignItems: "center", gap: 4, paddingVertical: 10, borderRadius: 14, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface },
  themeSwatch: { width: 64, height: 44, borderRadius: 10, borderWidth: 1, borderColor: "rgba(127,127,127,0.25)", overflow: "hidden" },
  groupTitle: { color: C.muted, fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.6, marginLeft: 4 },
  group: { backgroundColor: C.surface, borderRadius: 16, borderWidth: 1, borderColor: C.border, overflow: "hidden" },
  label: { color: C.muted, fontSize: 12, fontWeight: "500" },
  hint: { color: C.faint, fontSize: 12 },
  err: { color: C.danger, fontSize: 12 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  rowIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: C.surface2, alignItems: "center", justifyContent: "center" },
  check: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, minHeight: 48, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: C.inputBorder, alignItems: "center", justifyContent: "center" },
  planBadge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
}));
