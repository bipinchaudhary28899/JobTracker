// Contacts: the people who can refer you or move things along (same as the web Contacts page).
// Kept simple: a list with search, and one form. A follow-up date puts the contact in the inbox.
import { useRoute, type RouteProp } from "@react-navigation/native";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, FlatList, Linking, Pressable, RefreshControl, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, ApiError, errorMessage, type Contact } from "../api";

import { Text } from "../components/Typography";
import { Button, Card, Chip, DateStepper, EmptyState, ErrorBox, ErrorState, Field, FormScroll, Loading, Muted, Toggle, useToast } from "../components/ui";
import { useNav, type RootStackParams } from "../nav";
import { C, fmtDate, themed } from "../theme";
import { useLoad } from "../useLoad";
import { LIST_PERF } from "../usePaged";

const RELATIONS: { key: Contact["relation"]; label: string }[] = [
  { key: "referrer", label: "Referrer" },
  { key: "recruiter", label: "Recruiter" },
  { key: "hiring_manager", label: "Hiring manager" },
  { key: "peer", label: "Peer / friend" },
  { key: "other", label: "Other" },
];
const REFERRAL: { key: Contact["referralStatus"]; label: string; color: string }[] = [
  { key: "none", label: "No referral", color: "#8b8b93" },
  { key: "to_ask", label: "To ask", color: "#FFD166" },
  { key: "asked", label: "Asked", color: "#8CC4FF" },
  { key: "referred", label: "Referred", color: "#2BFF88" },
  { key: "declined", label: "Declined", color: "#FF6B6B" },
];
const todayIso = () => new Date().toLocaleDateString("en-CA");

export function ContactsScreen() {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const { data, error, reload, refreshing, onRefresh } = useLoad(() => api<{ contacts: Contact[] }>("/contacts").then((r) => r.contacts), "Couldn't load your contacts.");
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const n = q.trim().toLowerCase();
    return n ? (data ?? []).filter((c) => [c.name, c.company, c.role].some((x) => x?.toLowerCase().includes(n))) : data ?? [];
  }, [data, q]);

  useEffect(() => {
    nav.setOptions({
      headerRight: () => (
        <Pressable onPress={() => nav.navigate("ContactEdit")} hitSlop={10} accessibilityRole="button" accessibilityLabel="Add contact">
          <Text style={{ color: C.primary, fontWeight: "600" }}>Add</Text>
        </Pressable>
      ),
    });
  }, [nav]);

  if (!data && error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const today = todayIso();

  return (
    <FlatList
      {...LIST_PERF}
      style={{ flex: 1, backgroundColor: C.bg }}
      data={shown}
      keyExtractor={(c) => c.id}
      contentContainerStyle={{ padding: 16, gap: 8, paddingBottom: insets.bottom + 32 }}
      refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.primary} colors={[C.primaryText]} progressBackgroundColor={C.primary} onRefresh={onRefresh} />}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View style={{ gap: 12, marginBottom: 4 }}>
          <Muted>People who can refer you or move things along. Set a follow-up date and it shows in your inbox.</Muted>
          {data.length ? (
            <TextInput value={q} onChangeText={setQ} placeholder="Search name or company" placeholderTextColor={C.faint} style={st.search} accessibilityLabel="Search contacts" />
          ) : null}
        </View>
      }
      renderItem={({ item: c }) => {
        const r = REFERRAL.find((x) => x.key === c.referralStatus) ?? REFERRAL[0];
        const due = !!c.nextFollowUp && c.nextFollowUp <= today && c.referralStatus !== "referred" && c.referralStatus !== "declined";
        return (
          <Pressable onPress={() => nav.navigate("ContactEdit", { id: c.id })} style={({ pressed }) => [st.row, pressed && { backgroundColor: C.surface2 }]}>
            <View style={st.avatar}><Text style={{ color: C.text, fontWeight: "700" }}>{c.name.trim().charAt(0).toUpperCase()}</Text></View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: C.text, fontWeight: "600" }} numberOfLines={1}>{c.name}</Text>
              <Muted style={{ fontSize: 12 }} numberOfLines={1}>
                {[c.role, c.company].filter(Boolean).join(" · ") || RELATIONS.find((x) => x.key === c.relation)?.label}
              </Muted>
              {c.nextFollowUp ? (
                <Text style={{ fontSize: 11, color: due ? C.warn : C.faint, fontWeight: due ? "600" : "400" }}>
                  {due ? "Follow up" : "Next"} {fmtDate(c.nextFollowUp)}
                </Text>
              ) : null}
            </View>
            {c.referralStatus !== "none" ? (
              <View style={[st.pill, { backgroundColor: `${r.color}22` }]}><Text style={{ color: r.color, fontSize: 11, fontWeight: "600" }}>{r.label}</Text></View>
            ) : null}
          </Pressable>
        );
      }}
      ListEmptyComponent={
        data.length ? (
          <Muted style={{ textAlign: "center", marginTop: 24 }}>No one matches that search.</Muted>
        ) : (
          <EmptyState icon="profile" title="No contacts yet"
            text="Add a friend at a company you like, a recruiter who reached out, or a hiring manager. Referrals get the most replies."
            action={{ label: "Add your first contact", onPress: () => nav.navigate("ContactEdit") }} />
        )
      }
    />
  );
}

export function ContactEditScreen() {
  const nav = useNav();
  const toast = useToast();
  const id = useRoute<RouteProp<RootStackParams, "ContactEdit">>().params?.id;
  const { data, error, reload } = useLoad<Contact | null>(async () => {
    if (!id) return null;
    const c = (await api<{ contacts: Contact[] }>("/contacts")).contacts.find((x) => x.id === id);
    if (!c) throw new ApiError("This contact no longer exists.", 404);
    return c;
  }, "Couldn't load this contact.");
  const today = todayIso();

  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [role, setRole] = useState("");
  const [relation, setRelation] = useState<Contact["relation"]>("referrer");
  const [referral, setReferral] = useState<Contact["referralStatus"]>("none");
  const [follow, setFollow] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [linkedin, setLinkedin] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Fill the form once when the contact loads (later refreshes keep the user's edits).
  const filled = useRef(false);
  useEffect(() => {
    if (!data || filled.current) return;
    filled.current = true;
    setName(data.name); setCompany(data.company ?? ""); setRole(data.role ?? "");
    setRelation(data.relation); setReferral(data.referralStatus); setFollow(data.nextFollowUp);
    setEmail(data.email ?? ""); setLinkedin(data.linkedinUrl ?? ""); setNotes(data.notes ?? "");
  }, [data]);

  if (id && !data && error) return <ErrorState message={error} onRetry={reload} />;
  if (id && !data) return <Loading />;

  const save = async () => {
    setSaving(true);
    setFormError(null);
    try {
      const li = linkedin.trim() && !/^https?:\/\//i.test(linkedin.trim()) ? `https://${linkedin.trim()}` : linkedin.trim();
      const body = { name: name.trim(), company: company.trim(), role: role.trim(), relation, referralStatus: referral, nextFollowUp: follow ?? "", email: email.trim(), linkedinUrl: li, notes: notes.trim() };
      if (id) await api(`/contacts/${id}`, { method: "PATCH", body });
      else await api("/contacts", { method: "POST", body });
      toast(id ? "Contact saved" : "Contact added", "success");
      nav.goBack();
    } catch (e) {
      setFormError(errorMessage(e, "Couldn't save the contact."));
    } finally {
      setSaving(false);
    }
  };

  const remove = () =>
    Alert.alert(`Delete ${data?.name ?? "contact"}?`, undefined, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete", style: "destructive",
        onPress: async () => {
          try {
            await api(`/contacts/${id}`, { method: "DELETE" });
            toast("Contact deleted");
            nav.goBack();
          } catch (e) {
            toast(errorMessage(e, "Couldn't delete the contact."), "error");
          }
        },
      },
    ]);

  return (
    <FormScroll>
      <Muted>Only the name is required.</Muted>
      <Field label="Name" value={name} onChangeText={setName} maxLength={120} placeholder="e.g. Priya Sharma" autoFocus={!id} />
      <Field label="Company" value={company} onChangeText={setCompany} maxLength={200} placeholder="e.g. Google" />
      <Field label="Their role" value={role} onChangeText={setRole} maxLength={200} placeholder="e.g. Senior SWE" />

      <Card style={{ gap: 10 }}>
        <Text style={{ color: C.text, fontWeight: "600" }}>Who they are</Text>
        <View style={st.chips}>{RELATIONS.map((r) => <Chip key={r.key} label={r.label} active={relation === r.key} onPress={() => setRelation(r.key)} />)}</View>
        <Text style={{ color: C.text, fontWeight: "600", marginTop: 4 }}>Referral</Text>
        <View style={st.chips}>{REFERRAL.map((r) => <Chip key={r.key} label={r.label} active={referral === r.key} onPress={() => setReferral(r.key)} />)}</View>
        {data?.askedOn ? <Muted style={{ fontSize: 12 }}>Asked on {fmtDate(data.askedOn)}.</Muted> : null}
      </Card>

      <Card style={{ gap: 10 }}>
        <Toggle label="Remind me to follow up" sub="Shows in your inbox on that day" value={follow !== null} onChange={(on) => setFollow(on ? (follow ?? addDaysIso(today, 3)) : null)} />
        {follow !== null ? <DateStepper value={follow} onChange={setFollow} today={today} max="2099-12-31" quick={[1, 3, 7]} /> : null}
      </Card>

      <Field label="Email (optional)" value={email} onChangeText={setEmail} maxLength={320} keyboardType="email-address" autoCapitalize="none" />
      <Field label="LinkedIn (optional)" value={linkedin} onChangeText={setLinkedin} maxLength={2000} autoCapitalize="none" placeholder="linkedin.com/in/..." />
      <Field label="Notes" value={notes} onChangeText={setNotes} maxLength={5000} multiline placeholder="How you know them, what you asked, what they said" />

      {formError ? <ErrorBox message={formError} /> : null}
      <Button title={id ? "Save" : "Add contact"} loading={saving} disabled={!name.trim()} onPress={save} />
      {id && (data?.email || data?.linkedinUrl) ? (
        <View style={{ flexDirection: "row", gap: 10 }}>
          {data?.email ? <Button title="Email" icon="globe" variant="outline" small style={{ flex: 1 }} onPress={() => Linking.openURL(`mailto:${data.email}`).catch(() => {})} /> : null}
          {data?.linkedinUrl ? <Button title="LinkedIn" icon="globe" variant="outline" small style={{ flex: 1 }} onPress={() => Linking.openURL(data.linkedinUrl!).catch(() => {})} /> : null}
        </View>
      ) : null}
      {id ? <Button title="Delete contact" variant="dangerOutline" small onPress={remove} /> : null}
    </FormScroll>
  );
}

function addDaysIso(day: string, n: number) {
  const d = new Date(day + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const st = themed(() => ({
  search: {
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11,
    color: C.text, fontSize: 15,
  },
  row: {
    flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.surface, borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth, borderColor: C.border, padding: 12,
  },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.surface2, alignItems: "center", justifyContent: "center" },
  pill: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
}));

