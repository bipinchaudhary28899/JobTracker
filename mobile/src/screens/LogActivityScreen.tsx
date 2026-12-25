import * as Haptics from "expo-haptics";
import { useState } from "react";
import { View } from "react-native";
import { useRoute, type RouteProp } from "@react-navigation/native";
import { api, ApiError, errorMessage } from "../api";
import { useAuth } from "../auth";
import { Button, Chip, DateStepper, ErrorBox, Field, FormScroll, Muted, useToast } from "../components/ui";
import { useNav, type RootStackParams } from "../nav";
import { ACTIVITY_TYPES, relDay } from "../theme";

const QTY = new Set(["applied", "saved_job", "searched_jobs"]);
const PORTAL = new Set(["explored_portal", "searched_jobs", "applied", "saved_job"]);
const PLACEHOLDERS: Record<string, string> = {
  explored_portal: "Explored LinkedIn for new openings",
  searched_jobs: "Found 5 relevant jobs on Naukri",
  saved_job: "Saved 3 openings to apply tomorrow",
  applied: "Applied to 2 companies",
  followed_up: "Followed up with the recruiter at Acme",
  recruiter_outreach: "Messaged 3 recruiters on LinkedIn",
  assessment: "Completed the online assessment",
  interview: "Attended the technical interview",
  interview_prep: "Practised interview questions for 45 minutes",
  resume_update: "Tailored my resume for backend roles",
  profile_update: "Updated my LinkedIn headline",
};

export function LogActivityScreen() {
  const nav = useNav();
  const toast = useToast();
  const params = useRoute<RouteProp<RootStackParams, "LogActivity">>().params ?? {};
  const { me } = useAuth();
  const today = me?.user.today ?? new Date().toISOString().slice(0, 10);
  const [type, setType] = useState<string>(params.type ?? "explored_portal");
  const [title, setTitle] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [minutes, setMinutes] = useState("");
  const [day, setDay] = useState(params.day ?? today);
  const [portalId, setPortalId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const placeholder = PLACEHOLDERS[type] ?? "What did you do?";
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await api("/activities", {
        method: "POST",
        body: {
          type,
          title: title.trim() || placeholder,
          day,
          quantity: QTY.has(type) ? Math.max(1, Number(quantity) || 1) : undefined,
          durationMinutes: minutes ? Number(minutes) : undefined,
          portalId: PORTAL.has(type) && portalId ? portalId : undefined,
        },
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      toast(`Logged for ${relDay(day, today).toLowerCase()}`);
      nav.goBack();
    } catch (e) {
      setError(e instanceof ApiError ? e.fieldErrors?.title?.[0] ?? e.message : errorMessage(e, "Couldn't save."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormScroll>
      <View style={{ gap: 8 }}>
        <Muted>What kind of step?</Muted>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {ACTIVITY_TYPES.map((a) => <Chip key={a.key} label={a.short} color={a.color} active={type === a.key} onPress={() => setType(a.key)} />)}
        </View>
      </View>
      <Field label="What did you do?" value={title} onChangeText={setTitle} placeholder={placeholder} hint="Leave blank to use the example text." />
      <View style={{ gap: 8 }}>
        <Muted>When</Muted>
        <DateStepper value={day} onChange={setDay} today={today} />
      </View>
      <View style={{ flexDirection: "row", gap: 10 }}>
        {QTY.has(type) ? <View style={{ flex: 1 }}><Field label="How many" value={quantity} onChangeText={setQuantity} keyboardType="number-pad" maxLength={3} /></View> : null}
        <View style={{ flex: 1 }}><Field label="Minutes (optional)" value={minutes} onChangeText={setMinutes} keyboardType="number-pad" placeholder="30" maxLength={4} /></View>
      </View>
      {PORTAL.has(type) ? (
        <View style={{ gap: 8 }}>
          <Muted>Portal (optional)</Muted>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {(me?.options.portals ?? []).slice(0, 14).map((p) => (
              <Chip key={p.id} label={p.name} active={portalId === p.id} onPress={() => setPortalId(portalId === p.id ? null : p.id)} />
            ))}
          </View>
        </View>
      ) : null}
      {error ? <ErrorBox message={error} /> : null}
      <Button title="Log activity" icon="activity" onPress={save} loading={busy} />
    </FormScroll>
  );
}
