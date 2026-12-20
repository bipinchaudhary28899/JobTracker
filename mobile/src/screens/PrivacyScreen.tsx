// Privacy: consent record, nominee, sign-in log, sign out everywhere, contacting the
// privacy team and deleting the account (mirrors the web app's privacy-settings.tsx).
import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import { Alert, KeyboardAvoidingView, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, ApiError, errorMessage, privacyNoticeUrl } from "../api";
import { useAuth } from "../auth";
import { BrandIcon, type IconName } from "../components/BrandIcon";
import { Text } from "../components/Typography";
import { Button, Card, Chip, ErrorBox, ErrorState, Field, Loading, Muted, Sheet, useToast } from "../components/ui";
import { useNav } from "../nav";
import { C, themed } from "../theme";
import { useLoad } from "../useLoad";
import { downloadAndShare } from "./DataScreen";

type Privacy = {
  email: string; consentAt: string | null; nomineeName: string; nomineeEmail: string;
  recent: { id: string; label: string; when: string; device: string; ip: string | null }[];
};

const KINDS: { key: string; label: string }[] = [
  { key: "question", label: "A question" },
  { key: "access", label: "A copy of my data" },
  { key: "correction", label: "Correcting my data" },
  { key: "erasure", label: "Deleting my data" },
  { key: "nomination", label: "A nominee" },
  { key: "grievance", label: "A complaint" },
  { key: "other", label: "Something else" },
];

const first = (fe: Record<string, string[]> | undefined, k: string) => fe?.[k]?.[0];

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
      {value ? <Muted style={{ maxWidth: "45%", textAlign: "right" }} numberOfLines={1}>{value}</Muted> : null}
      {onPress ? <BrandIcon name="chevron" size={16} color={C.faint} dot="transparent" /> : null}
    </Pressable>
  );
}

function Group({ title, children, note }: { title: string; children: React.ReactNode; note?: string }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={st.groupTitle}>{title}</Text>
      <View style={st.group}>{children}</View>
      {note ? <Muted style={{ fontSize: 12, marginHorizontal: 4 }}>{note}</Muted> : null}
    </View>
  );
}

export function PrivacyScreen() {
  const toast = useToast();
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const { me, signOut, deleteAccount } = useAuth();
  const { data, error, reload, refreshing, onRefresh } = useLoad(
    async () => (await api<{ privacy: Privacy }>("/privacy")).privacy,
    "Couldn't load your privacy settings.",
  );

  // Nominee
  const [nominee, setNominee] = useState({ name: "", email: "" });
  const [nomineeTouched, setNomineeTouched] = useState(false);
  const [nomineeErr, setNomineeErr] = useState<Record<string, string[]>>({});
  const [savingNominee, setSavingNominee] = useState(false);
  // Sign out everywhere
  const [signingOut, setSigningOut] = useState(false);
  const [downloading, setDownloading] = useState(false);
  // Contact form
  const [req, setReq] = useState({ name: me?.user.name ?? "", email: me?.user.email ?? "", kind: "question", message: "" });
  const [reqErr, setReqErr] = useState<Record<string, string[]>>({});
  const [reqFormErr, setReqFormErr] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  // Delete account
  const [deleting, setDeleting] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState("");
  const [deleteErr, setDeleteErr] = useState<string | null>(null);
  const [busyDelete, setBusyDelete] = useState(false);

  useEffect(() => {
    if (data && !nomineeTouched) setNominee({ name: data.nomineeName ?? "", email: data.nomineeEmail ?? "" });
  }, [data, nomineeTouched]);

  if (!data && error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading />;

  const open = (url: string) =>
    WebBrowser.openBrowserAsync(url).catch(() => Linking.openURL(url).catch(() => toast("Couldn't open the browser.", "error")));

  const saveNominee = async (value = nominee) => {
    setSavingNominee(true);
    setNomineeErr({});
    try {
      await api("/privacy", { method: "PUT", body: { nomineeName: value.name.trim(), nomineeEmail: value.email.trim() } });
      setNominee(value);
      setNomineeTouched(false);
      toast(value.name.trim() ? "Nominee saved" : "Nominee removed");
      reload();
    } catch (e) {
      if (e instanceof ApiError && e.fieldErrors) setNomineeErr(e.fieldErrors);
      toast(errorMessage(e, "Couldn't reach the server. Nothing was changed."), "error");
    } finally {
      setSavingNominee(false);
    }
  };

  const downloadMyData = async () => {
    setDownloading(true);
    try {
      const shared = await downloadAndShare({
        path: "/api/backup", filename: `jobtracker-backup-${me?.user.today ?? "data"}.json`,
        mimeType: "application/json", title: "Download my data", uti: "public.json",
      });
      if (!shared) toast("Saved the file, but sharing isn't available on this device.", "info");
    } catch (e) {
      toast(errorMessage(e, "Couldn't download your data. Try again."), "error");
    } finally {
      setDownloading(false);
    }
  };

  const signOutEverywhere = () =>
    Alert.alert(
      "Sign out everywhere?",
      "Sign out on every device, including this one? AI connections stay connected; disconnect them under AI connections if needed.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Sign out everywhere", style: "destructive",
          onPress: async () => {
            setSigningOut(true);
            try {
              await api("/privacy/sign-out-everywhere", { method: "POST" });
              await signOut();
            } catch (e) {
              setSigningOut(false);
              toast(errorMessage(e, "Couldn't sign out everywhere. Try again."), "error");
            }
          },
        },
      ],
    );

  const sendRequest = async () => {
    setReqFormErr(null);
    const local: Record<string, string[]> = {};
    if (!req.name.trim()) local.name = ["Enter your name."];
    if (!/^\S+@\S+\.\S+$/.test(req.email.trim())) local.email = ["Enter an email we can reply to."];
    if (req.message.trim().length < 10) local.message = ["Tell us a little more (at least 10 characters)."];
    setReqErr(local);
    if (Object.keys(local).length) return;
    setSending(true);
    try {
      await api("/privacy/requests", {
        method: "POST",
        body: { name: req.name.trim(), email: req.email.trim(), kind: req.kind, message: req.message.trim() },
      });
      setSent(true);
      setReq({ ...req, message: "" });
      toast("Message sent");
    } catch (e) {
      if (e instanceof ApiError && e.fieldErrors) setReqErr(e.fieldErrors);
      setReqFormErr(errorMessage(e, "We couldn't send that. Try again in a moment."));
    } finally {
      setSending(false);
    }
  };

  const doDelete = async () => {
    setBusyDelete(true);
    setDeleteErr(null);
    try {
      await deleteAccount(confirmEmail);
    } catch (e) {
      setDeleteErr(errorMessage(e, "Couldn't delete the account."));
      setBusyDelete(false);
    }
  };

  const savedNominee = !!(data.nomineeName || data.nomineeEmail);

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: C.bg }} keyboardVerticalOffset={64}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, gap: 22, paddingBottom: insets.bottom + 32 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.primary} colors={[C.primary]} />}
      >
        <Muted>Your rights under India's Digital Personal Data Protection Act, in one place.</Muted>

        <Group title="Privacy notice" note={data.consentAt ? `You agreed to the current notice on ${data.consentAt}.` : "You haven't agreed to the current notice yet."}>
          <Row icon="notes" label="Read the privacy notice" onPress={() => open(privacyNoticeUrl("en"))} />
          <Row icon="globe" label="हिंदी में पढ़ें" onPress={() => open(privacyNoticeUrl("hi"))} />
        </Group>

        <Group title="Your data" note="Correct your data by editing it where it appears: applications, portals, your job profile, or your name in Settings.">
          <Row icon="download" label={downloading ? "Preparing…" : "Download my data (JSON)"} onPress={downloading ? undefined : downloadMyData} />
          <Row icon="settings" label="More export formats" onPress={() => nav.navigate("Data")} />
        </Group>

        <View style={{ gap: 8 }}>
          <Text style={st.groupTitle}>Nominee</Text>
          <Card style={{ gap: 12 }}>
            <Muted>If you die or can't act for yourself, this person can ask us to correct or delete your data. They don't get access to your account.</Muted>
            <Field
              label="Nominee's name" value={nominee.name} maxLength={120} autoCapitalize="words"
              onChangeText={(name) => { setNominee({ ...nominee, name }); setNomineeTouched(true); }}
              error={first(nomineeErr, "nomineeName")}
            />
            <Field
              label="Nominee's email" value={nominee.email} autoCapitalize="none" autoCorrect={false} keyboardType="email-address"
              onChangeText={(email) => { setNominee({ ...nominee, email }); setNomineeTouched(true); }}
              error={first(nomineeErr, "nomineeEmail")}
            />
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Button title="Save" variant="outline" small loading={savingNominee} onPress={() => saveNominee()} style={{ flex: 1 }} />
              {savedNominee ? (
                <Button
                  title="Remove" variant="ghost" small disabled={savingNominee}
                  onPress={() => saveNominee({ name: "", email: "" })}
                />
              ) : null}
            </View>
          </Card>
        </View>

        <View style={{ gap: 8 }}>
          <Text style={st.groupTitle}>Recent account activity</Text>
          <View style={st.group}>
            {data.recent.length === 0 ? (
              <Muted style={{ padding: 14 }}>Nothing recorded yet.</Muted>
            ) : (
              data.recent.map((r) => (
                <View key={r.id} style={st.logRow}>
                  <Text style={{ color: C.text, fontSize: 14 }}>
                    {r.label}<Text style={{ color: C.muted, fontSize: 14 }}> · {r.device}</Text>
                  </Text>
                  <Muted style={{ fontSize: 12 }}>{r.when}{r.ip ? ` · ${r.ip}` : ""}</Muted>
                </View>
              ))
            )}
          </View>
          <Muted style={{ fontSize: 12, marginHorizontal: 4 }}>
            Sign-ins and account events from the last year. If you don't recognise one, sign out everywhere.
          </Muted>
          <Button title="Sign out everywhere" icon="logout" variant="outline" loading={signingOut} onPress={signOutEverywhere} />
        </View>

        <View style={{ gap: 8 }}>
          <Text style={st.groupTitle}>Contact the privacy team</Text>
          <Card style={{ gap: 12 }}>
            <Muted>
              Questions, requests or complaints. We reply by email within 30 days. If you're not satisfied, you can complain to the Data Protection Board of India.
            </Muted>
            {sent ? (
              <View style={st.sent}>
                <BrandIcon name="offer" size={18} color={C.primary} dot="transparent" />
                <Text style={{ color: C.text, fontSize: 13, flex: 1, lineHeight: 18 }}>
                  Thanks. We've got your message and will reply by email within 30 days.
                </Text>
              </View>
            ) : null}
            <Field
              label="Your name" value={req.name} maxLength={120} autoCapitalize="words" autoComplete="name"
              onChangeText={(name) => setReq({ ...req, name })} error={first(reqErr, "name")}
            />
            <Field
              label="Your email" value={req.email} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email"
              onChangeText={(email) => setReq({ ...req, email })} error={first(reqErr, "email")}
            />
            <View style={{ gap: 8 }}>
              <Text style={st.label}>What is this about?</Text>
              <View style={st.chips}>
                {KINDS.map((k) => <Chip key={k.key} label={k.label} active={req.kind === k.key} onPress={() => setReq({ ...req, kind: k.key })} />)}
              </View>
              {first(reqErr, "kind") ? <Text style={st.err}>{first(reqErr, "kind")}</Text> : null}
            </View>
            <Field
              label="Message" value={req.message} maxLength={4000} multiline style={{ minHeight: 120 }}
              placeholder="Tell us what you need. If it's about an account, include its email address."
              onChangeText={(message) => { setReq({ ...req, message }); setSent(false); }} error={first(reqErr, "message")}
            />
            {reqFormErr ? <ErrorBox message={reqFormErr} /> : null}
            <Button title="Send" icon="applied" loading={sending} onPress={sendRequest} />
          </Card>
        </View>

        <View style={st.dangerCard}>
          <Text style={{ color: C.text, fontSize: 15, fontWeight: "600" }}>Delete account</Text>
          <Muted>Withdraws your consent and erases your account and everything in it, right away.</Muted>
          <Button
            title="Delete account" icon="trash" variant="dangerOutline" small style={{ alignSelf: "flex-start", marginTop: 4 }}
            onPress={() => { setConfirmEmail(""); setDeleteErr(null); setDeleting(true); }}
          />
        </View>
      </ScrollView>

      <Sheet visible={deleting} onClose={() => !busyDelete && setDeleting(false)} title="Delete your account and all of its data?">
        <View style={{ gap: 14 }}>
          <Muted style={{ lineHeight: 19 }}>
            Your applications, portals and saved passwords, interviews, activity, job profile, AI connections and settings are erased at once
            and can't be recovered. Download a backup first if you want to keep a copy. Only the one-year security log of sign-ins stays, as the law requires.
          </Muted>
          <Field
            label="Type your registered email to confirm"
            value={confirmEmail} onChangeText={setConfirmEmail} placeholder="you@example.com"
            autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="off"
          />
          {deleteErr ? <ErrorBox message={deleteErr} /> : null}
          <Button title="Delete everything" icon="trash" variant="danger" loading={busyDelete} disabled={!confirmEmail.trim()} onPress={doDelete} />
          <Button title="Keep my account" variant="ghost" onPress={() => setDeleting(false)} disabled={busyDelete} />
        </View>
      </Sheet>
    </KeyboardAvoidingView>
  );
}

const st = themed(() => ({
  groupTitle: { color: C.muted, fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.6, marginLeft: 4 },
  group: { backgroundColor: C.surface, borderRadius: 16, borderWidth: 1, borderColor: C.border, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  rowIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: C.surface2, alignItems: "center", justifyContent: "center" },
  logRow: { paddingHorizontal: 14, paddingVertical: 10, gap: 2, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  label: { color: C.muted, fontSize: 12, fontWeight: "500" },
  err: { color: C.danger, fontSize: 12 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  sent: { flexDirection: "row", gap: 10, alignItems: "flex-start", backgroundColor: "rgba(43,255,136,0.08)", borderRadius: 12, padding: 12 },
  dangerCard: { gap: 6, borderWidth: 1, borderColor: "rgba(255,90,95,0.3)", borderRadius: 16, padding: 14 },
}));
