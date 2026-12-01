import * as Haptics from "expo-haptics";
import { useState } from "react";
import { View } from "react-native";
import { api, ApiError, errorMessage } from "../api";
import { useAuth } from "../auth";
import { Button, Chip, ErrorBox, Field, FormScroll, Muted, useToast } from "../components/ui";
import { useNav } from "../nav";
import { STATUSES } from "../theme";

const WORK_MODES = ["Remote", "Hybrid", "On-site"];
const QUICK_STATUSES = ["applied", "saved", "interested", "recruiter_contacted", "online_assessment", "interview_scheduled"];

export function AddApplicationScreen() {
  const nav = useNav();
  const toast = useToast();
  const { me } = useAuth();
  const [company, setCompany] = useState("");
  const [title, setTitle] = useState("");
  const [location, setLocation] = useState("");
  const [workMode, setWorkMode] = useState<string | null>(null);
  const [jobUrl, setJobUrl] = useState("");
  const [status, setStatus] = useState("applied");
  const [portalId, setPortalId] = useState<string | null>(null);
  const [allPortals, setAllPortals] = useState(false);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    setError(null);
    setFieldErrors({});
    try {
      await api("/applications", {
        method: "POST",
        body: {
          company: company.trim(),
          title: title.trim(),
          status,
          location: location.trim() || undefined,
          workMode: workMode ?? undefined,
          jobUrl: jobUrl.trim() ? (/^https?:\/\//i.test(jobUrl.trim()) ? jobUrl.trim() : `https://${jobUrl.trim()}`) : undefined,
          portalId: portalId ?? undefined,
          notes: notes.trim() || undefined,
          dateApplied: status === "applied" ? me?.user.today : undefined,
        },
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      toast(status === "applied" ? `Applied to ${company.trim()}. +1 on today's square` : `Saved ${company.trim()}`);
      nav.goBack();
    } catch (e) {
      setError(errorMessage(e, "Couldn't save the application."));
      if (e instanceof ApiError) setFieldErrors(e.fieldErrors ?? {});
    } finally {
      setBusy(false);
    }
  };

  const portals = me?.options.portals ?? [];
  const roles = (me?.track.roles ?? []).filter((r) => !title || r.toLowerCase().includes(title.toLowerCase())).slice(0, 6);
  return (
    <FormScroll>
      <Field label="Company *" value={company} onChangeText={setCompany} placeholder="e.g. Acme Corp" error={fieldErrors.company?.[0]} autoFocus autoCapitalize="words" returnKeyType="next" />
      <View style={{ gap: 8 }}>
        <Field label="Job title *" value={title} onChangeText={setTitle} placeholder={me?.track.roles[0] ?? "Role title"} error={fieldErrors.title?.[0]} autoCapitalize="words" />
        {roles.length && !me?.track.roles.includes(title) ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {roles.map((r) => <Chip key={r} label={r} onPress={() => setTitle(r)} />)}
          </View>
        ) : null}
      </View>
      <View style={{ gap: 8 }}>
        <Muted>Status</Muted>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {STATUSES.filter((s) => QUICK_STATUSES.includes(s.key)).map((s) => (
            <Chip key={s.key} label={s.label} color={s.color} active={status === s.key} onPress={() => setStatus(s.key)} />
          ))}
        </View>
      </View>
      <View style={{ gap: 8 }}>
        <Muted>Source</Muted>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {(allPortals ? portals : portals.slice(0, 10)).map((p) => (
            <Chip key={p.id} label={p.name} active={portalId === p.id} onPress={() => setPortalId(portalId === p.id ? null : p.id)} />
          ))}
          {portals.length > 10 ? <Chip label={allPortals ? "Show less" : `+${portals.length - 10} more`} onPress={() => setAllPortals((v) => !v)} /> : null}
        </View>
      </View>
      <Field label="Location" value={location} onChangeText={setLocation} placeholder="City, or Remote" autoCapitalize="words" />
      <View style={{ flexDirection: "row", gap: 8 }}>
        {WORK_MODES.map((m) => <Chip key={m} label={m} active={workMode === m} onPress={() => setWorkMode(workMode === m ? null : m)} />)}
      </View>
      <Field label="Job link" value={jobUrl} onChangeText={setJobUrl} placeholder="https://…" autoCapitalize="none" keyboardType="url" autoCorrect={false} error={fieldErrors.jobUrl?.[0]} />
      <Field label="Notes" value={notes} onChangeText={setNotes} placeholder="Referral, salary, anything to remember" multiline />
      {error ? <ErrorBox message={error} /> : null}
      <Button title={status === "applied" ? "Add application" : "Save job"} icon="plus" onPress={save} loading={busy} disabled={!company.trim() || !title.trim()} />
      <Muted style={{ textAlign: "center", fontSize: 12 }}>Applications count toward today's heatmap square.</Muted>
    </FormScroll>
  );
}
