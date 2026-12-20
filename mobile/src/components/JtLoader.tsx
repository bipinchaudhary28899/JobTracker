// Animated JobTracker loader (same as the web app's jt-loader): the J draws itself, the Signal dot
// pops and pings, then it all erases and loops every 1.6 s. With "reduce motion" on, only the dot
// gently fades. Use it wherever a screen or section is loading.
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Circle, G, Path } from "react-native-svg";
import { C } from "../theme";
import { Muted } from "./ui";

const APath = Animated.createAnimatedComponent(Path);
const ACircle = Animated.createAnimatedComponent(Circle);

// Path lengths in the 75×65 mark: the bar is 54 long, the curl 30 + a half circle of radius 17.
const BAR = 54;
const CURL = 30 + Math.PI * 17;
const LOOP = 1600;
// The ring reaches radius 22 around the dot at (64, 54): 11 past the right and bottom edges.
const PAD = 12;
const VB_W = 75 + PAD * 2;
const VB_H = 65 + PAD * 2;

export function JtLoader({ size = 52, label, style }: { size?: number; label?: string | null; style?: StyleProp<ViewStyle> }) {
  const t = useRef(new Animated.Value(0)).current;
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduced).catch(() => {});
  }, []);

  useEffect(() => {
    // SVG stroke props can't use the native driver; one small loader on screen is cheap.
    const loop = Animated.loop(Animated.timing(t, { toValue: 1, duration: reduced ? 1400 : LOOP, easing: Easing.linear, useNativeDriver: false }));
    loop.start();
    return () => loop.stop();
  }, [t, reduced]);

  // Timeline (0..1), matching the web keyframes: bar draws 0–22%, holds, erases 70–92%;
  // curl draws 14–42%, erases 74–96%; dot pops 38–50%, shrinks 80–96%; ring pings 48–80%.
  const barOffset = t.interpolate({ inputRange: [0, 0.22, 0.7, 0.92, 1], outputRange: [BAR, 0, 0, -BAR, -BAR] });
  const curlOffset = t.interpolate({ inputRange: [0, 0.14, 0.42, 0.74, 0.96, 1], outputRange: [CURL, CURL, 0, 0, -CURL, -CURL] });
  const dotR = reduced ? 8 : t.interpolate({ inputRange: [0, 0.38, 0.5, 0.8, 0.96, 1], outputRange: [0, 0, 8, 8, 0, 0] });
  const dotO = reduced ? t.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.35, 1, 0.35] }) : 1;
  const ringR = t.interpolate({ inputRange: [0, 0.48, 0.8, 1], outputRange: [8, 8, 22, 22] });
  const ringO = t.interpolate({ inputRange: [0, 0.48, 0.54, 0.8, 1], outputRange: [0, 0, 0.6, 0, 0] });

  return (
    <View style={[{ alignItems: "center", justifyContent: "center", gap: 12 }, style]} accessibilityRole="progressbar" accessibilityLabel={label ?? "Loading"}>
      {/* Room around the 75×65 mark for the ping ring (it grows past the edge, and Android clips SVGs). */}
      <Svg width={size * (VB_W / 75)} height={size * (VB_H / 75)} viewBox={`${-PAD} ${-PAD} ${VB_W} ${VB_H}`}>
        <G transform="translate(-13 -19)">
          <Path d="M24 28H78M56 28V58A17 17 0 0 1 22 58" fill="none" stroke={C.text} strokeOpacity={0.12} strokeWidth={12} />
          {reduced ? (
            <Path d="M24 28H78M56 28V58A17 17 0 0 1 22 58" fill="none" stroke={C.text} strokeWidth={12} />
          ) : (
            <>
              <APath d="M24 28H78" fill="none" stroke={C.text} strokeWidth={12} strokeDasharray={[BAR, BAR]} strokeDashoffset={barOffset} />
              <APath d="M56 28V58A17 17 0 0 1 22 58" fill="none" stroke={C.text} strokeWidth={12} strokeDasharray={[CURL, CURL]} strokeDashoffset={curlOffset} />
              <ACircle cx={77} cy={73} r={ringR} fill="none" stroke={C.primary} strokeWidth={1.6} opacity={ringO} />
            </>
          )}
          <ACircle cx={77} cy={73} r={dotR} fill={C.primary} opacity={dotO} />
        </G>
      </Svg>
      {label ? <Muted style={{ fontSize: 12 }}>{label}…</Muted> : null}
    </View>
  );
}
