// Choosing which companies' career sites are read for openings (the website's Companies dialog).
import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { api, errorMessage } from "../api";
import { C, themed } from "../theme";
import { JtLoader } from "./JtLoader";
import { Text } from "./Typography";
import { Button, Field, Muted, Sheet, useToast } from "./ui";

type Item = { name: string; group: string; watched: boolean; checked: boolean; note: string | null };

/** `onSaved` says whether a company that can be checked was added. */
export function WatchSheet({ onClose, onSaved }: { onClose: () => void; onSaved: (added: boolean) => void }) {
  const toast = useToast();
  const [items, setItems] = useState<Item[] | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let on = true;
    api<{ companies: Item[] }>("/openings/companies").then(
      (r) => {
        if (!on) return;
        setItems(r.companies);
        setChosen(new Set(r.companies.filter((i) => i.watched).map((i) => i.name)));
      },
      (e) => {
        if (!on) return;
        toast(errorMessage(e, "Couldn't load the companies."), "error");
        onClose();
      },
    );
    return () => { on = false; };
    // Loads once per opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const groups = useMemo(() => {
    const find = q.trim().toLowerCase();
    const m = new Map<string, Item[]>();
    for (const i of items ?? []) if (!find || i.name.toLowerCase().includes(find)) m.set(i.group, [...(m.get(i.group) ?? []), i]);
    return [...m];
  }, [items, q]);
  const set = (names: string[], on: boolean) => setChosen((prev) => {
    const next = new Set(prev);
    for (const n of names) if (on) next.add(n); else next.delete(n);
    return next;
  });

  const add = (items ?? []).filter((i) => !i.watched && chosen.has(i.name));
  const remove = (items ?? []).filter((i) => i.watched && !chosen.has(i.name));
  const willCheck = add.some((i) => i.checked);
  const all = items !== null && chosen.size >= items.length;

  const save = async () => {
    setSaving(true);
    try {
      await api("/openings/companies", { method: "PATCH", body: { add: add.map((i) => i.name), remove: remove.map((i) => i.name) } });
      onSaved(willCheck);
    } catch (e) {
      toast(errorMessage(e, "That didn't save."), "error");
      setSaving(false);
    }
  };

  return (
    <Sheet visible onClose={onClose} title="Companies to watch">
      {!items ? <JtLoader size={40} style={{ marginVertical: 40 }} /> : (
        <>
          <Field label="Find a company" value={q} onChangeText={setQ} placeholder="Type a name" autoCorrect={false} />
          <View style={st.bar}>
            <Muted>{chosen.size} chosen</Muted>
            <Button title={all ? "Clear all" : "Choose all"} variant="ghost" small onPress={() => set(items.map((i) => i.name), !all)} />
          </View>
          <ScrollView style={{ flexShrink: 1 }} keyboardShouldPersistTaps="handled">
            {!groups.length ? <Muted style={{ padding: 12, textAlign: "center" }}>No company by that name on the list.</Muted> : null}
            {groups.map(([group, list]) => {
              const every = list.every((i) => chosen.has(i.name));
              return (
                <View key={group} style={{ marginBottom: 14 }}>
                  <View style={st.bar}>
                    <Text style={{ color: C.muted, fontSize: 13, fontWeight: "600" }} accessibilityRole="header">{group}</Text>
                    <Button title={every ? "Clear" : "Choose all"} variant="ghost" small onPress={() => set(list.map((i) => i.name), !every)} />
                  </View>
                  {list.map((i) => {
                    const on = chosen.has(i.name);
                    return (
                      <Pressable key={i.name} onPress={() => set([i.name], !on)} accessibilityRole="checkbox" accessibilityState={{ checked: on }}
                        accessibilityLabel={i.checked ? i.name : `${i.name}, open yourself`} style={({ pressed }) => [st.row, pressed && { backgroundColor: C.surface }]}>
                        <View style={[st.box, on && { backgroundColor: C.primary, borderColor: C.primary }]}>
                          {on ? <Text style={{ color: C.primaryText, fontSize: 13, fontWeight: "700", lineHeight: 17 }}>✓</Text> : null}
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={{ color: C.text, fontSize: 15 }}>{i.name}</Text>
                          {!i.checked ? <Muted style={{ fontSize: 12 }}>Open yourself. {i.note}</Muted> : null}
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              );
            })}
          </ScrollView>
          <Button title={willCheck ? "Save and check now" : "Save"} onPress={save} loading={saving} disabled={!add.length && !remove.length} style={{ marginTop: 10 }} />
        </>
      )}
    </Sheet>
  );
}

const st = themed(() => ({
  bar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 40 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48, paddingVertical: 6, paddingHorizontal: 4, borderRadius: 10 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: C.inputBorder, alignItems: "center", justifyContent: "center" },
}));
