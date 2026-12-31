// Admin console: the web app's /admin/manage page (src/components/admin/console.tsx) on a phone.
// The panel has its own username and password: GET /admin answers 403 admin_login_required until they are given.
// How people are doing (Overview and People) is on the website only.
import { useEffect, useRef, useState } from "react";
import { Alert, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, ApiError, errorMessage, setAdminToken } from "../api";
import { BrandIcon } from "../components/BrandIcon";
import { Text } from "../components/Typography";
import { Button, Card, Chip, ErrorBox, ErrorState, Field, Loading, Muted, PasswordField, Toggle, useToast } from "../components/ui";
import { C, themed } from "../theme";
import { useLoad } from "../useLoad";

// ---- Types (src/lib/admin.ts getAdminData + features)
type Feature = { key: string; label: string; description: string };
type Overview = {
  users: number; premium: number; signups_7d: number; active_7d: number; applications: number;
  privacy_open: number; privacy_overdue: number; upgrades_open: number;
};
type Account = {
  id: string; email: string; name: string; role: string; plan: string; consented: boolean;
  applications: number; joined: string; lastSeen: string; self: boolean;
};
type Upgrade = { id: string; email: string; name: string; plan: string; feature: string | null; note: string | null; status: string; when: string };
type PrivacyReq = {
  id: string; name: string; email: string; kind: string; message: string; status: string; response: string;
  signedIn: boolean; when: string; due: string; legalDue: string; overdue: boolean;
};
type LogRow = { id: string; admin: string; action: string; target: string | null; detail: string; when: string };
type AdminData = {
  overview: Overview; billing: { paymentsEnabled: boolean; premiumFeatures: string[] }; search: string;
  accounts: Account[]; upgrades: Upgrade[]; privacy: PrivacyReq[]; log: LogRow[]; features: Feature[];
};
type Loaded = { admin: false } | { admin: true; d: AdminData };
type Run = (body: Record<string, unknown>, success: string, key: string) => Promise<boolean>;

const RESPONSE_DAYS = 30; // src/lib/privacy.ts
const KIND_LABEL: Record<string, string> = {
  question: "Question", access: "Copy of data", correction: "Correction", erasure: "Erasure",
  nomination: "Nominee", grievance: "Grievance", other: "Other",
};
const STATUS_LABEL: Record<string, string> = { open: "Open", in_progress: "In progress", closed: "Closed" };
const num = (n: number) => Number(n).toLocaleString("en-IN");

export function AdminScreen() {
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [searching, setSearching] = useState(false);
  const [pending, setPending] = useState<string | null>(null);

  const { data, error, reload, refreshing, onRefresh } = useLoad<Loaded>(async () => {
    try {
      const d = await api<AdminData>(`/admin${search ? `?q=${encodeURIComponent(search)}` : ""}`);
      return { admin: true, d };
    } catch (e) {
      if (e instanceof ApiError && e.code === "admin_login_required") return { admin: false };
      throw e;
    }
  }, "Couldn't load the admin console.");

  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    setSearching(true);
    reload().finally(() => setSearching(false));
  }, [search, reload]);

  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />;
  if (!data.admin) {
    return (
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 32 }}
        keyboardShouldPersistTaps="handled"
      >
        <AdminLogin onDone={reload} />
      </ScrollView>
    );
  }

  const d = data.d;
  const o = d.overview;

  /** Runs an admin action with a toast either way, then reloads. */
  const run: Run = async (body, success, key) => {
    setPending(key);
    try {
      await api("/admin", { method: "POST", body });
      toast(success);
      await reload();
      return true;
    } catch (e) {
      toast(errorMessage(e, "Couldn't reach the server. Nothing was changed."), "error");
      return false;
    } finally {
      setPending(null);
    }
  };

  const stats: { label: string; value: number; warn?: boolean; note?: string }[] = [
    { label: "Accounts", value: o.users },
    { label: "Premium", value: o.premium },
    { label: "New in 7 days", value: o.signups_7d },
    { label: "Active in 7 days", value: o.active_7d },
    { label: "Applications tracked", value: o.applications },
    { label: "Upgrade requests", value: o.upgrades_open },
    { label: "Privacy requests open", value: o.privacy_open, warn: o.privacy_overdue > 0 },
    { label: "Privacy requests overdue", value: o.privacy_overdue, warn: o.privacy_overdue > 0 },
  ];

  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: insets.bottom + 32 }}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.primary} colors={[C.primaryText]} progressBackgroundColor={C.primary} onRefresh={onRefresh} />}
    >
      <Muted style={{ lineHeight: 19 }}>
        The premium switch, accounts and requests. How people are doing is on the website, under Admin. Admins never see anyone's companies, notes or saved passwords.
      </Muted>

      <View style={{ gap: 10 }}>
        {[0, 2, 4, 6].map((i) => (
          <View key={i} style={{ flexDirection: "row", gap: 10 }}>
            {stats.slice(i, i + 2).map((s) => (
              <Card key={s.label} style={[{ flex: 1, padding: 12, gap: 4 }, s.warn && { borderColor: "rgba(255,90,95,0.5)" }]}>
                <Text style={st.statLabel} numberOfLines={2}>{s.label}</Text>
                <Text style={[st.tab, { color: s.warn ? C.danger : C.text, fontSize: 24, fontWeight: "700" }]}>{num(s.value)}</Text>
              </Card>
            ))}
          </View>
        ))}
      </View>

      <Billing key={JSON.stringify(d.billing)} initial={d.billing} features={d.features} freeUsers={o.users - o.premium} run={run} pending={pending} />
      <Upgrades rows={d.upgrades} features={d.features} run={run} pending={pending} />
      <Privacy rows={d.privacy} run={run} pending={pending} />

      <Section title="Accounts" description="Newest first, up to 100. Last seen comes from the security log (kept one year).">
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Field
              label="Search accounts"
              placeholder="Name or email"
              value={query}
              onChangeText={setQuery}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              onSubmitEditing={() => setSearch(query.trim())}
            />
          </View>
          <Button title="Search" icon="search" variant="outline" loading={searching} onPress={() => setSearch(query.trim())} />
        </View>
        {d.search ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Muted style={{ flex: 1 }}>{d.accounts.length} match{d.accounts.length === 1 ? "" : "es"} for "{d.search}"</Muted>
            <Button title="Clear" variant="ghost" small onPress={() => { setQuery(""); setSearch(""); }} />
          </View>
        ) : null}
        {d.accounts.length === 0 ? (
          <Muted>No accounts match.</Muted>
        ) : (
          <View>
            {d.accounts.map((u, i) => (
              <AccountRow key={u.id} u={u} last={i === d.accounts.length - 1} run={run} pending={pending} />
            ))}
          </View>
        )}
      </Section>

      <Section title="Admin activity" description="Every change made on this page, newest first.">
        {d.log.length === 0 ? (
          <Muted>Nothing yet.</Muted>
        ) : (
          <View style={{ gap: 10 }}>
            {d.log.map((l) => (
              <View key={l.id} style={{ gap: 2 }}>
                <View style={{ flexDirection: "row", gap: 8, alignItems: "baseline" }}>
                  <Text style={{ color: C.text, fontSize: 13, fontWeight: "600", flex: 1 }} numberOfLines={1}>{l.action.replace(/_/g, " ")}</Text>
                  <Text style={[st.tab, { color: C.muted, fontSize: 12 }]}>{l.when}</Text>
                </View>
                <Muted style={{ fontSize: 12 }} numberOfLines={1}>{l.admin}</Muted>
                <Text style={st.mono} numberOfLines={2}>{l.detail}</Text>
              </View>
            ))}
          </View>
        )}
      </Section>
    </ScrollView>
  );
}

// ---- Sections

/** The panel's own sign-in, apart from the account's. */
function AdminLogin({ onDone }: { onDone: () => Promise<unknown> }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ token: string }>("/admin/login", { method: "POST", body: { username, password } });
      setAdminToken(r.token);
      await onDone();
    } catch (e) {
      setError(errorMessage(e, "Couldn't sign in. Try again."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section title="Admin sign-in" description="The panel has its own username and password. Your JobTracker sign-in doesn't work here.">
      {error ? <ErrorBox message={error} /> : null}
      <Field label="Username" value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} autoComplete="off" />
      <PasswordField label="Password" value={password} onChangeText={setPassword} autoCapitalize="none" onSubmitEditing={submit} />
      <Button title="Sign in" loading={busy} disabled={!username.trim() || !password} onPress={submit} />
    </Section>
  );
}

function Section({ title, description, aside, children }: { title: string; description?: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: C.text, fontSize: 15, fontWeight: "700" }} accessibilityRole="header">{title}</Text>
          {description ? <Muted style={{ lineHeight: 18 }}>{description}</Muted> : null}
        </View>
        {aside}
      </View>
      {children}
    </Card>
  );
}

function Pill({ label, tone = "muted" }: { label: string; tone?: "primary" | "muted" | "danger" | "outline" }) {
  const color = tone === "primary" ? C.primary : tone === "danger" ? C.danger : tone === "outline" ? C.text : C.muted;
  const bg = tone === "primary" ? "rgba(43,255,136,0.12)" : tone === "danger" ? "rgba(255,90,95,0.12)" : tone === "outline" ? "transparent" : C.surface2;
  const border = tone === "primary" ? "rgba(43,255,136,0.35)" : tone === "danger" ? "rgba(255,90,95,0.4)" : C.border;
  return (
    <View style={[st.pill, { backgroundColor: bg, borderColor: border }]}>
      <Text style={{ color, fontSize: 11, fontWeight: "600" }} numberOfLines={1}>{label}</Text>
    </View>
  );
}

function Check({ on }: { on: boolean }) {
  return (
    <View style={[st.box, on && { backgroundColor: C.primary, borderColor: C.primary }]}>
      {on ? <Text style={{ color: C.primaryText, fontSize: 13, fontWeight: "700", lineHeight: 15 }}>✓</Text> : null}
    </View>
  );
}

function Billing({
  initial, features, freeUsers, run, pending,
}: { initial: AdminData["billing"]; features: Feature[]; freeUsers: number; run: Run; pending: string | null }) {
  const [enabled, setEnabled] = useState(initial.paymentsEnabled);
  const [picked, setPicked] = useState<string[]>(initial.premiumFeatures);
  const busy = pending === "billing";
  const changed = enabled !== initial.paymentsEnabled || picked.slice().sort().join() !== initial.premiumFeatures.slice().sort().join();
  const locking = enabled && picked.length > 0;
  // Turning gating on (or locking more features) affects people now, so confirm it first.
  const newlyLocked = locking && (!initial.paymentsEnabled || picked.some((k) => !initial.premiumFeatures.includes(k)));
  const toggle = (k: string) => setPicked((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]));
  const save = () => run({ action: "billing", paymentsEnabled: enabled, premiumFeatures: picked }, "Saved. It applies right away.", "billing");
  const onSave = () => {
    if (!newlyLocked) return void save();
    const names = picked.map((k) => features.find((f) => f.key === k)?.label).filter(Boolean).join(", ");
    Alert.alert(
      "Lock these features for free accounts?",
      `${names} will need Premium for ${num(freeUsers)} free ${freeUsers === 1 ? "account" : "accounts"}, starting now. They keep their data and can still export or delete it.`,
      [{ text: "Cancel", style: "cancel" }, { text: "Turn on", style: "destructive", onPress: () => void save() }],
    );
  };

  return (
    <Section
      title="Payments and premium"
      description="Off: every feature is free for everyone. On: the features ticked below need the Premium plan. There's no checkout yet; people ask for Premium and you grant it under Upgrade requests."
      aside={<Pill label={initial.paymentsEnabled ? "Payments on" : "Payments off"} tone={initial.paymentsEnabled ? "primary" : "muted"} />}
    >
      <View style={st.inset}>
        <Toggle value={enabled} onChange={setEnabled} label="Payments" sub="Master switch for premium features. Admins always have everything." disabled={busy} />
      </View>
      <View style={{ gap: 2 }}>
        <Text style={{ color: C.text, fontSize: 14, fontWeight: "600" }}>Premium features</Text>
        <Muted style={{ fontSize: 12 }}>Data export, account deletion and privacy controls are always free, by law.</Muted>
      </View>
      <View style={{ gap: 8 }}>
        {features.map((f) => {
          const on = picked.includes(f.key);
          return (
            <Pressable
              key={f.key}
              onPress={() => !busy && toggle(f.key)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on, disabled: busy }}
              accessibilityLabel={f.label}
              style={({ pressed }) => [st.feature, on && { borderColor: "rgba(43,255,136,0.6)", backgroundColor: "rgba(43,255,136,0.05)" }, pressed && { opacity: 0.85 }]}
            >
              <Check on={on} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: C.text, fontSize: 14, fontWeight: "600" }}>{f.label}</Text>
                <Muted style={{ fontSize: 12 }}>{f.description}</Muted>
              </View>
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Button title="Save" onPress={onSave} disabled={!changed} loading={busy} style={{ minWidth: 110 }} />
        <View style={{ flex: 1, gap: 2 }}>
          {changed ? <Muted style={{ fontSize: 12 }}>Unsaved changes</Muted> : null}
          {!enabled && picked.length > 0 ? <Muted style={{ fontSize: 12 }}>Ticked features stay free while payments are off.</Muted> : null}
        </View>
      </View>
    </Section>
  );
}

function Upgrades({ rows, features, run, pending }: { rows: Upgrade[]; features: Feature[]; run: Run; pending: string | null }) {
  const label = (k: string | null) => (k ? features.find((f) => f.key === k)?.label ?? k : "Premium");
  const decline = (r: Upgrade) =>
    Alert.alert(`Decline ${r.name}'s request?`, "They stay on their current plan and can ask again later.", [
      { text: "Cancel", style: "cancel" },
      { text: "Decline", style: "destructive", onPress: () => void run({ action: "resolve_upgrade", id: r.id, grant: false }, "Request declined.", `up-${r.id}-no`) },
    ]);
  return (
    <Section title="Upgrade requests" description="People who asked for Premium. Granting switches their plan at once.">
      {rows.length === 0 ? (
        <Muted>No requests yet.</Muted>
      ) : (
        <View>
          {rows.map((r, i) => (
            <View key={r.id} style={[st.row, i === rows.length - 1 && { borderBottomWidth: 0 }]}>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={{ color: C.text, fontSize: 14, fontWeight: "600" }} numberOfLines={1}>{r.name}</Text>
                <Muted style={{ fontSize: 12 }} numberOfLines={1}>{r.email}</Muted>
                <Muted style={{ fontSize: 12 }}>{label(r.feature)} · {r.when}{r.note ? ` · “${r.note}”` : ""}</Muted>
              </View>
              {r.status === "open" ? (
                <View style={{ gap: 6 }}>
                  <Button
                    title="Grant" small loading={pending === `up-${r.id}-yes`} disabled={!!pending}
                    onPress={() => void run({ action: "resolve_upgrade", id: r.id, grant: true }, `${r.name} is on Premium now.`, `up-${r.id}-yes`)}
                  />
                  <Button title="Decline" small variant="outline" loading={pending === `up-${r.id}-no`} disabled={!!pending} onPress={() => decline(r)} />
                </View>
              ) : (
                <Pill label={r.status === "granted" ? "Granted" : "Declined"} tone={r.status === "granted" ? "primary" : "muted"} />
              )}
            </View>
          ))}
        </View>
      )}
    </Section>
  );
}

function Privacy({ rows, run, pending }: { rows: PrivacyReq[]; run: Run; pending: string | null }) {
  return (
    <Section
      title="Privacy requests"
      description={`Sent from the privacy notice page. Answer by email, then record what you did here. We promise a reply within ${RESPONSE_DAYS} days; the DPDP Rules allow at most 90.`}
    >
      {rows.length === 0 ? <Muted>No requests yet.</Muted> : <View style={{ gap: 12 }}>{rows.map((r) => <PrivacyItem key={`${r.id}-${r.status}-${r.response}`} r={r} run={run} pending={pending} />)}</View>}
    </Section>
  );
}

function PrivacyItem({ r, run, pending }: { r: PrivacyReq; run: Run; pending: string | null }) {
  const toast = useToast();
  const [status, setStatus] = useState(r.status);
  const [response, setResponse] = useState(r.response);
  const key = `pr-${r.id}`;
  const changed = status !== r.status || response !== r.response;
  return (
    <View style={[st.inset, { gap: 10, paddingVertical: 12 }, r.overdue && { borderColor: "rgba(255,90,95,0.5)" }]}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
        <Pill label={KIND_LABEL[r.kind] ?? r.kind} tone="outline" />
        <Pill label={STATUS_LABEL[r.status] ?? r.status} tone={r.status === "closed" ? "muted" : "primary"} />
        {r.overdue ? <Pill label="Overdue" tone="danger" /> : null}
      </View>
      <Muted style={{ fontSize: 12 }}>
        {r.when} · reply by <Text style={{ color: r.overdue ? C.danger : C.text, fontSize: 12 }}>{r.due}</Text> (legal limit {r.legalDue})
      </Muted>
      <View style={{ gap: 2 }}>
        <Text style={{ color: C.text, fontSize: 14, fontWeight: "600" }}>
          {r.name}{r.signedIn ? <Text style={{ color: C.muted, fontSize: 12, fontWeight: "400" }}> · has an account</Text> : null}
        </Text>
        <Pressable
          onPress={() => Linking.openURL(`mailto:${r.email}`).catch(() => toast("No email app found.", "error"))}
          accessibilityRole="link" hitSlop={4}
        >
          <Text style={{ color: C.muted, fontSize: 13, textDecorationLine: "underline" }}>{r.email}</Text>
        </Pressable>
      </View>
      <Text style={{ color: C.muted, fontSize: 13, lineHeight: 19 }}>{r.message}</Text>
      <View style={{ gap: 6 }}>
        <Text style={st.label}>Status</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {(["open", "in_progress", "closed"] as const).map((s) => (
            <Chip key={s} label={STATUS_LABEL[s]} active={status === s} onPress={() => pending !== key && setStatus(s)} />
          ))}
        </View>
      </View>
      <Field
        label="Response"
        value={response}
        onChangeText={setResponse}
        multiline
        maxLength={4000}
        placeholder="What you did or replied (your record)"
        editable={pending !== key}
      />
      <Button
        title="Save" small loading={pending === key} disabled={!changed || (!!pending && pending !== key)} style={{ alignSelf: "flex-start", minWidth: 96 }}
        onPress={() => void run({ action: "privacy_request", id: r.id, status, response }, "Request updated.", key)}
      />
    </View>
  );
}

function AccountRow({ u, last, run, pending }: { u: Account; last: boolean; run: Run; pending: string | null }) {
  const premium = u.plan === "premium";
  const key = `plan-${u.id}`;
  const change = () =>
    Alert.alert(
      premium ? `Move ${u.name} to Free?` : `Give ${u.name} Premium?`,
      premium ? "Premium features lock for them right away while payments are on. Their data stays." : "They get every Premium feature right away.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: premium ? "Move to Free" : "Give Premium", style: premium ? "destructive" : "default",
          onPress: () => void run({ action: "set_plan", userId: u.id, plan: premium ? "free" : "premium" }, premium ? `${u.name} is on Free now.` : `${u.name} is on Premium now.`, key),
        },
      ],
    );
  return (
    <View style={[st.row, { alignItems: "flex-start" }, last && { borderBottomWidth: 0 }]}>
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <Text style={{ color: C.text, fontSize: 14, fontWeight: "600", flexShrink: 1 }} numberOfLines={1}>{u.name}</Text>
          {u.self ? <Muted style={{ fontSize: 12 }}>(you)</Muted> : null}
          {u.role === "admin" ? <Pill label="Admin" tone="outline" /> : null}
          <Pill label={premium ? "Premium" : "Free"} tone={premium ? "primary" : "muted"} />
        </View>
        <Muted style={{ fontSize: 12 }} numberOfLines={1}>{u.email}</Muted>
        <View style={{ flexDirection: "row", gap: 14, flexWrap: "wrap" }}>
          <Meta label="Joined" value={u.joined} />
          <Meta label="Last seen" value={u.lastSeen} />
        </View>
        <View style={{ flexDirection: "row", gap: 14, flexWrap: "wrap", alignItems: "center" }}>
          <Meta label="Apps" value={num(u.applications)} />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Text style={{ color: C.faint, fontSize: 11 }}>Consent</Text>
            {u.consented ? (
              <Text style={{ color: C.primary, fontSize: 12, fontWeight: "600" }} accessibilityLabel="Agreed">✓ Agreed</Text>
            ) : (
              <Text style={{ color: C.muted, fontSize: 12 }}>Pending</Text>
            )}
          </View>
        </View>
      </View>
      <Button
        title={premium ? "Move to Free" : "Give Premium"} small variant={premium ? "outline" : "primary"}
        loading={pending === key} disabled={!!pending && pending !== key} onPress={change}
      />
    </View>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <Text style={{ color: C.faint, fontSize: 11 }}>
      {label} <Text style={[st.tab, { color: C.text, fontSize: 12 }]}>{value}</Text>
    </Text>
  );
}

const st = themed(() => ({
  tab: { fontVariant: ["tabular-nums"] },
  statLabel: { color: C.muted, fontSize: 12, lineHeight: 16, minHeight: 32 },
  pill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, alignSelf: "flex-start" },
  inset: { borderWidth: 1, borderColor: C.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 4 },
  feature: { flexDirection: "row", alignItems: "flex-start", gap: 12, borderWidth: 1, borderColor: C.border, borderRadius: 12, padding: 12 },
  box: { width: 20, height: 20, borderRadius: 5, borderWidth: 1.5, borderColor: C.inputBorder, alignItems: "center", justifyContent: "center", marginTop: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  label: { color: C.muted, fontSize: 12, fontWeight: "500" },
  mono: { color: C.faint, fontSize: 11, fontFamily: "monospace" },
}));
