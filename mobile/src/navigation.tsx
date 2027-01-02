import { useEffect, useState } from "react";
import { DarkTheme, DefaultTheme, NavigationContainer, createNavigationContainerRef, type NavigationState } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import * as Notifications from "expo-notifications";
import { AppState, Dimensions, Easing, View } from "react-native";
import { errorMessage } from "./api";
import { useTheme } from "./appearance";
import { useAuth } from "./auth";
import type { RootStackParams, TabParams } from "./nav";
import { BrandIcon } from "./components/BrandIcon";
import { swipeable } from "./components/SwipeTabs";
import { TabBar } from "./components/TabBar";
import { Text } from "./components/Typography";
import { Button, Loading, Muted } from "./components/ui";
import { syncReminders } from "./reminders";
import { ActivityScreen } from "./screens/ActivityScreen";
import { AddApplicationScreen } from "./screens/AddApplicationScreen";
import { ApplicationDetailScreen } from "./screens/ApplicationDetailScreen";
import { ApplicationsScreen } from "./screens/ApplicationsScreen";
import { LoginScreen, SignupScreen, ConsentScreen } from "./screens/AuthScreens";
import { CalendarScreen } from "./screens/CalendarScreen";
import { DailyTasksScreen } from "./screens/DailyTasksScreen";
import { DashboardScreen } from "./screens/DashboardScreen";
import { EditProfileScreen } from "./screens/EditProfileScreen";
import { AIConnectionsScreen } from "./screens/AIConnectionsScreen";
import { AchievementsScreen } from "./screens/AchievementsScreen";
import { InboxScreen } from "./screens/InboxScreen";
import { LogActivityScreen } from "./screens/LogActivityScreen";
import { PortalsScreen } from "./screens/PortalsScreen";
import { ProfileScreen } from "./screens/ProfileScreen";
import { RemindersScreen } from "./screens/RemindersScreen";
import { AdminScreen } from "./screens/AdminScreen";
import { AnalyticsScreen } from "./screens/AnalyticsScreen";
import { DataScreen } from "./screens/DataScreen";
import { InterviewsScreen } from "./screens/InterviewsScreen";
import { MoreScreen } from "./screens/MoreScreen";
import { OpeningsScreen } from "./screens/OpeningsScreen";
import { PortalEditScreen } from "./screens/PortalEditScreen";
import { PrivacyScreen } from "./screens/PrivacyScreen";
import { ResumesScreen } from "./screens/ResumesScreen";
import { SettingsScreen } from "./screens/SettingsScreen";
import { ShareJourneyScreen } from "./screens/ShareJourneyScreen";
import { ContactEditScreen, ContactsScreen } from "./screens/ContactsScreen";
import { ReferralsScreen } from "./screens/ReferralsScreen";
import { ApplicationQuestionsScreen } from "./screens/ApplicationQuestionsScreen";
import { LinkedinScreen } from "./screens/LinkedinScreen";
import { SalaryScreen } from "./screens/SalaryScreen";
import { SalaryBenchmarkScreen, SalaryStepScreen } from "./screens/SalaryForms";
import { C, F } from "./theme";

const Tab = createBottomTabNavigator<TabParams>();
const SCREEN_W = Dimensions.get("window").width;
// Swipe sideways on a tab to move to the next or previous one (see SwipeTabs).
const HomeTab = swipeable(DashboardScreen);
const ApplicationsTab = swipeable(ApplicationsScreen);
const ActivityTab = swipeable(ActivityScreen);
const PortalsTab = swipeable(PortalsScreen);
const MoreTab = swipeable(MoreScreen);
const Stack = createNativeStackNavigator<RootStackParams>();
export const navRef = createNavigationContainerRef<RootStackParams>();

// Navigation colours come from the live palette, so they follow the light/dark switch.
const navTheme = (scheme: "light" | "dark") => {
  const base = scheme === "light" ? DefaultTheme : DarkTheme;
  return { ...base, colors: { ...base.colors, background: C.bg, card: C.bg, border: C.border, primary: C.primary, text: C.text } };
};
// Kept across a theme switch (the tree remounts with the new colours, on the same screen). Only for the same
// account: a screen can carry its data ("Edit job profile" does), which must never open for the next person.
let savedNav: { account: string; state: NavigationState | undefined } | undefined;

function Tabs() {
  return (
    <Tab.Navigator
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{
        headerShown: false,
        // Tabs slide like pages (the old one out, the new one in from the side you swiped to).
        // Transform only, no fade: fading a whole screen makes Android redraw it off-screen every
        // frame, which is what made the default "shift" animation stutter.
        transitionSpec: { animation: "timing", config: { duration: 240, easing: Easing.out(Easing.cubic) } },
        sceneStyleInterpolator: ({ current }) => ({
          sceneStyle: { transform: [{ translateX: current.progress.interpolate({ inputRange: [-1, 0, 1], outputRange: [-SCREEN_W, 0, SCREEN_W] }) }] },
        }),
        sceneStyle: { backgroundColor: C.bg },
      }}
    >
      <Tab.Screen name="Home" component={HomeTab} />
      <Tab.Screen name="Applications" component={ApplicationsTab} />
      <Tab.Screen name="Activity" component={ActivityTab} />
      <Tab.Screen name="Portals" component={PortalsTab} />
      <Tab.Screen name="More" component={MoreTab} />
    </Tab.Navigator>
  );
}

/** Signed in on this device but the server can't be reached. */
function OfflineScreen() {
  const { retry, signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, alignItems: "center", justifyContent: "center", padding: 28, gap: 8 }}>
      <BrandIcon name="globe" size={40} color={C.muted} dot={C.warn} />
      <Text style={{ color: C.text, fontSize: 20, fontWeight: "700", marginTop: 8 }}>You're offline</Text>
      <Muted style={{ textAlign: "center" }}>{err ?? "JobTracker can't reach its server right now. Check your connection, then try again."}</Muted>
      <Button
        title="Try again"
        loading={busy}
        onPress={async () => { setBusy(true); try { await retry(); } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); } }}
        style={{ marginTop: 16, minWidth: 180 }}
      />
      <Button title="Sign out" variant="ghost" onPress={signOut} />
    </View>
  );
}

export function RootNavigator() {
  const { ready, me, offline } = useAuth();
  const { scheme, version } = useTheme();
  const [mode, setMode] = useState<"login" | "signup">("login");

  // Rebuild phone reminders when signed in and whenever the app comes back to the foreground.
  useEffect(() => {
    if (!me) return;
    syncReminders().catch(() => {});
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") syncReminders().catch(() => {}); });
    return () => sub.remove();
  }, [me]);

  // Tapping a reminder opens the application it's about.
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      const id = (r.notification.request.content.data as { applicationId?: string } | undefined)?.applicationId;
      if (id && navRef.isReady()) navRef.navigate("ApplicationDetail", { id });
    });
    return () => sub.remove();
  }, []);

  if (!ready) return <Loading />;
  if (offline && !me) return <OfflineScreen />;
  if (!me) return mode === "login" ? <LoginScreen onSignup={() => setMode("signup")} /> : <SignupScreen onLogin={() => setMode("login")} />;
  if (me.privacy?.consentRequired) return <ConsentScreen />;
  const account = me.user.id;
  return (
    <NavigationContainer
      key={`${account}-theme-${version}`}
      theme={navTheme(scheme)}
      ref={navRef}
      initialState={savedNav?.account === account ? savedNav.state : undefined}
      onStateChange={(state) => { savedNav = { account, state }; }}
    >
      <Stack.Navigator
        screenOptions={{
          headerStyle: { backgroundColor: C.bg },
          headerTintColor: C.text,
          headerTitleStyle: { fontFamily: F.semibold, fontSize: 17 },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: C.bg },
          animation: "slide_from_right",
        }}
      >
        <Stack.Screen name="Main" component={Tabs} options={{ headerShown: false }} />
        <Stack.Screen name="ApplicationDetail" component={ApplicationDetailScreen} options={{ title: "" }} />
        <Stack.Screen name="AddApplication" component={AddApplicationScreen} options={({ route }) => ({ title: route.params?.id ? "Edit application" : "Add application", animation: "slide_from_bottom" })} />
        <Stack.Screen name="LogActivity" component={LogActivityScreen} options={{ title: "Log activity", animation: "slide_from_bottom" }} />
        <Stack.Screen name="Inbox" component={InboxScreen} options={{ title: "Inbox" }} />
        <Stack.Screen name="Calendar" component={CalendarScreen} options={{ title: "Calendar" }} />
        <Stack.Screen name="Reminders" component={RemindersScreen} options={{ title: "Reminders" }} />
        <Stack.Screen name="AIConnections" component={AIConnectionsScreen} options={{ title: "AI connections" }} />
        <Stack.Screen name="Achievements" component={AchievementsScreen} options={{ title: "Achievements" }} />
        <Stack.Screen name="Profile" component={ProfileScreen} options={{ title: "Profile" }} />
        <Stack.Screen name="DailyTasks" component={DailyTasksScreen} options={{ title: "Daily tasks" }} />
        <Stack.Screen name="Openings" component={OpeningsScreen} options={{ title: "Job Finder" }} />
        <Stack.Screen name="Interviews" component={InterviewsScreen} options={{ title: "Interviews" }} />
        <Stack.Screen name="Analytics" component={AnalyticsScreen} options={{ title: "Analytics" }} />
        <Stack.Screen name="Resumes" component={ResumesScreen} options={{ title: "Resumes" }} />
        <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: "Settings" }} />
        <Stack.Screen name="Privacy" component={PrivacyScreen} options={{ title: "Privacy" }} />
        <Stack.Screen name="Data" component={DataScreen} options={{ title: "Your data" }} />
        <Stack.Screen name="Admin" component={AdminScreen} options={{ title: "Admin" }} />
        <Stack.Screen name="ShareJourney" component={ShareJourneyScreen} options={{ title: "Share my journey" }} />
        <Stack.Screen name="Contacts" component={ContactsScreen} options={{ title: "Contacts" }} />
        <Stack.Screen name="Referrals" component={ReferralsScreen} options={{ title: "Referrals" }} />
        <Stack.Screen name="ApplicationQuestions" component={ApplicationQuestionsScreen} options={{ title: "Application questions" }} />
        <Stack.Screen name="ContactEdit" component={ContactEditScreen} options={({ route }) => ({ title: route.params?.id ? "Contact" : "Add contact", animation: "slide_from_bottom" })} />
        <Stack.Screen name="PortalEdit" component={PortalEditScreen} options={{ title: "Portal", animation: "slide_from_bottom" }} />
        <Stack.Screen name="Linkedin" component={LinkedinScreen} options={{ title: "LinkedIn analysis" }} />
        <Stack.Screen name="Salary" component={SalaryScreen} options={{ title: "Salary" }} />
        <Stack.Screen name="SalaryStep" component={SalaryStepScreen} options={({ route }) => ({ title: route.params?.id ? "Edit step" : "Add offer or ask", animation: "slide_from_bottom" })} />
        <Stack.Screen name="SalaryBenchmark" component={SalaryBenchmarkScreen} options={({ route }) => ({ title: route.params?.id ? "Edit benchmark" : "Add benchmark", animation: "slide_from_bottom" })} />
        <Stack.Screen name="EditProfile" component={EditProfileScreen} options={{ title: "Edit job profile", animation: "slide_from_bottom" }} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
