// Plays once when someone gets Premium (the website's src/components/premium-welcome.tsx): the disc pops, the
// sparkle draws and fills, rings and sparks burst out, the words rise. The server keeps count (GET /me says
// account.premiumWelcome), so it plays once across the app and the website. Reduced motion shows the end picture.
import * as Haptics from "expo-haptics";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, AppState, Easing, Modal, Pressable, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { api, type Me } from "../api";
import { useAuth } from "../auth";
import { C, themed } from "../theme";
import { PremiumBadge } from "./PremiumBadge";
import { Button } from "./ui";

const APath = Animated.createAnimatedComponent(Path);
const STAR = "M9.94 15.5A2 2 0 0 0 8.5 14.06l-6.14-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.14a.5.5 0 0 1 .96 0l1.58 6.14a2 2 0 0 0 1.44 1.44l6.14 1.58a.5.5 0 0 1 0 .96l-6.14 1.58a2 2 0 0 0-1.44 1.44l-1.58 6.14a.5.5 0 0 1-.96 0z";
const STAR_LEN = 70; // a little over its outline, for the pen stroke
const VIOLET = "#6258C9";
const TOTAL = 2400;
const SPARKS = Array.from({ length: 22 }, (_, i) => ({
  angle: i * 16.4 + (i % 2) * 5, far: 90 + ((i * 7) % 5) * 13, size: [30, 16, 22][i % 3], tone: i % 3, wait: (i % 4) * 45,
}));

export function PremiumWelcome({ ready }: { ready: boolean }) {
  const { me, refreshMe } = useAuth();
  const [open, setOpen] = useState(false);
  // One clock in milliseconds; everything reads its own part of it. `clock` moves views, `pen` the SVG strokes.
  const clock = useRef(new Animated.Value(0)).current;
  const pen = useRef(new Animated.Value(0)).current;
  const due = ready && !!me?.account?.premiumWelcome && !me.privacy?.consentRequired;

  useEffect(() => {
    if (!due) return;
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then((reduce) => {
      if (cancelled) return;
      api("/me/premium-welcome", { method: "POST" }).catch(() => {}); // not again, here or on the website
      clock.setValue(reduce ? TOTAL : 0);
      pen.setValue(reduce ? TOTAL : 0);
      setOpen(true);
      if (reduce) return;
      Animated.parallel([
        Animated.timing(clock, { toValue: TOTAL, duration: TOTAL, easing: Easing.linear, useNativeDriver: true }),
        Animated.timing(pen, { toValue: TOTAL, duration: TOTAL, easing: Easing.linear, useNativeDriver: false }),
      ]).start();
      setTimeout(() => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); }, 1000);
    });
    return () => { cancelled = true; };
  }, [due, clock, pen]);

  // The app can stay open for days: ask again when it comes back to the front.
  const account = me?.user.id;
  useEffect(() => {
    if (!account) return;
    const sub = AppState.addEventListener("change", (s) => {
      if (s !== "active") return;
      api<Me>("/me").then((m) => (m.account?.premiumWelcome ? refreshMe() : undefined)).catch(() => {});
    });
    return () => sub.remove();
  }, [account, refreshMe]);

  const close = () => { setOpen(false); refreshMe().catch(() => {}); };

  const part = (v: Animated.Value, from: number, ms: number, out: [number, number], easing = Easing.bezier(0.22, 1, 0.36, 1)) =>
    v.interpolate({ inputRange: [from, from + ms], outputRange: out, extrapolate: "clamp", easing });
  const rise = (from: number) => ({ opacity: part(clock, from, 500, [0, 1]), transform: [{ translateY: part(clock, from, 500, [10, 0]) }] });
  const ring = (from: number) => ({
    opacity: clock.interpolate({ inputRange: [from, from + 130, from + 900], outputRange: [0, 0.7, 0], extrapolate: "clamp" }),
    transform: [{ scale: part(clock, from, 900, [1, 2.3], Easing.out(Easing.quad)) }],
  });
  const first = me?.user.name.trim().split(/\s+/)[0];

  return (
    <Modal visible={open} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={close}>
      <Pressable style={st.root} onPress={close} accessible={false}>
        <View style={st.stage} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Animated.View style={[st.ring, ring(1000)]} />
          <Animated.View style={[st.ring, ring(1160)]} />
          {SPARKS.map((s) => {
            const at = 1000 + s.wait;
            const move = (out: number[]) => clock.interpolate({ inputRange: [at, at + 210, at + 630, at + 1050], outputRange: out, extrapolate: "clamp" });
            return (
              <Animated.View
                key={s.angle}
                style={[st.spark, { marginLeft: -s.size / 2, marginTop: -s.size / 2, opacity: move([0, 1, 1, 0]), transform: [{ rotate: `${s.angle}deg` }, { translateY: move([-44, -s.far * 0.82, -s.far, -s.far - 8]) }, { scale: move([0.2, 0.9, 1, 0]) }] }]}
              >
                <Svg width={s.size} height={s.size} viewBox="0 0 24 24"><Path d={STAR} fill={[VIOLET, C.primary, "#B9B2F5"][s.tone]} /></Svg>
              </Animated.View>
            );
          })}
          <Animated.View style={[st.disc, { transform: [{ scale: part(clock, 150, 550, [0, 1], Easing.out(Easing.back(1.7))) }] }]}>
            <Svg width={62} height={62} viewBox="0 0 24 24">
              <APath
                d={STAR} fill="#FFFFFF" stroke="#FFFFFF" strokeWidth={1.1} strokeLinejoin="round"
                fillOpacity={part(pen, 950, 300, [0, 1])}
                strokeDasharray={[STAR_LEN, STAR_LEN]}
                strokeDashoffset={part(pen, 400, 650, [STAR_LEN, 0], Easing.bezier(0.65, 0, 0.35, 1))}
              />
            </Svg>
          </Animated.View>
        </View>
        <Animated.Text accessibilityRole="header" style={[st.title, rise(1150)]}>You&apos;re Premium{first ? `, ${first}` : ""}</Animated.Text>
        <Animated.Text style={[st.body, rise(1300)]}>Thank you for being here. This label now sits beside your name.</Animated.Text>
        <Animated.View style={[{ marginTop: 16 }, rise(1450)]}><PremiumBadge /></Animated.View>
        <Animated.View style={[{ marginTop: 28, minWidth: 180 }, rise(1600)]}><Button title="Continue" onPress={close} /></Animated.View>
      </Pressable>
    </Modal>
  );
}

const st = themed(() => ({
  root: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, backgroundColor: C.bg },
  stage: { width: 280, height: 270, alignItems: "center", justifyContent: "center" },
  disc: { width: 112, height: 112, borderRadius: 56, alignItems: "center", justifyContent: "center", backgroundColor: VIOLET },
  ring: { position: "absolute", width: 112, height: 112, borderRadius: 56, borderWidth: 2, borderColor: "#8F86E6" },
  spark: { position: "absolute", left: "50%", top: "50%" },
  title: { color: C.text, fontSize: 24, fontFamily: "InterTight_700Bold", letterSpacing: -0.4, textAlign: "center" },
  body: { marginTop: 8, color: C.muted, fontSize: 14, lineHeight: 20, fontFamily: "InterTight_400Regular", textAlign: "center" },
}));
