// Swipe left/right on a tab screen to move to the next/previous bottom tab (the "shift" tab
// animation slides the new screen in from that side).
//
// The swipe is caught in the bubble phase only, so anything inside that scrolls sideways (filter
// chips, the heatmap, badge rows) keeps its own swipe: when it starts scrolling natively, Android
// cancels this gesture and the tab stays put. Vertical scrolling is untouched.
import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import { useNavigation } from "@react-navigation/native";
import * as Haptics from "expo-haptics";
import { type ComponentType, useMemo, useRef } from "react";
import { Animated, PanResponder, type PanResponderGestureState, View } from "react-native";
import type { TabParams } from "../nav";

const CLAIM = 18; // px sideways before the swipe is ours
const DISTANCE = 70; // px to switch on release…
const VELOCITY = 0.45; // …or a quick flick

const sideways = (g: PanResponderGestureState) => Math.abs(g.dx) > CLAIM && Math.abs(g.dx) > Math.abs(g.dy) * 2;

function SwipeArea({ children }: { children: React.ReactNode }) {
  const navigation = useNavigation<BottomTabNavigationProp<TabParams>>();
  const nudge = useRef(new Animated.Value(0)).current;
  const settle = () => Animated.spring(nudge, { toValue: 0, useNativeDriver: true, speed: 30, bounciness: 0 }).start();

  const responder = useMemo(() => {
    const target = (dx: number) => {
      const st = navigation.getState();
      const i = st.index + (dx < 0 ? 1 : -1);
      return i >= 0 && i < st.routes.length ? st.routes[i].name : null;
    };
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => sideways(g) && target(g.dx) !== null,
      onPanResponderTerminationRequest: () => true,
      // A little give under the finger so the swipe feels connected.
      onPanResponderMove: (_, g) => nudge.setValue(Math.max(-40, Math.min(40, g.dx * 0.25))),
      onPanResponderRelease: (_, g) => {
        const next = Math.abs(g.dx) > Math.abs(g.dy) && (Math.abs(g.dx) > DISTANCE || (Math.abs(g.vx) > VELOCITY && Math.abs(g.dx) > CLAIM * 2))
          ? target(g.dx)
          : null;
        if (next) {
          Haptics.selectionAsync().catch(() => {});
          navigation.navigate(next as keyof TabParams);
          // Leave this screen where the finger left it while it slides out (no snap back);
          // straighten it once it's hidden.
          setTimeout(() => nudge.setValue(0), 300);
        } else settle();
      },
      onPanResponderTerminate: settle,
    });
  }, [navigation, nudge]);

  return (
    <Animated.View style={{ flex: 1, transform: [{ translateX: nudge }] }} {...responder.panHandlers}>
      {children}
    </Animated.View>
  );
}

/** Wraps a tab screen so swiping sideways moves between tabs. */
export function swipeable<P extends object>(Screen: ComponentType<P>) {
  function Swipeable(props: P) {
    return (
      <SwipeArea>
        <View style={{ flex: 1 }}><Screen {...props} /></View>
      </SwipeArea>
    );
  }
  Swipeable.displayName = `Swipeable(${Screen.displayName ?? Screen.name})`;
  return Swipeable;
}
