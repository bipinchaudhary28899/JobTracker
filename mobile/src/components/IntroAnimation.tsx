import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, View } from "react-native";
import Svg, { Circle, G, Path } from "react-native-svg";
import { C, themed } from "../theme";
import { Text } from "./Typography";

// Cold-start brand intro: the J mark draws itself like a pen stroke, the Signal dot lands
// and pings, and a tracking caret sweeps across the wordmark. ~1.9s, tap to skip, and a
// plain fade when the system asks for reduced motion. The app renders and loads underneath,
// so nothing waits on the animation.
//
// Geometry is the brand mark (brand-icons.tsx JobTrackerMark), shifted to the origin:
//   top bar  M11 9 H65                      (54 long)
//   stem+cur M43 9 V39 A17 17 0 0 1 9 39    (30 + π·17 ≈ 83.4 long)
//   dot      (64, 54) r 8

const APath = Animated.createAnimatedComponent(Path);
const ACircle = Animated.createAnimatedComponent(Circle);

const BAR = 54;
const CURL = 30 + Math.PI * 17;
const PAD = 25; // room for the signal rings around the 75×65 mark
const MARK_W = 112;
const SCALE = MARK_W / 75;

const ease = Easing.bezier(0.22, 1, 0.36, 1); // easeOutQuint: confident, no wobble
const inOut = Easing.bezier(0.65, 0, 0.35, 1);

export function IntroAnimation({ onDone }: { onDone: () => void }) {
  const bar = useRef(new Animated.Value(0)).current;
  const curl = useRef(new Animated.Value(0)).current;
  const dot = useRef(new Animated.Value(0)).current;
  const ring1 = useRef(new Animated.Value(0)).current;
  const ring2 = useRef(new Animated.Value(0)).current;
  const sweep = useRef(new Animated.Value(0)).current;
  const tagline = useRef(new Animated.Value(0)).current;
  const exit = useRef(new Animated.Value(0)).current;
  const [wordW, setWordW] = useState(0);
  const leaving = useRef(false);

  const leave = () => {
    if (leaving.current) return;
    leaving.current = true;
    Animated.timing(exit, { toValue: 1, duration: 320, easing: inOut, useNativeDriver: true }).start(() => onDone());
  };

  useEffect(() => {
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (cancelled) return;
      if (reduce) {
        // Show the finished lockup, then fade straight into the app.
        [bar, curl, dot, sweep, tagline].forEach((v) => v.setValue(1));
        setTimeout(leave, 450);
        return;
      }
      const t = (v: Animated.Value, duration: number, delay: number, easing = ease, toValue = 1) =>
        Animated.timing(v, { toValue, duration, delay, easing, useNativeDriver: false });
      Animated.parallel([
        t(bar, 360, 0),
        t(curl, 520, 180, inOut),
        t(dot, 300, 600, Easing.out(Easing.back(2.2))),
        t(ring1, 620, 760, Easing.out(Easing.quad)),
        t(ring2, 620, 900, Easing.out(Easing.quad)),
        Animated.timing(sweep, { toValue: 1, duration: 560, delay: 780, easing: inOut, useNativeDriver: true }),
        Animated.timing(tagline, { toValue: 1, duration: 360, delay: 1180, easing: ease, useNativeDriver: true }),
      ]).start(({ finished }) => {
        if (finished && !cancelled) setTimeout(leave, 260);
      });
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ringR = (v: Animated.Value) => v.interpolate({ inputRange: [0, 1], outputRange: [8, 24] });
  const ringO = (v: Animated.Value) => v.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.55, 0] });
  const reveal = sweep.interpolate({ inputRange: [0, 1], outputRange: [0, wordW + 6] });

  return (
    <Animated.View
      pointerEvents="box-only"
      style={[
        StyleSheet.absoluteFill,
        st.root,
        {
          opacity: exit.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
          transform: [{ scale: exit.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] }) }],
        },
      ]}
    >
      <Pressable style={st.center} onPress={leave} accessibilityRole="image" accessibilityLabel="JobTracker. Manifest your next job.">
        <Svg width={(75 + PAD * 2) * SCALE} height={(65 + PAD * 2) * SCALE} viewBox={`${-PAD} ${-PAD} ${75 + PAD * 2} ${65 + PAD * 2}`}>
          <G>
            <APath
              d="M11 9H65" stroke={C.text} strokeWidth={12} fill="none"
              strokeDasharray={[BAR, BAR]}
              strokeDashoffset={bar.interpolate({ inputRange: [0, 1], outputRange: [BAR, 0] })}
            />
            <APath
              d="M43 9V39A17 17 0 0 1 9 39" stroke={C.text} strokeWidth={12} fill="none"
              strokeDasharray={[CURL, CURL]}
              strokeDashoffset={curl.interpolate({ inputRange: [0, 1], outputRange: [CURL, 0] })}
            />
            <ACircle cx={64} cy={54} r={ringR(ring1)} stroke={C.primary} strokeWidth={1.6} fill="none" opacity={ringO(ring1)} />
            <ACircle cx={64} cy={54} r={ringR(ring2)} stroke={C.primary} strokeWidth={1.2} fill="none" opacity={ringO(ring2)} />
            <ACircle cx={64} cy={54} r={dot.interpolate({ inputRange: [0, 1], outputRange: [0, 8] })} fill={C.primary} />
          </G>
        </Svg>

        <View style={st.wordmark}>
          <Text style={st.word} onLayout={(e) => setWordW(e.nativeEvent.layout.width)}>JobTracker</Text>
          {/* A cover in the background colour slides off to the right; its leading edge is the Signal caret. */}
          <Animated.View style={[st.cover, { transform: [{ translateX: reveal }] }]}>
            <Animated.View style={[st.caret, { opacity: sweep.interpolate({ inputRange: [0, 0.05, 0.9, 1], outputRange: [0, 1, 1, 0] }) }]} />
          </Animated.View>
        </View>

        <Animated.Text
          style={[
            st.tagline,
            {
              opacity: tagline,
              transform: [{ translateY: tagline.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }],
            },
          ]}
        >
          Manifest Your Next Job.
        </Animated.Text>
      </Pressable>
    </Animated.View>
  );
}

const st = themed(() => ({
  root: { backgroundColor: C.bg, zIndex: 100, elevation: 100 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", paddingBottom: 40 },
  wordmark: { marginTop: -8, overflow: "hidden", paddingRight: 6 },
  word: { color: C.text, fontSize: 32, fontFamily: "InterTight_700Bold", letterSpacing: -0.8 },
  cover: { position: "absolute", top: 0, bottom: 0, left: 0, width: 400, backgroundColor: C.bg },
  caret: { position: "absolute", left: 0, top: 6, bottom: 6, width: 3, borderRadius: 2, backgroundColor: C.primary },
  tagline: { marginTop: 10, color: C.muted, fontSize: 13, fontFamily: "InterTight_500Medium", letterSpacing: 0.4 },
}));
