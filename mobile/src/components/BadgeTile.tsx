// A badge at its current level, for the Achievements list. Opens a sheet with all of its levels, when
// each was reached and what's next. Same as the website's components/badge-tile.tsx.
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { AchievementBadge, AchievementSeries } from "../api";
import { C, ink, themed } from "../theme";
import { Badge3D, TIER_COLOR, TIER_LABEL } from "./Badge3D";
import { Text } from "./Typography";
import { Muted, Sheet } from "./ui";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const day = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
const num = (n: number) => n.toLocaleString("en-IN");

/** The highest level reached, or undefined before the first. */
export const currentLevel = (s: AchievementSeries) => s.badges.filter((b) => b.earned).pop();
const nextLevel = (s: AchievementSeries) => (s.next ? s.badges.find((b) => b.threshold === s.next!.threshold) : undefined);
const goal = (s: AchievementSeries, b: AchievementBadge) => (s.key === "response_rate" ? b.label : num(b.threshold));

/** "414 of 500 for Platinum", or why there's no number yet, or that there's nothing left to reach. */
function progressText(s: AchievementSeries) {
  const next = nextLevel(s);
  if (s.percentHint) return s.display;
  if (!next) return `${s.display} · highest level`;
  return `${s.display} of ${goal(s, next)} for ${TIER_LABEL[next.tier]}`;
}

/** One segment per level, filled in the level's own colour; the one being worked on fills up as you go. */
function LevelBar({ s }: { s: AchievementSeries }) {
  const next = nextLevel(s);
  return (
    <View style={{ flexDirection: "row", gap: 4 }}>
      {s.badges.map((b) => (
        <View key={b.id} style={st.track}>
          <View style={{ height: "100%", borderRadius: 3, backgroundColor: ink(TIER_COLOR[b.tier]), width: `${b.earned ? 100 : b === next ? Math.round(s.next!.progress * 100) : 0}%` }} />
        </View>
      ))}
    </View>
  );
}

export function BadgeTile({ s, locked }: { s: AchievementSeries; locked: boolean }) {
  const [open, setOpen] = useState(false);
  const now = currentLevel(s);
  const shown = now ?? s.badges[0];
  const level = now ? TIER_LABEL[now.tier] : locked ? "Premium" : "Not earned yet";
  const sub = locked ? `Up to ${s.badges[s.badges.length - 1].title}` : progressText(s);
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${s.name}, ${level}. ${sub}`}
        style={({ pressed }) => [st.tile, pressed && { backgroundColor: C.surface2 }]}
      >
        <Badge3D badge={s.key} tier={shown.tier} level={shown.threshold} reached={!!now} size={76} />
        <View style={{ flex: 1, gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
            <Text style={{ color: C.text, fontSize: 16, fontWeight: "700", flexShrink: 1 }} numberOfLines={1}>{s.name}</Text>
            <Text style={{ color: now ? ink(TIER_COLOR[now.tier]) : C.muted, fontSize: 13, fontWeight: "600" }}>{level}</Text>
          </View>
          {locked ? null : <LevelBar s={s} />}
          <Muted style={{ fontSize: 12 }}>{sub}</Muted>
        </View>
      </Pressable>
      {open ? <Levels s={s} locked={locked} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function Levels({ s, locked, onClose }: { s: AchievementSeries; locked: boolean; onClose: () => void }) {
  const now = currentLevel(s);
  const next = nextLevel(s);
  return (
    <Sheet visible onClose={onClose}>
      <View style={{ alignItems: "center", gap: 4 }}>
        <Badge3D badge={s.key} tier={(now ?? s.badges[0]).tier} level={(now ?? s.badges[0]).threshold} reached={!!now} size={168} />
        <Text style={{ color: C.text, fontSize: 20, fontWeight: "700", marginTop: 8 }} accessibilityRole="header">{s.name}</Text>
        {now ? (
          <Text style={{ color: ink(TIER_COLOR[now.tier]), fontSize: 14, fontWeight: "600" }}>
            {TIER_LABEL[now.tier]}{now.earnedAt ? ` since ${day(now.earnedAt)}` : ""}
          </Text>
        ) : null}
        <Muted style={{ textAlign: "center" }}>{s.description}</Muted>
      </View>
      {locked ? null : (
        <View style={{ gap: 8, marginTop: 16 }}>
          <LevelBar s={s} />
          <Text style={{ color: C.text, fontSize: 14, textAlign: "center" }}>{progressText(s)}</Text>
        </View>
      )}
      <View style={st.levels}>
        {s.badges.map((b) => (
          <View key={b.id} style={{ width: `${100 / Math.max(s.badges.length, 5)}%`, alignItems: "center" }}>
            <Badge3D badge={s.key} tier={b.tier} level={b.threshold} reached={b.earned} size={58} />
            <Text style={{ color: b.earned ? ink(TIER_COLOR[b.tier]) : C.muted, fontSize: 11, fontWeight: "600", marginTop: 6 }}>{TIER_LABEL[b.tier]}</Text>
            <Text style={{ color: C.faint, fontSize: 10, textAlign: "center" }}>
              {b.earned ? (b.earnedAt ? day(b.earnedAt) : "Reached") : b === next && !s.percentHint ? `${num(s.next!.remaining)}${s.key === "response_rate" ? " points" : ""} to go` : goal(s, b)}
            </Text>
          </View>
        ))}
      </View>
    </Sheet>
  );
}

const st = themed(() => ({
  tile: { flexDirection: "row", alignItems: "center", gap: 14, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface },
  track: { flex: 1, height: 6, borderRadius: 3, backgroundColor: C.surface2, overflow: "hidden" },
  levels: { flexDirection: "row", justifyContent: "center", marginTop: 18, paddingTop: 18, borderTopWidth: StyleSheet.hairlineWidth, borderColor: C.border },
}));
