// "Share my journey": pick a moment (an interview call, an OA, an offer or the new job, taken from
// your own applications) and which real highlights go on a public card, then share the link to
// LinkedIn or any app. Same as the web Profile › Share my journey. The numbers come from the server;
// nothing is public until a link is made, and "Stop sharing" turns every link off. The post itself
// is written in LinkedIn/X/WhatsApp: we only make the card and the link.
import { useEffect, useState } from "react";
import { Alert, Image, Linking, Pressable, ScrollView, Share, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, errorMessage } from "../api";
import { Text } from "../components/Typography";
import { Button, Card, Chip, Field, Muted, Toggle, useToast } from "../components/ui";
import { copyText } from "../profile";
import { C } from "../theme";

type StatKey = "applications" | "companies" | "interviews" | "roundsCleared" | "offers" | "responseRate" | "bestStreak" | "activeDays";
const STATS: { key: StatKey; label: string }[] = [
  { key: "applications", label: "Applications sent" },
  { key: "companies", label: "Companies" },
  { key: "interviews", label: "Interview calls" },
  { key: "roundsCleared", label: "Rounds cleared" },
  { key: "offers", label: "Offers" },
  { key: "responseRate", label: "Response rate" },
  { key: "bestStreak", label: "Best streak" },
  { key: "activeDays", label: "Active days" },
];
const NAMES = [
  { key: "full", label: "Full name" },
  { key: "first", label: "First name" },
  { key: "none", label: "Hide name" },
] as const;

type Made = { url: string; image: string };

type MomentKind = "interview" | "assessment" | "offer" | "landed";
type Choice = { id: string; company: string; role: string; on: string | null };
const MOMENTS: { kind: MomentKind | null; label: string; none?: string }[] = [
  { kind: null, label: "Just my journey" },
  { kind: "interview", label: "Interview call", none: "No interview calls in your tracker yet. Move an application to Interview Scheduled (or add an interview round) and it shows up here." },
  { kind: "assessment", label: "Online assessment", none: "No online assessments in your tracker yet. Move an application to Online Assessment (or add an OA round) and it shows up here." },
  { kind: "offer", label: "Offer", none: "No offers in your tracker yet. Move an application to Offer Received and it shows up here." },
  { kind: "landed", label: "New job" },
];
type Options = { first: string | null; current: string | null; today: string; gapDays: number; moments?: Record<"interview" | "assessment" | "offer", Choice[]> };

export function ShareJourneyScreen() {
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [name, setName] = useState<"full" | "first" | "none">("full");
  const [headline, setHeadline] = useState(true);
  const [stats, setStats] = useState<StatKey[]>(["applications", "interviews", "offers", "bestStreak"]);
  const [badges, setBadges] = useState(true);
  const [kind, setKind] = useState<MomentKind | null>(null);
  const [appId, setAppId] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [role, setRole] = useState("");
  const [company, setCompany] = useState("");
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<Made | null>(null);
  // Period: this job search (auto-detected start), all time, or custom dates (YYYY-MM-DD).
  const [periods, setPeriods] = useState<Options | null>(null);
  const [mode, setMode] = useState<"all" | "current" | "custom">("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  useEffect(() => {
    api<Options>("/share").then((p) => {
      setPeriods(p);
      if (p.current && p.first && p.current !== p.first) { setMode("current"); setFrom(p.current); }
      else setFrom(p.first ?? "");
    }).catch(() => {});
  }, []);
  const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);
  const datesOk = mode === "all" || ((!from || isDay(from)) && (!to || isDay(to)));
  const choices = kind && kind !== "landed" ? (periods?.moments?.[kind] ?? []) : [];
  const momentOk = !kind || (kind === "landed" ? !!(role.trim() || company.trim()) : !!appId);
  const pickKind = (k: MomentKind | null) => {
    setKind(k);
    setShowAll(false);
    setAppId(k && k !== "landed" ? (periods?.moments?.[k][0]?.id ?? null) : null);
  };

  const toggle = (k: StatKey) => setStats((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]));

  const create = async () => {
    setBusy(true);
    try {
      const r = await api<Made & { ok: boolean }>("/share", {
        method: "POST",
        body: {
          name, headline, badges,
          period: mode === "all" ? { mode } : { mode, from: from || null, to: to || null },
          stats: STATS.map((s) => s.key).filter((k) => stats.includes(k)),
          moment: kind === "landed" ? { kind, role: role.trim(), company: company.trim() } : kind ? { kind, applicationId: appId } : null,
        },
      });
      setMade({ url: r.url, image: r.image });
    } catch (e) {
      toast(errorMessage(e, "Couldn't make the link. Try again."), "error");
    } finally {
      setBusy(false);
    }
  };

  const stop = () =>
    Alert.alert("Stop sharing?", "Every link you've shared so far will stop working.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Stop sharing", style: "destructive",
        onPress: async () => {
          try {
            await api("/share/revoke", { method: "POST" });
            setMade(null);
            toast("All your share links are off", "success");
          } catch (e) {
            toast(errorMessage(e, "Couldn't turn the links off."), "error");
          }
        },
      },
    ]);

  const copy = async (text: string, what: string) => {
    await copyText(text);
    toast(`${what} copied`, "success");
  };

  const open = (url: string) => Linking.openURL(url).catch(() => toast("Couldn't open that app.", "error"));

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: insets.bottom + 32 }} keyboardShouldPersistTaps="handled">
      <Muted>Show how your search went, with real numbers from your tracker. You choose what's on the card; nothing else is shared.</Muted>

      {made ? (
        <>
          <Card style={{ padding: 0, overflow: "hidden" }}>
            {/* The same image LinkedIn, X and WhatsApp show as the link preview. */}
            <Image source={{ uri: made.image }} style={{ width: "100%", aspectRatio: 1200 / 630, backgroundColor: "#0a0a0a" }} resizeMode="cover" accessibilityLabel="Your share card" />
          </Card>
          <Button title="Share on LinkedIn" icon="globe" onPress={() => open(`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(made.url)}`)} style={{ backgroundColor: "#0a66c2" }} />
          <Button title="Share to WhatsApp, X and more…" icon="upload" variant="outline" onPress={() => Share.share({ message: made.url, url: made.url, title: "My job search" }).catch(() => {})} />
          <Card style={{ gap: 6 }}>
            <Muted style={{ fontSize: 12 }}>Your link</Muted>
            <Text style={{ color: C.primary, fontSize: 14 }} selectable>{made.url}</Text>
            <Button title="Copy link" icon="copy" variant="outline" small style={{ marginTop: 6 }} onPress={() => copy(made.url, "Link")} />
            <Muted style={{ fontSize: 12, marginTop: 4 }}>LinkedIn, X and WhatsApp show this card as the link's preview. Add your own words there.</Muted>
          </Card>
          <Button title="Change what's shown" variant="ghost" onPress={() => setMade(null)} />
          <Button title="Stop sharing all links" variant="dangerOutline" small onPress={stop} />
        </>
      ) : (
        <>
          <Card style={{ gap: 10 }}>
            <Text style={{ color: C.text, fontWeight: "600" }}>Share a moment</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {MOMENTS.map((m) => <Chip key={m.kind ?? "none"} label={m.label} active={kind === m.kind} onPress={() => pickKind(m.kind)} />)}
            </View>
            <Muted style={{ fontSize: 12 }}>Every step counts: an interview call, an OA from a company you wanted, an offer, or the new job.</Muted>
            {kind && kind !== "landed" ? (
              choices.length ? (
                <View style={{ gap: 6 }}>
                  {(showAll ? choices : choices.slice(0, 5)).map((c) => {
                    const on = appId === c.id;
                    return (
                      <Pressable key={c.id} onPress={() => setAppId(c.id)} accessibilityRole="radio" accessibilityState={{ selected: on }}
                        style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: on ? C.primary : C.border, backgroundColor: on ? C.surface : "transparent" }}>
                        <View style={{ width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: on ? C.primary : C.muted, alignItems: "center", justifyContent: "center" }}>
                          {on ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: C.primary }} /> : null}
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={{ color: C.text, fontWeight: "600" }} numberOfLines={1}>{c.company}</Text>
                          <Muted style={{ fontSize: 12 }} numberOfLines={1}>{c.role}{c.on ? ` · ${c.on}` : ""}</Muted>
                        </View>
                      </Pressable>
                    );
                  })}
                  {choices.length > 5 && !showAll ? <Button title={`Show all ${choices.length}`} variant="ghost" small onPress={() => setShowAll(true)} /> : null}
                  <Muted style={{ fontSize: 12 }}>From your tracker, so the card shows the real company and role.</Muted>
                </View>
              ) : (
                <Muted style={{ fontSize: 12 }}>{MOMENTS.find((m) => m.kind === kind)?.none}</Muted>
              )
            ) : null}
            {kind === "landed" ? (
              <>
                <Field label="Role" value={role} onChangeText={setRole} maxLength={80} placeholder="e.g. SDE 2" />
                <Field label="Company" value={company} onChangeText={setCompany} maxLength={80} placeholder="e.g. Razorpay" />
                {periods?.moments?.offer.length ? (
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                    <Muted style={{ fontSize: 12 }}>From your offers:</Muted>
                    {periods.moments.offer.slice(0, 4).map((o) => <Chip key={o.id} label={o.company} onPress={() => { setRole(o.role); setCompany(o.company); }} />)}
                  </View>
                ) : null}
              </>
            ) : null}
          </Card>

          <Card style={{ gap: 10 }}>
            <Text style={{ color: C.text, fontWeight: "600" }}>Your name on the card</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {NAMES.map((n) => <Chip key={n.key} label={n.label} active={name === n.key} onPress={() => setName(n.key)} />)}
            </View>
            <Toggle label="Show my headline" value={headline} onChange={setHeadline} />
          </Card>

          <Card style={{ gap: 10 }}>
            <Text style={{ color: C.text, fontWeight: "600" }}>Period</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {([
                { key: "current", label: "This job search" },
                { key: "all", label: "All time" },
                { key: "custom", label: "Custom dates" },
              ] as const).map((m) => (
                <Chip key={m.key} label={m.label} active={mode === m.key}
                  onPress={() => { setMode(m.key); if (m.key === "current" && periods?.current) { setFrom(periods.current); setTo(""); } }} />
              ))}
            </View>
            {mode !== "all" ? (
              <View style={{ flexDirection: "row", gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Field label="From" value={from} onChangeText={(v) => setFrom(v.trim())} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" autoCapitalize="none"
                    error={from && !isDay(from) ? "Use YYYY-MM-DD" : undefined} />
                </View>
                <View style={{ flex: 1 }}>
                  <Field label="To (empty = today)" value={to} onChangeText={(v) => setTo(v.trim())} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" autoCapitalize="none"
                    error={to && !isDay(to) ? "Use YYYY-MM-DD" : undefined} />
                </View>
              </View>
            ) : null}
            <Muted style={{ fontSize: 12 }}>
              {mode === "all"
                ? "Everything in your tracker."
                : mode === "current"
                  ? `Your current search started ${from || "with your first application"}: the first application after a ${periods?.gapDays ?? 45}+ day break. Change it if needed.`
                  : "Only applications sent between these dates count (and their interviews and offers)."}
            </Muted>
          </Card>

          <Card style={{ gap: 10 }}>
            <Text style={{ color: C.text, fontWeight: "600" }}>Highlights</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {STATS.map((s) => <Chip key={s.key} label={s.label} active={stats.includes(s.key)} onPress={() => toggle(s.key)} />)}
            </View>
            <Muted style={{ fontSize: 12 }}>Numbers are taken from your tracker when you make the link. Four fit best on the image.</Muted>
            <Toggle label="Show my top badges" value={badges} onChange={setBadges} />
          </Card>

          <Button title="Create share link" icon="globe" loading={busy} disabled={!datesOk || !momentOk} onPress={create} />
          <Button title="Stop sharing all links" variant="ghost" small onPress={stop} />
        </>
      )}
    </ScrollView>
  );
}
