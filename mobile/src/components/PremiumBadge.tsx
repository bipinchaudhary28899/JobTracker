// The violet label beside a Premium member's name (the web app's src/components/premium-badge.tsx).
import { View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { C } from "../theme";
import { Text } from "./Typography";

export function PremiumBadge() {
  return (
    <View accessible accessibilityLabel="Premium" style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 0, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: C.premium }}>
      <Svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke={C.premiumText} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <Path d="M9.94 15.5A2 2 0 0 0 8.5 14.06l-6.14-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.14a.5.5 0 0 1 .96 0l1.58 6.14a2 2 0 0 0 1.44 1.44l6.14 1.58a.5.5 0 0 1 0 .96l-6.14 1.58a2 2 0 0 0-1.44 1.44l-1.58 6.14a.5.5 0 0 1-.96 0z" />
        <Path d="M20 3v4M22 5h-4" />
      </Svg>
      <Text style={{ color: C.premiumText, fontSize: 12, fontWeight: "600" }}>Premium</Text>
    </View>
  );
}
