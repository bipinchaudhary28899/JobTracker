// Bottom tab bar: a plain full-width bar with icon + label per tab; the active tab is in the
// brand colour. Selection gives a light haptic tick. Swiping the screen sideways also moves tabs.
import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import * as Haptics from "expo-haptics";
import { useEffect, useState } from "react";
import { Keyboard, Platform, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { C, themed } from "../theme";
import { BrandIcon, type IconName } from "./BrandIcon";
import { Text } from "./Typography";

const BAR_HEIGHT = 58;

const ICONS: Record<string, IconName> = {
  Home: "dashboard",
  Applications: "applied",
  Activity: "activity",
  Portals: "company",
  More: "menu",
};

/**
 * Bottom space screens leave for content. The bar sits in the layout below the screens (not
 * floating over them), so only a little breathing room is needed.
 */
export function useTabBarSpace() {
  return 16;
}

/** A plain bottom bar: icon + label per tab, the active one in the brand colour. */
export function TabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const { bottom } = useSafeAreaInsets();
  const [hidden, setHidden] = useState(false);

  // Keep the bar out of the way of the keyboard (search fields on tab screens).
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", () => setHidden(true));
    const hide = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => setHidden(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  // Render the other tabs in the background shortly after start, so swiping to one for the first
  // time slides in a ready screen (with its data) instead of building it mid-animation.
  useEffect(() => {
    const t = setTimeout(() => {
      state.routes.forEach((r, i) => { if (i !== state.index) navigation.preload(r.name); });
    }, 1200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (hidden) return null;

  return (
    <View style={[st.bar, { paddingBottom: Math.max(bottom, 6), height: BAR_HEIGHT + Math.max(bottom, 6) }]}>
      {state.routes.map((route, i) => {
        const focused = state.index === i;
        const { options } = descriptors[route.key];
        const label = options.title ?? route.name;
        const onPress = () => {
          const e = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
          if (!focused && !e.defaultPrevented) {
            Haptics.selectionAsync().catch(() => {});
            navigation.navigate(route.name, route.params);
          }
        };
        return (
          <Pressable
            key={route.key}
            onPress={onPress}
            onLongPress={() => navigation.emit({ type: "tabLongPress", target: route.key })}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={label}
            android_ripple={{ color: C.border, borderless: true }}
            style={st.tab}
          >
            <BrandIcon name={ICONS[route.name] ?? "dashboard"} size={22} color={focused ? C.primary : C.muted} dot="transparent" />
            <Text style={[st.label, focused ? st.labelOn : null]} numberOfLines={1} maxFontSizeMultiplier={1.1}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const st = themed(() => ({
  bar: {
    flexDirection: "row",
    backgroundColor: C.bar,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: C.border,
  },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", gap: 3, paddingTop: 4 },
  label: { fontSize: 11, color: C.muted, fontWeight: "500" },
  labelOn: { color: C.primary, fontWeight: "600" },
}));
