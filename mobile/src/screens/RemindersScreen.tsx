import { useEffect, useState } from "react";
import { Linking, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, errorMessage, type ReminderSettings } from "../api";
import { Text } from "../components/Typography";
import { Chip, ErrorState, Loading, Muted, Toggle, useToast } from "../components/ui";
import { disablePhoneReminders, enablePhoneReminders, phoneRemindersEnabled, syncReminders } from "../reminders";
import { C, themed } from "../theme";
import { useLoad } from "../useLoad";

function Group({ title, children, note }: { title: string; children: React.ReactNode; note?: string }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={st.groupTitle}>{title}</Text>
      <View style={st.group}>{children}</View>
      {note ? <Muted style={{ fontSize: 12, marginHorizontal: 4 }}>{note}</Muted> : null}
    </View>
  );
}

export function RemindersScreen() {
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { data, setData, error, reload } = useLoad(
    async () => (await api<{ reminders: ReminderSettings }>("/settings")).reminders,
    "Couldn't load your reminder settings.",
  );
  const [phone, setPhone] = useState<boolean | null>(null);

  useEffect(() => {
    phoneRemindersEnabled().then(setPhone);
  }, []);

  const update = async (patch: Partial<ReminderSettings>) => {
    if (!data) return;
    const prev = data;
    setData({ ...data, ...patch });
    try {
      const r = await api<{ reminders: ReminderSettings }>("/settings", { method: "PATCH", body: { reminders: patch } });
      setData(r.reminders);
      syncReminders().catch(() => {});
    } catch (e) {
      setData(prev);
      toast(errorMessage(e, "Couldn't save that setting."), "error");
    }
  };

  const togglePhone = async (on: boolean) => {
    if (on) {
      const ok = await enablePhoneReminders();
      if (!ok) {
        toast("Notifications are blocked. Allow them in Android settings.", "error");
        Linking.openSettings().catch(() => {});
        return;
      }
      setPhone(true);
      const n = await syncReminders().catch(() => 0);
      toast(n ? `Phone reminders on · ${n} scheduled` : "Phone reminders on");
    } else {
      await disablePhoneReminders();
      setPhone(false);
      toast("Phone reminders off", "info");
    }
  };

  if (!data && error) return <ErrorState message={error} onRetry={reload} />;
  if (!data || phone === null) return <Loading />;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, gap: 22, paddingBottom: insets.bottom + 32 }}>
      <Group title="On this phone" note="Reminders are scheduled on the device from your settings below. Nothing is tracked in the background.">
        <Toggle value={phone} onChange={togglePhone} label="Phone notifications" sub="Interviews, assessments, follow-ups and your daily goal" />
      </Group>

      <Group title="Remind me about">
        <Toggle value={data.followUps} onChange={(v) => update({ followUps: v })} label="Follow-ups" sub="When an application's follow-up date arrives" />
        <View style={st.sep} />
        <Toggle value={data.interviews} onChange={(v) => update({ interviews: v })} label="Upcoming interviews" sub="A day before and an hour before" />
        <View style={st.sep} />
        <Toggle value={data.assessments} onChange={(v) => update({ assessments: v })} label="Pending assessments" sub="Online assessments that are still open" />
        <View style={st.sep} />
        <Toggle value={data.noResponse} onChange={(v) => update({ noResponse: v })} label="No response" sub={`Applications quiet for ${data.noResponseDays} days`} />
        {data.noResponse ? (
          <View style={st.chips}>
            {[7, 14, 21, 30].map((n) => <Chip key={n} label={`${n} days`} active={data.noResponseDays === n} onPress={() => update({ noResponseDays: n })} />)}
          </View>
        ) : null}
      </Group>

      <Group title="Daily goal">
        <Toggle value={data.dailyGoal} onChange={(v) => update({ dailyGoal: v })} label="Daily goal reminder" sub={`If you've logged fewer than ${data.dailyGoalCount} steps by ${data.dailyReminderTime}`} />
        {data.dailyGoal ? (
          <>
            <Muted style={st.subLabel}>Steps per day</Muted>
            <View style={st.chips}>
              {[1, 2, 3, 5, 8].map((n) => <Chip key={n} label={String(n)} active={data.dailyGoalCount === n} onPress={() => update({ dailyGoalCount: n })} />)}
            </View>
            <Muted style={st.subLabel}>Remind me at</Muted>
            <View style={[st.chips, { paddingBottom: 12 }]}>
              {["09:00", "13:00", "19:00", "21:00"].map((t) => <Chip key={t} label={t} active={data.dailyReminderTime === t} onPress={() => update({ dailyReminderTime: t })} />)}
            </View>
          </>
        ) : null}
      </Group>

      <Group title="New applications" note="When you mark something as applied without a follow-up date, JobTracker sets one for you.">
        <Muted style={[st.subLabel, { paddingTop: 12 }]}>Default follow-up after</Muted>
        <View style={[st.chips, { paddingBottom: 12 }]}>
          {[3, 5, 7, 14].map((n) => <Chip key={n} label={`${n} days`} active={data.defaultFollowUpDays === n} onPress={() => update({ defaultFollowUpDays: n })} />)}
        </View>
      </Group>
    </ScrollView>
  );
}

const st = themed(() => ({
  groupTitle: { color: C.muted, fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.6, marginLeft: 4 },
  group: { backgroundColor: C.surface, borderRadius: 16, borderWidth: 1, borderColor: C.border, paddingHorizontal: 14 },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: C.border },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingBottom: 10 },
  subLabel: { fontSize: 12, paddingTop: 4, paddingBottom: 8 },
}));
