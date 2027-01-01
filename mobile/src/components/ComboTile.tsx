// A badge for several goals together, for the Achievements list. Opens a sheet with each goal and how
// far along it is. Same as the website's components/combo-tile.tsx.
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { AchievementCombo } from "../api";
import { C, ink, themed } from "../theme";
import { Badge3D, TIER_COLOR } from "./Badge3D";
import { day } from "./BadgeTile";
import { Text } from "./Typography";
import { Muted, Sheet } from "./ui";

type Goal = AchievementCombo["parts"][number];

function Track({ p, color }: { p: Goal; color: string }) {
  return (
    <View style={st.track}>
      <View style={{ height: "100%", borderRadius: 3, backgroundColor: color, opacity: p.done ? 1 : 0.6, width: `${Math.floor(p.progress * 100)}%` }} />
    </View>
  );
}

export function ComboTile({ c, locked }: { c: AchievementCombo; locked: boolean }) {
  const [open, setOpen] = useState(false);
  const color = ink(TIER_COLOR[c.tier]);
  const done = c.parts.filter((p) => p.done).length;
  const state = c.earned ? "Earned" : locked ? "Premium" : "Not earned yet";
  const goals = c.parts.length > 2 ? `Gold in all ${c.parts.length} categories` : c.parts.map((p) => `${p.goal} ${p.label.toLowerCase()}`).join(" + ");
  const sub = locked || c.earned ? goals : `${goals} · ${done} of ${c.parts.length} done`;
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${c.name}, ${state}. ${sub}`}
        style={({ pressed }) => [st.tile, pressed && { backgroundColor: C.surface2 }]}
      >
        <Badge3D badge={c.key} tier={c.tier} reached={c.earned} size={76} />
        <View style={{ flex: 1, gap: 6 }}>
          <View>
            <Text style={{ color: C.text, fontSize: 16, fontWeight: "700" }}>{c.name}</Text>
            <Text style={{ color: c.earned ? color : C.muted, fontSize: 13, fontWeight: "600" }}>{state}</Text>
          </View>
          {locked ? null : (
            <View style={{ flexDirection: "row", gap: 4 }}>
              {c.parts.map((p) => <View key={p.label} style={{ flex: 1 }}><Track p={p} color={color} /></View>)}
            </View>
          )}
          <Muted style={{ fontSize: 12 }}>{sub}</Muted>
        </View>
      </Pressable>
      {open ? (
        <Sheet visible onClose={() => setOpen(false)}>
          <View style={{ alignItems: "center", gap: 4 }}>
            <Badge3D badge={c.key} tier={c.tier} reached={c.earned} size={168} />
            <Text style={{ color: C.text, fontSize: 20, fontWeight: "700", marginTop: 8 }} accessibilityRole="header">{c.name}</Text>
            {c.earned ? <Text style={{ color, fontSize: 14, fontWeight: "600" }}>Earned{c.earnedAt ? ` on ${day(c.earnedAt)}` : ""}</Text> : null}
            <Muted style={{ textAlign: "center" }}>{c.description}</Muted>
          </View>
          <View style={st.goals}>
            {c.parts.map((p) => (
              <View key={p.label} style={{ gap: 6 }} accessible accessibilityLabel={`${p.label}: ${p.status}${p.done ? ", done" : ""}`}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
                  <Text style={{ color: C.text, fontSize: 14, flexShrink: 1 }}>{p.done ? <Text style={{ color, fontWeight: "700" }}>✓ </Text> : null}{p.label}</Text>
                  <Muted style={{ fontSize: 13 }}>{p.status}</Muted>
                </View>
                {locked ? null : <Track p={p} color={color} />}
              </View>
            ))}
          </View>
        </Sheet>
      ) : null}
    </>
  );
}

const st = themed(() => ({
  tile: { flexDirection: "row", alignItems: "center", gap: 14, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface },
  track: { height: 6, borderRadius: 3, backgroundColor: C.surface2, overflow: "hidden" },
  goals: { gap: 14, marginTop: 18, paddingTop: 18, borderTopWidth: StyleSheet.hairlineWidth, borderColor: C.border },
}));
