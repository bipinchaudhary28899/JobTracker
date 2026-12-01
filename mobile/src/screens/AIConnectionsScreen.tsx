import { useState } from "react";
import { Alert, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { api, errorMessage, getServerUrl } from "../api";
import { BrandIcon } from "../components/BrandIcon";
import { Text } from "../components/Typography";
import { Button, EmptyState, ErrorState, Loading, Muted, useToast } from "../components/ui";
import { copyText } from "../profile";
import { C } from "../theme";
import { useLoad } from "../useLoad";

type Key = { id: string; name: string; prefix: string; scopes: string[]; source: string; state: "active" | "expired" | "revoked"; lastUsed: string; validity: string };
type View_ = { connectorUrl: string; keys: Key[]; events: { id: string; agent: string; summary: string; when: string }[] };

/** Agents connected to JobTracker (Claude etc.): see them, disconnect them, see what they changed. */
export function AIConnectionsScreen() {
  const toast = useToast();
  const { data, error, reload, refreshing, onRefresh } = useLoad(() => api<View_>("/agent-keys"), "Couldn't load your AI connections.");
  const [busy, setBusy] = useState<string | null>(null);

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
        <Muted style={{ fontSize: 12 }}>In Claude: Settings › Connectors › Add custom connector, paste this URL, then Allow. Keys for Claude Code are created on the web.</Muted>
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
          <EmptyState icon="key" title="No agents connected" text="Connect Claude with the URL above, or create a key on the web." />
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

      <Button title="Create a key on the web" icon="globe" variant="outline" onPress={() => Linking.openURL(`${getServerUrl()}/settings#ai-connections`).catch(() => toast("Couldn't open the browser.", "error"))} />
    </ScrollView>
  );
}

const st = StyleSheet.create({
  title: { color: C.muted, fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.6, marginLeft: 4 },
  group: { backgroundColor: C.surface, borderRadius: 16, borderWidth: 1, borderColor: C.border, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  urlBox: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: C.surface, borderRadius: 12, borderWidth: 1, borderColor: C.inputBorder, paddingHorizontal: 14, paddingVertical: 12 },
});
