import { useState } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { api, errorMessage } from "../api";
import { BrandIcon } from "../components/BrandIcon";
import { Text } from "../components/Typography";
import { Button, Card, Chip, EmptyState, ErrorBox, ErrorState, Field, Loading, Muted, Sheet, useToast } from "../components/ui";
import { copyText } from "../profile";
import { C, fmtDate, themed } from "../theme";
import { useLoad } from "../useLoad";

type Key = { id: string; name: string; prefix: string; scopes: string[]; source: string; state: "active" | "expired" | "revoked"; lastUsed: string; validity: string };
type View_ = { connectorUrl: string; keys: Key[]; events: { id: string; agent: string; summary: string; when: string }[] };
type Created = { key: string; name: string; expiresAt: string };

const ACCESS = [{ key: "write", label: "Read & write" }, { key: "read", label: "Read only" }] as const;
const DAYS = [{ key: 30, label: "30 days" }, { key: 90, label: "90 days" }, { key: 365, label: "1 year" }] as const;

/** Agents connected to JobTracker (Claude etc.): see them, disconnect them, see what they changed. */
export function AIConnectionsScreen() {
  const toast = useToast();
  const { data, error, reload, refreshing, onRefresh } = useLoad(() => api<View_>("/agent-keys"), "Couldn't load your AI connections.");
  const [busy, setBusy] = useState<string | null>(null);
  // Key creation: one sheet that shows the form, then the new key (once).
  const [sheet, setSheet] = useState<"form" | "key" | null>(null);
  const [name, setName] = useState("");
  const [access, setAccess] = useState<"read" | "write">("write");
  const [days, setDays] = useState<30 | 90 | 365>(90);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<Created | null>(null);
  const [locked, setLocked] = useState<string | null>(null);
  const [requested, setRequested] = useState(false);
  const [requesting, setRequesting] = useState(false);

  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />;
  const active = data.keys.filter((k) => k.state === "active");

  const revoke = (k: Key) =>
    Alert.alert(`Disconnect ${k.name}?`, "Any agent using it loses access to JobTracker immediately.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Disconnect", style: "destructive",
        onPress: async () => {
          setBusy(k.id);
          try {
            await api(`/agent-keys/${k.id}`, { method: "DELETE" });
            toast(`${k.name} disconnected`, "success");
            await reload();
          } catch (e) {
            toast(errorMessage(e, "Couldn't disconnect it."), "error");
          } finally {
            setBusy(null);
          }
        },
      },
    ]);

  const openForm = () => {
    setName("");
    setAccess("write");
    setDays(90);
    setFormErr(null);
    setCreated(null);
    setSheet("form");
  };

  const create = async () => {
    if (!name.trim()) return setFormErr("Give the key a name, e.g. Claude Code on my laptop.");
    setCreating(true);
    setFormErr(null);
    try {
      const r = await api<{ ok: true } & Created>("/agent-keys", { method: "POST", body: { name: name.trim(), access, days } });
      setCreated({ key: r.key, name: r.name, expiresAt: r.expiresAt });
      setSheet("key");
      toast("Key created");
      reload();
    } catch (e) {
      const msg = errorMessage(e, "Couldn't reach the server. No key was created.");
      if (/premium/i.test(msg)) {
        setLocked(msg);
        setSheet(null);
      } else {
        setFormErr(msg);
      }
    } finally {
      setCreating(false);
    }
  };

  const closeSheet = () => {
    if (sheet === "key") setCreated(null); // the key is never shown again
    setSheet(null);
  };

  const copy = async (value: string, label: string) => {
    const ok = await copyText(value);
    toast(ok ? `${label} copied` : "Couldn't copy. Try again.", ok ? "success" : "error");
  };

  const requestPremium = async () => {
    setRequesting(true);
    try {
      await api("/plan", { method: "POST", body: { feature: "ai_connections" } });
      setRequested(true);
      toast("Premium requested");
    } catch (e) {
      toast(errorMessage(e, "Couldn't send the request. Try again."), "error");
    } finally {
      setRequesting(false);
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={{ padding: 16, gap: 20, paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.primary} colors={[C.primary]} />}
    >
      <Muted style={{ lineHeight: 19 }}>
        Claude and other AI agents can read your profile and saved answers to fill job applications, and log what they applied to. Only agents you connect can get in.
      </Muted>

      <View style={{ gap: 8 }}>
        <Text style={st.title}>Connector URL</Text>
        <Pressable
          onPress={async () => toast((await copyText(data.connectorUrl)) ? "Connector URL copied" : "Couldn't copy", "success")}
          style={({ pressed }) => [st.urlBox, pressed && { opacity: 0.8 }]}
          accessibilityRole="button" accessibilityHint="Copies the URL"
        >
          <Text style={{ color: C.text, fontSize: 13, flex: 1 }} numberOfLines={1}>{data.connectorUrl}</Text>
          <BrandIcon name="copy" size={16} color={C.muted} dot="transparent" />
        </Pressable>
        <Muted style={{ fontSize: 12 }}>In Claude: Settings › Connectors › Add custom connector, paste this URL, then Allow. For Claude Code or another MCP client, create a key below and send it as an Authorization: Bearer header.</Muted>
      </View>

      <View style={{ gap: 8 }}>
        <Text style={st.title}>Connected agents and keys</Text>
        {active.length ? (
          <View style={st.group}>
            {active.map((k) => (
              <View key={k.id} style={st.row}>
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={{ color: C.text, fontSize: 15, fontWeight: "600" }} numberOfLines={1}>{k.name}</Text>
                  <Text style={{ color: k.scopes.includes("write") ? C.primary : C.muted, fontSize: 12 }}>
                    {k.scopes.includes("write") ? "Read & write" : "Read only"} · {k.source === "oauth" ? "Connected app" : `Key ${k.prefix}…`}
                  </Text>
                  <Muted style={{ fontSize: 12 }}>Last used {k.lastUsed} · {k.validity}</Muted>
                </View>
                <Button title="Revoke" variant="dangerOutline" small loading={busy === k.id} onPress={() => revoke(k)} />
              </View>
            ))}
          </View>
        ) : (
          <EmptyState icon="key" title="No agents connected" text="Connect Claude with the URL above, or create a key below." />
        )}
      </View>

      <View style={{ gap: 8 }}>
        <Text style={st.title}>What agents did</Text>
        {data.events.length ? (
          <View style={st.group}>
            {data.events.map((e) => (
              <View key={e.id} style={[st.row, { alignItems: "flex-start" }]}>
                <Text style={{ color: C.muted, fontSize: 12, width: 72 }}>{e.when}</Text>
                <Text style={{ color: C.text, fontSize: 13, flex: 1 }}><Text style={{ fontWeight: "600" }}>{e.agent}</Text> · {e.summary}</Text>
              </View>
            ))}
          </View>
        ) : (
          <Muted style={{ fontSize: 13 }}>Nothing yet. Every change an agent makes shows up here.</Muted>
        )}
      </View>

      {locked ? (
        <Card style={{ gap: 10, alignItems: "center", paddingVertical: 20 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <BrandIcon name="lock" size={16} color={C.text} dot="transparent" />
            <Text style={{ color: C.text, fontSize: 16, fontWeight: "700" }}>AI connections is a Premium feature</Text>
          </View>
          <Muted style={{ textAlign: "center", lineHeight: 19 }}>{locked}</Muted>
          {requested ? (
            <Muted style={{ color: C.primary, textAlign: "center" }}>Requested. You'll get Premium as soon as it's approved.</Muted>
          ) : (
            <Button title="Request Premium" icon="star" loading={requesting} onPress={requestPremium} style={{ alignSelf: "stretch" }} />
          )}
        </Card>
      ) : (
        <Button title="Create key" icon="key" variant="outline" onPress={openForm} />
      )}

      <Sheet visible={sheet !== null} onClose={sheet === "form" && creating ? () => {} : closeSheet} title={sheet === "key" ? "Your new key" : "Create a key"}>
        {sheet === "key" && created ? (
          <View style={{ gap: 14 }}>
            <View style={st.warn}>
              <Text style={{ color: C.warn, fontSize: 14, fontWeight: "600" }}>Copy your key now: it won't be shown again.</Text>
            </View>
            <View style={st.keyBox}>
              <Text selectable style={{ color: C.text, fontSize: 14, fontFamily: "monospace" }}>{created.key}</Text>
            </View>
            <Button title="Copy key" icon="copy" onPress={() => copy(created.key, "Key")} />
            <Muted style={{ fontSize: 12, lineHeight: 17 }}>
              “{created.name}” works until {fmtDate(created.expiresAt, true)}. Treat it like a password: anyone with it can act as you in JobTracker within its access.
            </Muted>
            <Button
              title="Copy Claude Code command" icon="copy" variant="outline"
              onPress={() => copy(`claude mcp add --transport http jobtracker ${data.connectorUrl} --header "Authorization: Bearer ${created.key}"`, "Command")}
            />
            <Button title="Done" variant="ghost" onPress={closeSheet} />
          </View>
        ) : (
          <View style={{ gap: 14 }}>
            <Field
              label="Name"
              placeholder="e.g. Claude Code on my laptop"
              value={name}
              onChangeText={(v) => { setName(v); setFormErr(null); }}
              maxLength={80}
              autoFocus
            />
            <View style={{ gap: 6 }}>
              <Text style={st.label}>Access</Text>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {ACCESS.map((a) => <Chip key={a.key} label={a.label} active={access === a.key} onPress={() => setAccess(a.key)} />)}
              </View>
              <Muted style={{ fontSize: 12 }}>
                {access === "write" ? "Can read your JobTracker data and log or update applications." : "Can read your JobTracker data but not change anything."}
              </Muted>
            </View>
            <View style={{ gap: 6 }}>
              <Text style={st.label}>Expires after</Text>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {DAYS.map((d) => <Chip key={d.key} label={d.label} active={days === d.key} onPress={() => setDays(d.key)} />)}
              </View>
            </View>
            {formErr ? <ErrorBox message={formErr} /> : null}
            <Button title="Create key" icon="key" loading={creating} onPress={create} />
          </View>
        )}
      </Sheet>
    </ScrollView>
  );
}

const st = themed(() => ({
  title: { color: C.muted, fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.6, marginLeft: 4 },
  group: { backgroundColor: C.surface, borderRadius: 16, borderWidth: 1, borderColor: C.border, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  label: { color: C.muted, fontSize: 12, fontWeight: "500" },
  warn: { backgroundColor: "rgba(255,176,32,0.1)", borderColor: "rgba(255,176,32,0.35)", borderWidth: 1, borderRadius: 12, padding: 12 },
  keyBox: { backgroundColor: C.surface, borderColor: "rgba(43,255,136,0.4)", borderWidth: 1, borderRadius: 12, padding: 14 },
  urlBox: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: C.surface, borderRadius: 12, borderWidth: 1, borderColor: C.inputBorder, paddingHorizontal: 14, paddingVertical: 12 },
}));
