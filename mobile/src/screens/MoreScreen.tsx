// The "More" tab: every section of JobTracker in one place, like the web app's sidebar.
// Each row opens a full screen with a back button; the four main tabs stay in the bottom bar.
import Constants from "expo-constants";
import { Linking, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { getServerUrl } from "../api";
import { useAuth } from "../auth";
import { UpdateLink } from "../components/AppUpdate";
import { BrandIcon, type IconName } from "../components/BrandIcon";
import { PremiumBadge } from "../components/PremiumBadge";
import { useTabBarSpace } from "../components/TabBar";
import { Text } from "../components/Typography";
import { H1, Muted, useToast } from "../components/ui";
import { useOpenWrap } from "../components/WrapCard";
import type { RootStackParams } from "../nav";
import { useNav } from "../nav";
import { C, initials, themed } from "../theme";
import { wrapYear } from "../wrap";

type Item = { icon: IconName; label: string; hint?: string; to?: keyof RootStackParams; onPress?: () => void };

function Row({ item, last }: { item: Item; last: boolean }) {
  const nav = useNav();
  return (
    <Pressable
      onPress={() => (item.onPress ? item.onPress() : item.to && nav.navigate(item.to as never))}
      accessibilityRole="button"
      style={({ pressed }) => [st.row, last && { borderBottomWidth: 0 }, pressed && { backgroundColor: C.surface2 }]}
    >
      <View style={st.rowIcon}><BrandIcon name={item.icon} size={18} color={C.text} dot="transparent" /></View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: C.text, fontSize: 15 }}>{item.label}</Text>
        {item.hint ? <Muted style={{ fontSize: 12 }} numberOfLines={1}>{item.hint}</Muted> : null}
      </View>
      <BrandIcon name="chevron" size={16} color={C.faint} dot="transparent" />
    </Pressable>
  );
}

function Group({ title, items }: { title: string; items: Item[] }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={st.groupTitle}>{title}</Text>
      <View style={st.group}>{items.map((it, i) => <Row key={it.label} item={it} last={i === items.length - 1} />)}</View>
    </View>
  );
}

export function MoreScreen() {
  const nav = useNav();
  const toast = useToast();
  const bottom = useTabBarSpace();
  const { me } = useAuth();
  const wrap = useOpenWrap();
  if (!me) return null;
  const year = wrapYear(me.user.today); // only from 25 to 31 December
  const version = Constants.expoConfig?.version ?? "";

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={["top"]}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 20, paddingBottom: bottom }}>
        <H1>More</H1>
        <Pressable onPress={() => nav.navigate("Profile")} style={({ pressed }) => [st.me, pressed && { backgroundColor: C.surface2 }]} accessibilityRole="button">
          <View style={st.avatar}><Text style={{ color: C.primaryText, fontSize: 18, fontWeight: "700" }}>{initials(me.user.name)}</Text></View>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Text style={{ color: C.text, fontSize: 16, fontWeight: "700", flexShrink: 1 }} numberOfLines={1}>{me.user.name}</Text>
              {me.account?.plan === "premium" ? <PremiumBadge /> : null}
            </View>
            <Muted numberOfLines={1}>{me.user.email}</Muted>
          </View>
          <Muted>Profile</Muted>
          <BrandIcon name="chevron" size={16} color={C.faint} dot="transparent" />
        </Pressable>

        <Group title="Job search" items={[
          ...(year ? [{ icon: "trophy" as IconName, label: `${year} Wrap`, hint: "Your year in a 30-second video", onPress: () => void wrap.open() }] : []),
          { icon: "streak", label: "Daily tasks", hint: "Small habits, every day, with a streak", to: "DailyTasks" },
          { icon: "interview", label: "Interviews", hint: "Weak topics, questions asked, every round", to: "Interviews" },
          { icon: "search", label: "Openings", hint: "New roles on your watched company boards", to: "Openings" },
          { icon: "target", label: "Referrals", hint: "Asks per job, thank-yous, Refer me link", to: "Referrals" },
          { icon: "profile", label: "Contacts", hint: "Referrers, recruiters and follow-ups", to: "Contacts" },
          { icon: "stats", label: "Analytics", hint: "Funnel, response rates, trends", to: "Analytics" },
          { icon: "notes", label: "LinkedIn analysis", hint: "What worked, and every post", to: "Linkedin" },
          { icon: "salary", label: "Salary", hint: "Your CTC, offers, asks and benchmarks", to: "Salary" },
          { icon: "trophy", label: "Achievements", hint: "Badges that level up as you go", to: "Achievements" },
          { icon: "calendar", label: "Calendar", hint: "Interviews, assessments, follow-ups", to: "Calendar" },
          { icon: "inbox", label: "Inbox", hint: "Reminders and what needs you", to: "Inbox" },
        ]} />

        <Group title="You" items={[
          { icon: "profile", label: "Profile", hint: "Job profile, application kit, saved answers", to: "Profile" },
          { icon: "resume", label: "Resumes", hint: "Files, match to a job, versions, callbacks", to: "Resumes" },
          { icon: "upload", label: "Share my journey", hint: "Post your highlights on LinkedIn and more", to: "ShareJourney" },
        ]} />

        <Group title="Settings" items={[
          { icon: "settings", label: "Settings", hint: "Appearance, name, time zone, goals, plan", to: "Settings" },
          { icon: "reminder", label: "Reminders", hint: "What to remind you about, on this phone", to: "Reminders" },
          { icon: "key", label: "AI connections", hint: "Keys for Claude and other agents", to: "AIConnections" },
          { icon: "download", label: "Your data", hint: "Export, backup, restore, CSV import", to: "Data" },
          { icon: "shield", label: "Privacy", hint: "Nominee, sign-ins, requests, delete account", to: "Privacy" },
          ...(me.account?.admin ? [{ icon: "target" as IconName, label: "Admin", hint: "Accounts, premium switch, requests", to: "Admin" as const }] : []),
        ]} />

        <Group title="Elsewhere" items={[
          { icon: "globe", label: "Open JobTracker on the web", onPress: () => Linking.openURL(getServerUrl()).catch(() => toast("Couldn't open the browser.", "error")) },
        ]} />

        <View style={{ alignItems: "center", gap: 2 }}>
          <Text style={{ color: C.muted, fontSize: 12, fontWeight: "600" }}>JobTracker {version}</Text>
          <Muted style={{ fontSize: 11, color: C.faint }}>Manifest Your Next Job.</Muted>
          <UpdateLink />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const st = themed(() => ({
  me: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.surface, borderRadius: 16, borderWidth: 1, borderColor: C.border, padding: 14 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.primary, alignItems: "center", justifyContent: "center" },
  groupTitle: { color: C.muted, fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.6, marginLeft: 4 },
  group: { backgroundColor: C.surface, borderRadius: 16, borderWidth: 1, borderColor: C.border, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, minHeight: 56, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  rowIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: C.surface2, alignItems: "center", justifyContent: "center" },
}));
