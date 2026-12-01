import Constants from "expo-constants";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useState } from "react";
import { Alert, Linking, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { apiUrl, errorMessage, getServerUrl, getToken } from "../api";
import { useAuth } from "../auth";
import { BrandIcon, type IconName } from "../components/BrandIcon";
import { useTabBarSpace } from "../components/TabBar";
import { Text } from "../components/Typography";
import { Button, ErrorBox, H1, Muted, PasswordField, Sheet, useToast } from "../components/ui";
import { useNav } from "../nav";
import { C, initials, trackLabel } from "../theme";

function Row({ icon, label, value, onPress, danger }: { icon: IconName; label: string; value?: string; onPress?: () => void; danger?: boolean }) {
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
      {onPress ? <BrandIcon name="chevron" size={16} color={C.faint} dot="transparent" /> : null}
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
  const bottom = useTabBarSpace();
  const { me, signOut, deleteAccount } = useAuth();
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState("");
  const [deleteErr, setDeleteErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!me) return null;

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
      await deleteAccount(password);
    } catch (e) {
      setDeleteErr(errorMessage(e, "Couldn't delete the account."));
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={["top"]}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 20, paddingBottom: bottom }}>
        <H1>Profile</H1>
        <View style={st.hero}>
          <View style={st.avatar}><Text style={{ color: C.primaryText, fontSize: 22, fontWeight: "700" }}>{initials(me.user.name)}</Text></View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: C.text, fontSize: 18, fontWeight: "700" }} numberOfLines={1}>{me.user.name}</Text>
            <Muted numberOfLines={1}>{me.user.email}</Muted>
            <View style={st.trackPill}><Text style={{ color: C.primary, fontSize: 11, fontWeight: "600" }}>{trackLabel(me.user.track)}</Text></View>
          </View>
        </View>

        <Group title="Plan">
          <Row icon="calendar" label="Calendar" onPress={() => nav.navigate("Calendar")} />
          <Row icon="inbox" label="Inbox" onPress={() => nav.navigate("Inbox")} />
          <Row icon="reminder" label="Reminders" onPress={() => nav.navigate("Reminders")} />
        </Group>

        <Group title="Your data">
          <Row icon="download" label={exporting ? "Preparing export…" : "Export applications (CSV)"} onPress={exporting ? undefined : exportCsv} />
          <Row icon="globe" label="Open JobTracker on the web" onPress={() => Linking.openURL(getServerUrl()).catch(() => toast("Couldn't open the browser.", "error"))} />
        </Group>
        <Muted style={{ fontSize: 12, marginTop: -12 }}>
          Goals, resume versions, saved portal logins, CSV import and backups are on the web app.
        </Muted>

        <Group title="Account">
          <Row icon="target" label="Career track" value={trackLabel(me.user.track)} />
          <Row icon="location" label="Time zone" value={me.user.timezone} />
          <Row icon="globe" label="Server" value={getServerUrl().replace(/^https?:\/\//, "")} />
          <Row icon="logout" label="Sign out" onPress={confirmSignOut} />
          <Row icon="trash" label="Delete account" danger onPress={() => { setPassword(""); setDeleteErr(null); setDeleting(true); }} />
        </Group>

        <View style={{ alignItems: "center", gap: 2, marginTop: 4 }}>
          <Text style={{ color: C.muted, fontSize: 12, fontWeight: "600" }}>JobTracker {version}</Text>
          <Muted style={{ fontSize: 11, color: C.faint }}>Manifest Your Next Job.</Muted>
        </View>
      </ScrollView>

      <Sheet visible={deleting} onClose={() => !busy && setDeleting(false)} title="Delete your account?">
        <View style={{ gap: 14 }}>
          <Muted style={{ lineHeight: 19 }}>
            This permanently deletes your account and everything in it: applications, interview rounds, activity, portals and saved logins. It can't be undone.
            Export your applications first if you want a copy.
          </Muted>
          <PasswordField label="Enter your password to confirm" value={password} onChangeText={setPassword} autoComplete="current-password" />
          {deleteErr ? <ErrorBox message={deleteErr} /> : null}
          <Button title="Delete account permanently" variant="danger" loading={busy} disabled={!password} onPress={doDelete} />
          <Button title="Cancel" variant="ghost" onPress={() => setDeleting(false)} disabled={busy} />
        </View>
      </Sheet>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  hero: { flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: C.surface, borderRadius: 18, borderWidth: 1, borderColor: C.border, padding: 16 },
  avatar: { width: 60, height: 60, borderRadius: 30, backgroundColor: C.primary, alignItems: "center", justifyContent: "center" },
  trackPill: { alignSelf: "flex-start", marginTop: 4, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: "rgba(43,255,136,0.1)" },
  groupTitle: { color: C.muted, fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.6, marginLeft: 4 },
  group: { backgroundColor: C.surface, borderRadius: 16, borderWidth: 1, borderColor: C.border, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  rowIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: C.surface2, alignItems: "center", justifyContent: "center" },
});
