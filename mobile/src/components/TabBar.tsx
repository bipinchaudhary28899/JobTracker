// Floating capsule tab bar. A Signal-green pill slides under the active icon;
// everything else stays quiet (muted icons, no dots). Selection gives a light haptic tick.
import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import * as Haptics from "expo-haptics";
import { useEffect, useRef, useState } from "react";
import { Animated, Keyboard, Platform, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { C } from "../theme";
import { BrandIcon, type IconName } from "./BrandIcon";
import { Text } from "./Typography";

const BAR_HEIGHT = 64;
const PILL_W = 52;
const PILL_H = 32;

const ICONS: Record<string, IconName> = {
  Home: "dashboard",
  Applications: "applied",
  Activity: "activity",
  Portals: "company",
  Profile: "settings",
};

const barBottom = (insetBottom: number) => Math.max(insetBottom, 10) + 6;

/** Space screens leave at the bottom so content can scroll clear of the floating bar. */
export function useTabBarSpace() {
  const { bottom } = useSafeAreaInsets();
  return BAR_HEIGHT + barBottom(bottom) + 16;
}

export function TabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const { bottom } = useSafeAreaInsets();
  const [width, setWidth] = useState(0);
  const [hidden, setHidden] = useState(false);
  const x = useRef(new Animated.Value(0)).current;
  const tabW = width / state.routes.length;

  useEffect(() => {
    if (!width) return;
    Animated.spring(x, {
      toValue: state.index * tabW + (tabW - PILL_W) / 2,
      useNativeDriver: true,
      damping: 18,
      stiffness: 220,
      mass: 0.8,
    }).start();
  }, [state.index, tabW, width, x]);

  // Keep the bar out of the way of the keyboard (search fields on tab screens).
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", () => setHidden(true));
    const hide = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => setHidden(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  if (hidden) return null;

  return (
    <View pointerEvents="box-none" style={[st.wrap, { bottom: barBottom(bottom) }]}>
      <View style={st.bar} onLayout={(e) => setWidth(e.nativeEvent.layout.width - 12)}>
        {width ? <Animated.View style={[st.pill, { transform: [{ translateX: x }] }]} /> : null}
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
              style={st.tab}
            >
              <View style={st.iconBox}>
                <BrandIcon
                  name={ICONS[route.name] ?? "dashboard"}
                  size={22}
                  color={focused ? C.primaryText : C.muted}
                  dot={focused ? C.primaryText : "transparent"}
                />
              </View>
              <Text style={[st.label, focused ? st.labelOn : null]} numberOfLines={1} maxFontSizeMultiplier={1.1}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { position: "absolute", left: 16, right: 16 },
  bar: {
    height: BAR_HEIGHT,
    flexDirection: "row",
    paddingHorizontal: 6,
    borderRadius: 24,
    backgroundColor: "#141416",
    borderWidth: 1,
    borderColor: "rgba(238,238,238,0.08)",
    elevation: 14,
    shadowColor: "#000",
    shadowOpacity: 0.45,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
  },
  pill: {
    position: "absolute",
    top: 7,
    left: 6,
    width: PILL_W,
    height: PILL_H,
    borderRadius: PILL_H / 2,
    backgroundColor: C.primary,
  },
  tab: { flex: 1, alignItems: "center", paddingTop: 7, gap: 3 },
  iconBox: { width: PILL_W, height: PILL_H, alignItems: "center", justifyContent: "center" },
  label: { fontSize: 10.5, color: C.muted, fontWeight: "500" },
  labelOn: { color: C.text, fontWeight: "600" },
});
