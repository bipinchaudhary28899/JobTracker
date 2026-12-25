// Choosing one thing from a list: a row styled like a field, and the sheet it opens.
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { C, themed } from "../theme";
import { BrandIcon } from "./BrandIcon";
import { Text } from "./Typography";
import { Field, Muted, Sheet } from "./ui";

/** A field-styled row that opens a picker sheet. */
export function SelectRow({
  label, value, placeholder, onPress, error,
}: { label: string; value: string | null; placeholder: string; onPress: () => void; error?: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={st.label}>{label}</Text>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value ?? "none"}`}
        style={({ pressed }) => [st.select, error ? { borderColor: "rgba(255,90,95,0.6)" } : null, pressed && { opacity: 0.8 }]}
      >
        <Text style={{ color: value ? C.text : C.faint, fontSize: 15, flex: 1 }} numberOfLines={1}>{value ?? placeholder}</Text>
        <View style={{ transform: [{ rotate: "90deg" }] }}><BrandIcon name="chevron" size={16} color={C.muted} dot="transparent" /></View>
      </Pressable>
      {error ? <Text style={st.error}>{error}</Text> : null}
    </View>
  );
}

/** Bottom-sheet list picker with an optional search box. `none` names the empty choice; null leaves it out. */
export function PickerSheet({
  title, options, value, onPick, onClose, searchable, empty, none = "None",
}: {
  title: string; options: { value: string; label: string }[]; value: string | null; onPick: (v: string | null) => void;
  onClose: () => void; searchable?: boolean; empty?: string; none?: string | null;
}) {
  const [q, setQ] = useState("");
  const query = q.trim().toLowerCase();
  const shown = query ? options.filter((o) => o.label.toLowerCase().includes(query)) : options;
  return (
    <Sheet visible onClose={onClose} title={title}>
      {searchable ? (
        <View style={{ marginBottom: 8 }}>
          <Field label="Search" value={q} onChangeText={setQ} placeholder="Type to filter" autoCorrect={false} />
        </View>
      ) : null}
      <ScrollView style={{ maxHeight: 400 }} keyboardShouldPersistTaps="handled">
        {none === null ? null : (
          <Pressable onPress={() => onPick(null)} style={({ pressed }) => [st.option, pressed && { backgroundColor: C.surface }]}>
            <Text style={{ color: C.muted, flex: 1, fontSize: 15 }}>{none}</Text>
            {!value ? <Text style={{ color: C.primary, fontWeight: "700" }}>✓</Text> : null}
          </Pressable>
        )}
        {shown.map((o) => (
          <Pressable key={o.value} onPress={() => onPick(o.value)} style={({ pressed }) => [st.option, pressed && { backgroundColor: C.surface }]}>
            <Text style={{ color: C.text, flex: 1, fontSize: 15 }} numberOfLines={1}>{o.label}</Text>
            {value === o.value ? <Text style={{ color: C.primary, fontWeight: "700" }}>✓</Text> : null}
          </Pressable>
        ))}
        {!options.length && empty ? <Muted style={{ padding: 8 }}>{empty}</Muted> : null}
        {options.length && !shown.length ? <Muted style={{ padding: 8 }}>No match for "{q.trim()}".</Muted> : null}
      </ScrollView>
    </Sheet>
  );
}

const st = themed(() => ({
  error: { color: C.danger, fontSize: 12 },
  label: { color: C.muted, fontSize: 12, fontWeight: "500" },
  select: {
    minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: C.inputBorder, paddingHorizontal: 14,
    backgroundColor: C.surface, flexDirection: "row", alignItems: "center", gap: 8,
  },
  option: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14, paddingHorizontal: 8, borderRadius: 10 },
}));
