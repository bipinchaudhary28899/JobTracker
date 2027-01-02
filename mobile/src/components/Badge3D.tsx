// One achievement badge: the same 3D render the website shows, loaded from the server and kept in the
// phone's image cache. Touching it turns it toward the finger. A level that isn't reached yet shows as
// a dark blank of the same badge.
import { memo, useRef } from "react";
import { Animated, View, type GestureResponderEvent } from "react-native";
import { getServerUrl, type AchievementBadge } from "../api";
import { getScheme } from "../theme";

export type Tier = AchievementBadge["tier"];
export const TIERS: Tier[] = ["bronze", "silver", "gold", "platinum", "diamond"];
export const TIER_COLOR: Record<Tier, string> = {
  bronze: "#d08a4f", silver: "#c7d0da", gold: "#f2c230", platinum: "#b9d3ec", diamond: "#62d4ff",
};
export const TIER_LABEL: Record<Tier, string> = {
  bronze: "Bronze", silver: "Silver", gold: "Gold", platinum: "Platinum", diamond: "Diamond",
};

/** A level that isn't reached yet: the badge without its colour or shine. */
export const BLANK = {
  dark: { opacity: 0.42, filter: [{ grayscale: 1 }, { contrast: 0.85 }, { brightness: 0.62 }] },
  light: { opacity: 0.3, filter: [{ grayscale: 1 }, { contrast: 0.7 }, { brightness: 1.15 }] },
};

const deg = (v: Animated.Value) => v.interpolate({ inputRange: [-90, 90], outputRange: ["-90deg", "90deg"] });

export const Badge3D = memo(function Badge3D({ badge, tier, level, reached = true, size = 80 }: {
  /** The badge's key ("applications"). */
  badge: string; tier: Tier;
  /** The level's number. It's part of the picture, so a changed level needs a new address to leave the cache. */
  level?: number;
  reached?: boolean; size?: number;
}) {
  const rx = useRef(new Animated.Value(0)).current;
  const ry = useRef(new Animated.Value(0)).current;
  // Not on the native driver: there, aiming the spring again on every finger movement can start it from a
  // standstill each time, and the badge hardly moves. In JS it keeps its speed.
  const turn = (x: number, y: number) =>
    Animated.parallel([
      Animated.spring(ry, { toValue: x, useNativeDriver: false, friction: 9 }),
      Animated.spring(rx, { toValue: y, useNativeDriver: false, friction: 9 }),
    ]).start();
  // Plain touch events, so a badge inside a button or a list still taps and scrolls normally.
  const follow = ({ nativeEvent: e }: GestureResponderEvent) => {
    const at = (v: number) => Math.max(-1, Math.min(1, (v / size) * 2 - 1));
    turn(at(e.locationX) * 18, at(e.locationY) * -16);
  };
  const rest = () => turn(0, 0);

  return (
    <View
      style={{ width: size, height: size }}
      {...(reached ? { onTouchStart: follow, onTouchMove: follow, onTouchEnd: rest, onTouchCancel: rest } : null)}
    >
      <Animated.Image
        source={{ uri: `${getServerUrl()}/badges/${size > 88 ? 512 : 256}/${badge}-${tier}.webp${level ? `?n=${level}` : ""}` }}
        accessible={false}
        style={[
          { width: size, height: size, transform: [{ perspective: 600 }, { rotateX: deg(rx) }, { rotateY: deg(ry) }] },
          !reached && BLANK[getScheme() === "light" ? "light" : "dark"],
        ]}
      />
    </View>
  );
});
