import { StatusBar } from "expo-status-bar";
import {
  InterTight_400Regular, InterTight_500Medium, InterTight_600SemiBold, InterTight_700Bold, useFonts,
} from "@expo-google-fonts/inter-tight";
import * as SplashScreen from "expo-splash-screen";
import * as SystemUI from "expo-system-ui";
import { useEffect, useState } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ThemeProvider, useTheme } from "./src/appearance";
import { AuthProvider } from "./src/auth";
import { BadgeCelebration } from "./src/components/BadgeCelebration";
import { ErrorBoundary } from "./src/components/ErrorBoundary";
import { IntroAnimation } from "./src/components/IntroAnimation";
import { PremiumWelcome } from "./src/components/PremiumWelcome";
import { ToastProvider } from "./src/components/ui";
import { RootNavigator } from "./src/navigation";
import { configureNotifications } from "./src/reminders";
import { C } from "./src/theme";

SplashScreen.preventAutoHideAsync().catch(() => {});
SystemUI.setBackgroundColorAsync(C.bg).catch(() => {});
configureNotifications();

export default function App() {
  const [loaded, error] = useFonts({ InterTight_400Regular, InterTight_500Medium, InterTight_600SemiBold, InterTight_700Bold });
  const ready = loaded || !!error;
  // Brand intro on every cold start; it sits over the app while the app loads underneath.
  const [intro, setIntro] = useState(true);
  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);
  if (!ready) return null;
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <ErrorBoundary>
          <ToastProvider>
            <AuthProvider>
              <RootNavigator />
              {intro ? <IntroAnimation onDone={() => setIntro(false)} /> : null}
              <PremiumWelcome ready={!intro} />
              <BadgeCelebration ready={!intro} />
              <ThemedStatusBar />
            </AuthProvider>
          </ToastProvider>
        </ErrorBoundary>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

/** Light icons on the dark theme, dark icons on the light one. */
function ThemedStatusBar() {
  const { scheme } = useTheme();
  return <StatusBar style={scheme === "light" ? "dark" : "light"} />;
}
