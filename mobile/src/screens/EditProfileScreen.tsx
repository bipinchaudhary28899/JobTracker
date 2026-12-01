import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import * as Haptics from "expo-haptics";
import { useState } from "react";
import { View } from "react-native";
import { ApiError, api, errorMessage, type CandidateProfile } from "../api";
import { Text } from "../components/Typography";
import { Button, Chip, ErrorBox, Field, FormScroll, Muted, useToast } from "../components/ui";
import type { RootStackParams } from "../nav";
import { SEARCH_STATUSES, WORK_MODES } from "../profile";
import { C } from "../theme";

type Props = NativeStackScreenProps<RootStackParams, "EditProfile">;

const str = (v: string | number | null) => (v === null ? "" : String(v));

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 12 }}>
      <Text style={{ color: C.muted, fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.6 }}>{title}</Text>
      {children}
    </View>
  );
}

/** Edits the candidate profile (saved answers are edited on the Profile tab). */
export function EditProfileScreen({ route, navigation }: Props) {
  const toast = useToast();
  const p = route.params.profile;
  const [v, setV] = useState({
    name: route.params.name,
    headline: str(p.headline), currentTitle: str(p.currentTitle), currentCompany: str(p.currentCompany),
    experienceYears: str(p.experienceYears), currentCtcLpa: str(p.currentCtcLpa), expectedCtcLpa: str(p.expectedCtcLpa),
    noticeDays: str(p.noticeDays), location: str(p.location), preferredLocations: p.preferredLocations.join(", "),
    skills: p.skills.join(", "), about: str(p.about), linkedinUrl: str(p.linkedinUrl), githubUrl: str(p.githubUrl),
    portfolioUrl: str(p.portfolioUrl), resumeUrl: str(p.resumeUrl),
  });
  const [status, setStatus] = useState<CandidateProfile["searchStatus"]>(p.searchStatus);
  const [modes, setModes] = useState(new Set(p.workModes));
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = (k: keyof typeof v) => (text: string) => setV((x) => ({ ...x, [k]: text }));
  const err = (k: string) => errors[k]?.[0];

  const save = async () => {
    setSaving(true);
    setError(null);
    setErrors({});
    try {
      const { name, ...rest } = v;
      await api("/profile", {
        method: "PATCH",
        body: { name, profile: { ...rest, searchStatus: status, workModes: WORK_MODES.filter((m) => modes.has(m)) } },
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      toast("Profile saved", "success");
      navigation.goBack();
    } catch (e) {
      if (e instanceof ApiError && e.fieldErrors) setErrors(e.fieldErrors);
      setError(errorMessage(e, "Couldn't save your profile."));
      setSaving(false);
    }
  };

  return (
    <FormScroll contentStyle={{ gap: 22 }}>
      <Muted>Only you can see this. Fill in what application forms keep asking, then copy it from your profile.</Muted>

      <Section title="About you">
        <Field label="Name" value={v.name} onChangeText={set("name")} error={err("name")} maxLength={100} />
        <Field
          label="Headline" value={v.headline} onChangeText={set("headline")} error={err("headline")} maxLength={160}
          hint="e.g. Senior Full-Stack Engineer · React, Node.js, AWS"
        />
        <Field label="Current title" value={v.currentTitle} onChangeText={set("currentTitle")} error={err("currentTitle")} maxLength={120} />
        <Field label="Current company" value={v.currentCompany} onChangeText={set("currentCompany")} error={err("currentCompany")} maxLength={120} />
        <View style={{ gap: 6 }}>
          <Text style={{ color: C.muted, fontSize: 12, fontWeight: "500" }}>Job search</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {SEARCH_STATUSES.map((s) => (
              <Chip key={s.key} label={s.label} color={s.color} active={status === s.key} onPress={() => setStatus(s.key)} />
            ))}
          </View>
        </View>
      </Section>

      <Section title="Experience, pay and notice">
        <View style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Field label="Experience (yrs)" value={v.experienceYears} onChangeText={set("experienceYears")} error={err("experienceYears")} keyboardType="decimal-pad" />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="Notice (days)" value={v.noticeDays} onChangeText={set("noticeDays")} error={err("noticeDays")} keyboardType="number-pad" hint="0 = immediate" />
          </View>
        </View>
        <View style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Field label="Current CTC (LPA)" value={v.currentCtcLpa} onChangeText={set("currentCtcLpa")} error={err("currentCtcLpa")} keyboardType="decimal-pad" />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="Expected CTC (LPA)" value={v.expectedCtcLpa} onChangeText={set("expectedCtcLpa")} error={err("expectedCtcLpa")} keyboardType="decimal-pad" />
          </View>
        </View>
      </Section>

      <Section title="Where and how">
        <Field label="Current location" value={v.location} onChangeText={set("location")} error={err("location")} maxLength={120} />
        <Field label="Preferred locations" value={v.preferredLocations} onChangeText={set("preferredLocations")} error={err("preferredLocations")} hint="Separate with commas" />
        <View style={{ gap: 6 }}>
          <Text style={{ color: C.muted, fontSize: 12, fontWeight: "500" }}>Work mode</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {WORK_MODES.map((m) => (
              <Chip
                key={m} label={m} active={modes.has(m)}
                onPress={() => setModes((cur) => { const next = new Set(cur); if (next.has(m)) next.delete(m); else next.add(m); return next; })}
              />
            ))}
          </View>
        </View>
      </Section>

      <Section title="Skills and summary">
        <Field label="Skills" value={v.skills} onChangeText={set("skills")} error={err("skills")} multiline hint="Separate with commas, most important first" />
        <Field label="About" value={v.about} onChangeText={set("about")} error={err("about")} multiline maxLength={3000} />
      </Section>

      <Section title="Links">
        <Field label="LinkedIn" value={v.linkedinUrl} onChangeText={set("linkedinUrl")} error={err("linkedinUrl")} autoCapitalize="none" keyboardType="url" placeholder="linkedin.com/in/you" />
        <Field label="GitHub" value={v.githubUrl} onChangeText={set("githubUrl")} error={err("githubUrl")} autoCapitalize="none" keyboardType="url" placeholder="github.com/you" />
        <Field label="Portfolio" value={v.portfolioUrl} onChangeText={set("portfolioUrl")} error={err("portfolioUrl")} autoCapitalize="none" keyboardType="url" />
        <Field label="Resume link" value={v.resumeUrl} onChangeText={set("resumeUrl")} error={err("resumeUrl")} autoCapitalize="none" keyboardType="url" hint="A shareable Drive / Dropbox link" />
      </Section>

      {error ? <ErrorBox message={error} /> : null}
      <Button title="Save profile" onPress={save} loading={saving} disabled={!v.name.trim()} />
    </FormScroll>
  );
}
