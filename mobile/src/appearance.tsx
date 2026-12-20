// Light / dark / system theme for the app. The choice is saved on the phone (SecureStore) and read
// synchronously at startup (theme.ts), so the first frame is already in the right colours.
// Switching re-renders the whole navigation tree with the new palette and keeps the current screen.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Appearance } from "react-native";
import * as SystemUI from "expo-system-ui";
import { C, getScheme, getThemePref, setThemePref, themeVersion, type Scheme, type ThemePref } from "./theme";

type Ctx = { pref: ThemePref; scheme: Scheme; version: number; setPref: (p: ThemePref) => void };
const ThemeCtx = createContext<Ctx>({ pref: "dark", scheme: "dark", version: 0, setPref: () => {} });

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState(() => ({ pref: getThemePref(), scheme: getScheme(), version: themeVersion() }));

  const apply = useCallback((p: ThemePref, save = true) => {
    const before = getScheme();
    const samePref = p === getThemePref();
    setThemePref(p, { save });
    const after = getScheme();
    // Nothing changed (e.g. "System" re-applied with the same phone setting): do nothing. Re-rendering
    // here could loop, because recolouring the system bars can itself fire an appearance event.
    if (samePref && after === before) return;
    setState({ pref: p, scheme: after, version: themeVersion() });
    if (after !== before) SystemUI.setBackgroundColorAsync(C.bg).catch(() => {});
  }, []);

  // "System" follows the phone's light/dark setting live, reacting only to a real change.
  useEffect(() => {
    const sub = Appearance.addChangeListener(({ colorScheme }) => {
      if (getThemePref() !== "system") return;
      const next = colorScheme === "light" ? "light" : "dark";
      if (next !== getScheme()) apply("system", false);
    });
    return () => sub.remove();
  }, [apply]);

  const value = useMemo(() => ({ ...state, setPref: apply }), [state, apply]);
  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}

export const useTheme = () => useContext(ThemeCtx);
