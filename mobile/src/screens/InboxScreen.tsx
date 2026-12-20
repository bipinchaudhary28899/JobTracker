import { useLayoutEffect, useMemo, useState } from "react";
import { Pressable, RefreshControl, SectionList, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, errorMessage, type NotificationItem, type Notifications } from "../api";
import { BrandIcon, type IconName } from "../components/BrandIcon";
import { Text } from "../components/Typography";
import { Button, EmptyState, ErrorState, Loading, Muted, Sheet, useToast } from "../components/ui";
import { useNav } from "../nav";
import { C, parseTs, themed } from "../theme";
import { useLoad } from "../useLoad";
import { LIST_PERF } from "../usePaged";

const KIND: Record<NotificationItem["kind"], { icon: IconName; label: string }> = {
  follow_up: { icon: "reminder", label: "Follow-up" },
  interview: { icon: "interview", label: "Interview" },
  assessment: { icon: "notes", label: "Assessment" },
  no_response: { icon: "inbox", label: "No response" },
  daily_goal: { icon: "target", label: "Daily goal" },
  contact: { icon: "profile", label: "Contact" },
  referral: { icon: "target", label: "Referral" },
};
const GROUPS: { key: NotificationItem["group"]; title: string; color: string }[] = [
  { key: "overdue", title: "Overdue", color: C.danger },
  { key: "today", title: "Today", color: C.warn },
  { key: "upcoming", title: "Upcoming", color: C.info },
];

const dueLabel = (iso: string | null) =>
  iso ? parseTs(iso).toLocaleString("en-US", { month: "short", day: "numeric", ...(iso.length > 10 ? { hour: "numeric", minute: "2-digit" } : {}) }) : null;

export function InboxScreen() {
  const nav = useNav();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { data, setData, error, reload, refreshing, onRefresh } = useLoad(() => api<Notifications>("/notifications"), "Couldn't load your inbox.");
  const [menu, setMenu] = useState<NotificationItem | null>(null);

  const act = async (action: "read" | "dismiss" | "snooze" | "read_all" | "close_quiet", keys: string[] = []) => {
    const prev = data;
    if (data) {
      const items = action === "dismiss" || action === "snooze" || action === "close_quiet"
        ? data.items.filter((i) => !keys.includes(i.key))
        : data.items.map((i) => (action === "read_all" || keys.includes(i.key) ? { ...i, read: true } : i));
      setData({ items, unread: items.filter((i) => !i.read).length });
    }
    try {
      await api("/notifications", { method: "POST", body: action === "read_all" ? { action } : { action, keys } });
      if (action === "snooze") toast("Snoozed until tomorrow");
      if (action === "dismiss") toast("Dismissed");
      if (action === "close_quiet") toast(keys.length > 1 ? `${keys.length} marked No Response` : "Marked No Response", "success");
    } catch (e) {
      setData(prev);
      toast(errorMessage(e, "Couldn't update the inbox."), "error");
    }
  };

  useLayoutEffect(() => {
    nav.setOptions({
      headerRight: () =>
        data?.unread ? (
          <Pressable onPress={() => act("read_all")} hitSlop={10}><Text style={{ color: C.primary, fontWeight: "600" }}>Mark all read</Text></Pressable>
        ) : null,
    });
  });

  const sections = useMemo(
    () => GROUPS.map((g) => ({ ...g, data: (data?.items ?? []).filter((i) => i.group === g.key) })).filter((s) => s.data.length),
    [data],
  );

  if (!data && error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading />;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <SectionList
        {...LIST_PERF}
        sections={sections}
        keyExtractor={(i) => i.key}
        contentContainerStyle={{ padding: 16, paddingTop: 4, paddingBottom: insets.bottom + 32, gap: 8 }}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.primary} colors={[C.primaryText]} progressBackgroundColor={C.primary} onRefresh={onRefresh} />}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => (
          <View style={st.header}>
            <View style={[st.groupDot, { backgroundColor: section.color }]} />
            <Text style={{ color: C.text, fontWeight: "700" }}>{section.title}</Text>
            <Muted style={{ fontSize: 12 }}>{section.data.length}</Muted>
          </View>
        )}
        renderItem={({ item: n, section }) => (
          <Pressable
            onPress={() => {
              if (!n.read) act("read", [n.key]);
              if (n.kind === "referral") nav.navigate("Referrals");
              else if (n.kind === "contact" && !n.applicationId) nav.navigate("Contacts");
              else if (n.applicationId) nav.navigate("ApplicationDetail", { id: n.applicationId });
              else if (n.kind === "daily_goal") nav.navigate("LogActivity");
            }}
            onLongPress={() => setMenu(n)}
            style={({ pressed }) => [st.item, !n.read && st.unread, pressed && { backgroundColor: C.surface2 }]}
          >
            <View style={st.icon}><BrandIcon name={KIND[n.kind].icon} size={20} color={C.text} dot={section.color} /></View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: C.text, fontWeight: n.read ? "400" : "600" }} numberOfLines={2}>{n.title}</Text>
              <Muted style={{ fontSize: 12 }} numberOfLines={2}>{n.body}</Muted>
              <Muted style={{ fontSize: 11, color: C.faint }}>
                {KIND[n.kind].label}{dueLabel(n.dueAt) ? ` · ${dueLabel(n.dueAt)}` : ""}
              </Muted>
              {n.kind === "no_response" ? (
                <Pressable onPress={() => act("close_quiet", [n.key])} hitSlop={8} accessibilityRole="button" style={st.quietBtn}>
                  <Text style={{ color: C.text, fontSize: 12, fontWeight: "600" }}>Mark No Response</Text>
                </Pressable>
              ) : null}
            </View>
            <Pressable onPress={() => setMenu(n)} hitSlop={10} accessibilityLabel="More actions" style={{ padding: 4 }}>
              <Text style={{ color: C.muted, fontSize: 18, lineHeight: 18 }}>⋯</Text>
            </Pressable>
          </Pressable>
        )}
        ListEmptyComponent={<EmptyState icon="offer" title="You're all caught up" text="Follow-ups, interviews and assessments show up here when they're due." />}
      />

      <Sheet visible={menu !== null} onClose={() => setMenu(null)} title={menu?.title}>
        <View style={{ gap: 10 }}>
          {menu?.kind === "no_response" ? <Button title="Mark No Response" onPress={() => { act("close_quiet", [menu.key]); setMenu(null); }} /> : null}
          {menu && !menu.read ? <Button title="Mark as read" variant="outline" onPress={() => { act("read", [menu.key]); setMenu(null); }} /> : null}
          <Button title="Snooze until tomorrow" variant="outline" onPress={() => { if (menu) act("snooze", [menu.key]); setMenu(null); }} />
          <Button title="Dismiss" variant="dangerOutline" onPress={() => { if (menu) act("dismiss", [menu.key]); setMenu(null); }} />
        </View>
      </Sheet>
    </View>
  );
}

const st = themed(() => ({
  header: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 12, paddingBottom: 4 },
  groupDot: { width: 8, height: 8, borderRadius: 4 },
  item: {
    flexDirection: "row", gap: 12, alignItems: "center", backgroundColor: C.surface, borderRadius: 14, borderWidth: 1,
    borderColor: C.border, padding: 12,
  },
  unread: { borderColor: "rgba(43,255,136,0.25)" },
  icon: { width: 40, height: 40, borderRadius: 12, backgroundColor: C.surface2, alignItems: "center", justifyContent: "center" },
  quietBtn: { alignSelf: "flex-start", marginTop: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, borderWidth: 1, borderColor: C.border },
}));
