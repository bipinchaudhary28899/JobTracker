import { useEffect, useState } from "react";
import { DarkTheme, NavigationContainer, createNavigationContainerRef } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import * as Notifications from "expo-notifications";
import { AppState, View } from "react-native";
import { errorMessage } from "./api";
import { useAuth } from "./auth";
import type { RootStackParams, TabParams } from "./nav";
import { BrandIcon } from "./components/BrandIcon";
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
import { DashboardScreen } from "./screens/DashboardScreen";
import { EditProfileScreen } from "./screens/EditProfileScreen";
import { AIConnectionsScreen } from "./screens/AIConnectionsScreen";
import { InboxScreen } from "./screens/InboxScreen";
import { LogActivityScreen } from "./screens/LogActivityScreen";
import { PortalsScreen } from "./screens/PortalsScreen";
import { ProfileScreen } from "./screens/ProfileScreen";
import { RemindersScreen } from "./screens/RemindersScreen";
import { C, F } from "./theme";

const Tab = createBottomTabNavigator<TabParams>();
const Stack = createNativeStackNavigator<RootStackParams>();
export const navRef = createNavigationContainerRef<RootStackParams>();

const theme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: C.bg, card: C.bg, border: C.border, primary: C.primary, text: C.text },
};

function Tabs() {
  return (
    <Tab.Navigator tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: C.bg } }}>
      <Tab.Screen name="Home" component={DashboardScreen} />
      <Tab.Screen name="Applications" component={ApplicationsScreen} />
      <Tab.Screen name="Activity" component={ActivityScreen} />
      <Tab.Screen name="Portals" component={PortalsScreen} />
      <Tab.Screen name="Profile" component={ProfileScreen} />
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
  return (
    <NavigationContainer theme={theme} ref={navRef}>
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
        <Stack.Screen name="AddApplication" component={AddApplicationScreen} options={{ title: "Add application", animation: "slide_from_bottom" }} />
        <Stack.Screen name="LogActivity" component={LogActivityScreen} options={{ title: "Log activity", animation: "slide_from_bottom" }} />
        <Stack.Screen name="Inbox" component={InboxScreen} options={{ title: "Inbox" }} />
        <Stack.Screen name="Calendar" component={CalendarScreen} options={{ title: "Calendar" }} />
        <Stack.Screen name="Reminders" component={RemindersScreen} options={{ title: "Reminders" }} />
        <Stack.Screen name="AIConnections" component={AIConnectionsScreen} options={{ title: "AI connections" }} />
        <Stack.Screen name="EditProfile" component={EditProfileScreen} options={{ title: "Edit job profile", animation: "slide_from_bottom" }} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
