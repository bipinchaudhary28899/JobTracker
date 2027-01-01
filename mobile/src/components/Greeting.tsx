// The top of Home, like the website's src/components/greeting.tsx: hello in one language after another, and a quote.
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, AppState, Pressable, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { anotherQuote, HELLOS, QUOTES, SWAP_MS } from "../greetings";
import { C, themed } from "../theme";
import { Text } from "./Typography";

/** "Hello Aarav 👋" on one line, with hello in one language after another. It only runs while Home is on screen, and stays "Hello" with reduced motion. */
export function Hello({ name }: { name: string }) {
  const [i, setI] = useState(0);
  const shown = useRef(new Animated.Value(1)).current;
  useFocusEffect(useCallback(() => {
    let timer: ReturnType<typeof setInterval> | undefined, left = false;
    AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then((reduce) => {
      if (left || reduce) return;
      timer = setInterval(() => { if (AppState.currentState === "active") setI((n) => (n + 1) % HELLOS.length); }, SWAP_MS);
    });
    return () => { left = true; clearInterval(timer); };
  }, []));
  useEffect(() => {
    if (!i) return;
    shown.setValue(0);
    const a = Animated.timing(shown, { toValue: 1, duration: 300, useNativeDriver: true });
    a.start();
    return () => { a.stop(); shown.setValue(1); };
  }, [i, shown]);
  const word = HELLOS[i][0];
  return (
    <View accessible accessibilityRole="header" accessibilityLabel={`Hello ${name}`} style={st.line}>
      <Animated.View style={[{ opacity: shown, transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }]}>
        <Text numberOfLines={1} maxFontSizeMultiplier={1.15} style={[st.word, { color: C.primary }]}>{word}</Text>
      </Animated.View>
      <Text numberOfLines={1} maxFontSizeMultiplier={1.15} style={[st.word, { flexShrink: 1 }]}>{name} 👋</Text>
    </View>
  );
}

/** A random quote each time Home opens. Tap it for another. */
export function QuoteLine() {
  const [q, setQ] = useState(() => anotherQuote());
  const first = useRef(true);
  useFocusEffect(useCallback(() => {
    if (first.current) { first.current = false; return; }
    setQ((now) => anotherQuote(now));
  }, []));
  const { text, by } = QUOTES[q];
  return (
    <Pressable onPress={() => setQ(anotherQuote(q))} hitSlop={8} accessibilityRole="button" accessibilityLabel={`“${text}” ${by}`} accessibilityHint="Shows another quote"
      style={({ pressed }) => [st.quote, pressed && { opacity: 0.6 }]}>
      <Text style={{ flex: 1, color: C.muted, fontSize: 14, lineHeight: 20 }}>“{text}” <Text style={{ color: C.muted, fontSize: 12 }}>{by}</Text></Text>
      <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke={C.muted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ marginTop: 3 }}>
        <Path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16M8 16H3v5" />
      </Svg>
    </Pressable>
  );
}

const st = themed(() => ({
  line: { height: 36, flexDirection: "row", alignItems: "center", gap: 6 },
  word: { color: C.text, fontSize: 22, fontWeight: "700" },
  quote: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
}));
