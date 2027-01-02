// Plays when a badge is earned or levels up (the website's src/components/badge-celebration.tsx): the badge lands
// as it was and heats up, the new metal rises through it (its colour, number and level name change as the line
// passes, and the old metal flakes off), then it spins and its own outline bursts outward. The server keeps count
// (GET /achievements/celebrate), so each one plays once across the app and the website. Reduced motion shows the end.
import * as Haptics from "expo-haptics";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, AppState, Easing, Image, Modal, StyleSheet, View } from "react-native";
import Svg, { Defs, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import { api, getServerUrl, onSaved, type BadgeLevel, type BadgeMoment, type DueBadges } from "../api";
import { useAuth } from "../auth";
import { navRef } from "../navigation";
import { C, getScheme, ink, themed } from "../theme";
import { BLANK, TIER_COLOR, TIER_LABEL } from "./Badge3D";
import { Button } from "./ui";

const SIZE = 200;
const BOX = 300; // the burst around the badge
const TOTAL = 4200;
const POUR = { from: 1300, ms: 1150 };
const BURST = 2450;
const GREY = "#8A8C93";
const OUTLINE: Record<BadgeMoment["shape"], string> = {
  hex: "M0-68 59-34V34L0 68-59 34V-34Z",
  round: "M0-62A62 62 0 1 1 0 62 62 62 0 1 1 0-62Z",
  crest: "M0-64A64 64 0 1 1 0 64 64 64 0 1 1 0-64Z",
  shield: "M0-66C18-54 38-50 56-50V-4C56 32 32 54 0 68-32 54-56 32-56-4V-50C-38-50-18-54 0-66Z",
};
/** How wide each badge is from its bottom (0) to its top (1), so the line stays on it. */
const WIDTH: Record<BadgeMoment["shape"], [at: number[], width: number[]]> = {
  hex: [[0, 0.04, 0.27, 0.73, 0.96, 1], [0, 0.05, 0.84, 0.84, 0.05, 0]],
  round: [[0, 0.04, 0.1, 0.2, 0.35, 0.5, 0.65, 0.8, 0.9, 0.96, 1], [0, 0.15, 0.5, 0.74, 0.9, 0.95, 0.9, 0.74, 0.5, 0.15, 0]],
  crest: [[0, 0.04, 0.1, 0.2, 0.35, 0.5, 0.65, 0.8, 0.9, 0.96, 1], [0, 0.15, 0.5, 0.74, 0.9, 0.95, 0.9, 0.74, 0.5, 0.15, 0]],
  shield: [[0, 0.04, 0.22, 0.41, 0.61, 0.85, 0.93, 1], [0, 0.08, 0.52, 0.76, 0.85, 0.85, 0.3, 0]],
};
const LINE = 26;
const BAR = 224;
const SPARKS = Array.from({ length: 22 }, (_, i) => ({
  angle: i * 16.4 + (i % 2) * 5, far: 124 + ((i * 7) % 5) * 11, size: [13, 7, 10][i % 3], tone: i % 3, wait: (i % 4) * 45,
}));
const CHIPS = Array.from({ length: 12 }, (_, i) => {
  const up = i / 12;
  return { x: (0.12 + ((i * 37) % 76) / 100) * SIZE, y: (0.86 - up * 0.74) * SIZE, size: 5 + ((i * 5) % 4) * 2, dx: (((i * 29) % 11) - 5) * 8, turn: 160 + ((i * 53) % 7) * 60, wait: 1450 + up * 850 };
});
const OUT = Easing.bezier(0.22, 1, 0.36, 1);
const RISE = Easing.bezier(0.5, 0, 0.3, 1);
const art = (b: BadgeMoment, l: BadgeLevel) => `${getServerUrl()}/badges/512/${b.key}-${l.tier}.webp${l.at ? `?n=${l.at}` : ""}`;
const id = (b: BadgeMoment) => `${b.key}:${b.to.at}`;

export function BadgeCelebration({ ready }: { ready: boolean }) {
  const { me } = useAuth();
  const [due, setDue] = useState<DueBadges | null>(null);
  const [i, setI] = useState(0);
  const [reduce, setReduce] = useState(false);
  const account = me?.user.id;
  // Premium's own celebration goes first; the badges play the next time the app asks.
  const may = ready && !!account && !me?.privacy?.consentRequired && !me?.account?.premiumWelcome;
  const busy = useRef(false);

  const check = useCallback(async () => {
    if (busy.current || AppState.currentState !== "active") return;
    busy.current = true;
    try {
      const d = await api<DueBadges>("/achievements/celebrate");
      if (!d.show.length) { busy.current = false; return; }
      const first = d.show[0];
      const pictures = Promise.all([art(first, first.to), ...(first.from ? [art(first, first.from)] : [])].map((u) => Image.prefetch(u).catch(() => false)));
      await Promise.race([pictures, new Promise((ok) => setTimeout(ok, 4000))]);
      setReduce(await AccessibilityInfo.isReduceMotionEnabled().catch(() => false));
      api("/achievements/celebrate", { method: "POST", body: { levels: d.levels } }).catch(() => {}); // not again, here or on the website
      setI(0);
      setDue(d); // stays busy until it's closed
    } catch {
      busy.current = false; // offline, or a server from before this
    }
  }, []);

  // When the app opens, when it comes back to the front, and shortly after something is saved.
  useEffect(() => {
    if (!may) return;
    let soon: ReturnType<typeof setTimeout> | undefined;
    const ask = (ms: number) => { clearTimeout(soon); soon = setTimeout(check, ms); };
    ask(600);
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") ask(600); });
    const off = onSaved(() => ask(700));
    return () => { clearTimeout(soon); sub.remove(); off(); };
  }, [may, account, check]);

  const b = due?.show[i];
  const upcoming = due?.show[i + 1];
  useEffect(() => {
    if (upcoming) for (const l of [upcoming.to, upcoming.from]) if (l) Image.prefetch(art(upcoming, l)).catch(() => {});
  }, [upcoming]);
  const close = () => { setDue(null); busy.current = false; };

  return (
    <Modal visible={!!b} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={close}>
      {b ? (
        <Moment
          key={id(b)} b={b} reduce={reduce} last={!upcoming} more={due.more} count={due.show.length > 1 ? `${i + 1} of ${due.show.length}` : null}
          onNext={() => (upcoming ? setI(i + 1) : close())} onClose={close}
        />
      ) : null}
    </Modal>
  );
}

function Moment({ b, reduce, last, more, count, onNext, onClose }: {
  b: BadgeMoment; reduce: boolean; last: boolean; more: number; count: string | null; onNext: () => void; onClose: () => void;
}) {
  // One clock in milliseconds; every part reads its own stretch of it.
  const clock = useRef(new Animated.Value(reduce ? TOTAL : 0)).current;
  useEffect(() => {
    if (reduce) return;
    const run = Animated.timing(clock, { toValue: TOTAL, duration: TOTAL, easing: Easing.linear, useNativeDriver: true });
    run.start();
    const buzz = setTimeout(() => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); }, BURST);
    return () => { run.stop(); clearTimeout(buzz); };
  }, [clock, reduce]);

  const to = TIER_COLOR[b.to.tier];
  const from = b.from ? TIER_COLOR[b.from.tier] : GREY;
  const part = (at: number, ms: number, out: [number, number], easing = OUT) =>
    clock.interpolate({ inputRange: [at, at + ms], outputRange: out, extrapolate: "clamp", easing });
  const keys = <T extends number | string>(inputRange: number[], outputRange: T[]) => clock.interpolate({ inputRange, outputRange: outputRange as number[], extrapolate: "clamp" });
  const climb = part(POUR.from, POUR.ms, [0, 1], RISE);
  const rise = (at: number) => ({ opacity: part(at, 500, [0, 1]), transform: [{ translateY: part(at, 500, [10, 0]) }] });
  const ring = (at: number) => ({ opacity: keys([at, at + 150, at + 1000], [0, 0.9, 0]), transform: [{ scale: part(at, 1000, [0.9, 1.75], Easing.out(Easing.quad)) }] });
  const word = { from: 1550, ms: 700 };
  const was = b.from ? b.tiers.indexOf(b.from.tier) : -1;
  const at = b.tiers.indexOf(b.to.tier);
  const level = b.from ? TIER_LABEL[b.from.tier] : "Not earned";

  return (
    <View style={st.root}>
      <View style={st.stage} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Animated.View style={[st.fill, { opacity: keys([200, 1250, 2300], [0, 1, 0]) }]}><Glow color={from} /></Animated.View>
        <Animated.View style={[st.fill, { opacity: keys([1500, 2540, 3100], [0, 1, 0.8]), transform: [{ scale: keys([1500, 2540, 3100], [0.8, 1.15, 1]) }] }]}><Glow color={to} /></Animated.View>
        {[BURST, BURST + 170].map((t) => (
          <Animated.View key={t} style={[st.fill, ring(t)]}>
            <Svg width={BOX} height={BOX} viewBox="-100 -100 200 200"><Path d={OUTLINE[b.shape]} fill="none" stroke={to} strokeWidth={2.5} strokeLinejoin="round" /></Svg>
          </Animated.View>
        ))}
        {SPARKS.map((s) => {
          const t = BURST + s.wait;
          const range = [t, t + 230, t + 690, t + 1150];
          return (
            <Animated.View
              key={s.angle}
              style={[st.spark, {
                width: s.size, height: s.size * 2, marginLeft: -s.size / 2, marginTop: -s.size, opacity: keys(range, [0, 1, 1, 0]),
                transform: [{ rotate: `${s.angle}deg` }, { translateY: keys(range, [-80, -s.far * 0.84, -s.far, -s.far - 8]) }, { scale: keys(range, [0.2, 0.9, 1, 0]) }],
              }]}
            >
              <Svg width={s.size} height={s.size * 2} viewBox="-3.5 -7 7 14"><Path d="M0-7 3.5 0 0 7-3.5 0Z" fill={[to, "#FFFFFF", from][s.tone]} /></Svg>
            </Animated.View>
          );
        })}
        <Animated.View style={[st.badge, { opacity: part(100, 300, [0, 1]), transform: [{ scale: part(100, 600, [0.3, 1], Easing.out(Easing.back(1.7))) }] }]}>
          <Animated.View
            style={[st.badge, {
              transform: [
                { perspective: 700 },
                { translateX: keys([700, 830, 960, 1090, 1220, 1350], [0, -2, 3, -3, 2, 0]) },
                { rotateZ: keys([700, 830, 960, 1090, 1220, 1350], ["0deg", "-1.5deg", "1.8deg", "-2deg", "1.5deg", "0deg"]) },
                // A full turn whose back is the front again, so the number never reads backwards.
                { rotateY: keys([BURST, BURST + 168, BURST + 169, BURST + 483, BURST + 484, BURST + 700, BURST + 1050], ["0deg", "90deg", "-90deg", "90deg", "-90deg", "-25deg", "0deg"]) },
                { scale: keys([BURST, BURST + 480, BURST + 1050], [1, 1.16, 1]) },
              ],
            }]}
          >
            <Wipe clock={clock} at={POUR.from} ms={POUR.ms} height={SIZE} width={SIZE} side="old">
              <Image source={{ uri: art(b, b.from ?? b.to) }} style={[st.badge, !b.from && BLANK[getScheme() === "light" ? "light" : "dark"]]} />
            </Wipe>
            <Wipe clock={clock} at={POUR.from} ms={POUR.ms} height={SIZE} width={SIZE} side="new">
              <Image source={{ uri: art(b, b.to) }} style={st.badge} />
            </Wipe>
            <Animated.View style={[st.line, { opacity: keys([POUR.from, POUR.from + 60], [0, 1]), transform: [{ translateY: climb.interpolate({ inputRange: [0, 1], outputRange: [SIZE, 0] }) }, { scaleX: climb.interpolate({ inputRange: WIDTH[b.shape][0], outputRange: WIDTH[b.shape][1] }) }] }]}>
              <HotLine color={to} />
            </Animated.View>
          </Animated.View>
          {CHIPS.map((c) => (
            <Animated.View
              key={c.wait}
              style={{
                position: "absolute", left: c.x, top: c.y, width: c.size, height: c.size, borderRadius: 1.5, backgroundColor: from,
                opacity: keys([c.wait, c.wait + 110, c.wait + 710, c.wait + 950], [0, 1, 1, 0]),
                transform: [{ translateX: part(c.wait, 950, [0, c.dx], Easing.linear) }, { translateY: part(c.wait, 950, [0, 140], Easing.in(Easing.quad)) }, { rotate: keys([c.wait, c.wait + 950], ["0deg", `${c.turn}deg`]) }],
              }}
            />
          ))}
        </Animated.View>
      </View>

      <Animated.Text style={st.kind} importantForAccessibility="no">{b.from ? "Level up" : "New badge"}{count ? ` · ${count}` : ""}</Animated.Text>
      <Animated.Text style={st.name} accessibilityRole="header" accessibilityLabel={`${b.name}, ${b.from ? `now ${b.word}` : b.tiers.length ? `${b.word} earned` : "earned"}`}>{b.name}</Animated.Text>
      <View style={st.wordBox} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Wipe clock={clock} at={word.from} ms={word.ms} height={42} width={BOX} side="old"><Animated.Text style={[st.word, { color: ink(from) }]}>{level}</Animated.Text></Wipe>
        <Wipe clock={clock} at={word.from} ms={word.ms} height={42} width={BOX} side="new"><Animated.Text style={[st.word, { color: ink(to) }]}>{b.word}</Animated.Text></Wipe>
      </View>
      {b.tiers.length ? (
        <View style={st.bar} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {b.tiers.map((t, n) => (
            <View key={t} style={st.step}>
              {n <= at ? <Animated.View style={{ height: 6, borderRadius: 3, backgroundColor: ink(TIER_COLOR[t]), transform: [{ translateX: n > was ? part(word.from, word.ms, [-BAR / b.tiers.length, 0], RISE) : 0 }] }} /> : null}
            </View>
          ))}
        </View>
      ) : null}
      <Animated.Text style={[st.detail, rise(2600)]}>{b.detail}{last && more > 0 ? ` You also earned ${more} more.` : ""}</Animated.Text>
      <Animated.View style={[st.buttons, rise(2800)]}>
        <Button title={last ? "See badges" : "Skip"} variant="outline" onPress={() => { onClose(); if (last && navRef.isReady()) navRef.navigate("Achievements"); }} />
        <Button title={last ? "Continue" : "Next badge"} onPress={onNext} />
      </Animated.View>
    </View>
  );
}

/** The hot metal at the line: white in the middle, the new level's colour around it, nothing at the ends. */
function HotLine({ color }: { color: string }) {
  return (
    <Svg width={SIZE} height={LINE} viewBox="0 0 100 100" preserveAspectRatio="none">
      <Defs>
        <RadialGradient id="h" cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor="#FFFFFF" /><Stop offset="0.3" stopColor="#FFFFFF" stopOpacity={0.95} /><Stop offset="0.6" stopColor={color} stopOpacity={0.6} /><Stop offset="1" stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width={100} height={100} fill="url(#h)" />
    </Svg>
  );
}

/** Shows its content above ("old") or below ("new") a line that climbs from the bottom to the top. */
function Wipe({ clock, at, ms, width, height, side, children }: {
  clock: Animated.Value; at: number; ms: number; width: number; height: number; side: "old" | "new"; children: React.ReactNode;
}) {
  const sign = side === "new" ? 1 : -1;
  const move = (k: number) => clock.interpolate({ inputRange: [at, at + ms], outputRange: side === "new" ? [height * k, 0] : [0, height * k], extrapolate: "clamp", easing: RISE });
  return (
    <Animated.View style={{ position: "absolute", left: 0, top: 0, width, height, overflow: "hidden", transform: [{ translateY: move(sign) }] }}>
      <Animated.View style={{ width, height, transform: [{ translateY: move(-sign) }] }}>{children}</Animated.View>
    </Animated.View>
  );
}

function Glow({ color }: { color: string }) {
  return (
    <Svg width={BOX} height={BOX}>
      <Defs><RadialGradient id="g" cx="50%" cy="50%" r="50%"><Stop offset="0" stopColor={color} stopOpacity={0.4} /><Stop offset="1" stopColor={color} stopOpacity={0} /></RadialGradient></Defs>
      <Rect width={BOX} height={BOX} fill="url(#g)" />
    </Svg>
  );
}

const st = themed(() => ({
  root: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, backgroundColor: C.bg },
  stage: { width: BOX, height: BOX, alignItems: "center", justifyContent: "center" },
  fill: { ...StyleSheet.absoluteFill },
  badge: { width: SIZE, height: SIZE },
  line: { position: "absolute", left: 0, top: -LINE / 2, width: SIZE, height: LINE },
  spark: { position: "absolute", left: "50%", top: "50%" },
  kind: { color: C.muted, fontSize: 14, fontFamily: "InterTight_400Regular" },
  name: { marginTop: 4, color: C.text, fontSize: 20, fontFamily: "InterTight_600SemiBold", textAlign: "center" },
  wordBox: { marginTop: 2, width: BOX, height: 42 },
  word: { width: BOX, height: 42, lineHeight: 42, fontSize: 30, fontFamily: "InterTight_700Bold", letterSpacing: -0.6, textAlign: "center" },
  bar: { marginTop: 14, width: BAR, flexDirection: "row", gap: 4 },
  step: { flex: 1, height: 6, borderRadius: 3, backgroundColor: C.surface2, overflow: "hidden" },
  detail: { marginTop: 16, maxWidth: 320, color: C.muted, fontSize: 14, lineHeight: 20, fontFamily: "InterTight_400Regular", textAlign: "center" },
  buttons: { marginTop: 24, flexDirection: "row", gap: 10 },
}));
