// Referrals, per job (same as the web Referrals page): everyone you asked for each job and where
// each stands, what to do now (apply with a referral link, thank the others, nudge, ask more, or
// apply directly when nothing came), opportunities to ask, your message, and the "Refer me" link
// for groups like an alumni WhatsApp group.
import { useState } from "react";
import { Image, Linking, Pressable, RefreshControl, ScrollView, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, errorMessage, type Contact } from "../api";
import { Text } from "../components/Typography";
import { Button, Card, Chip, ErrorState, Field, Loading, Muted, Sheet, useToast } from "../components/ui";
import { copyText } from "../profile";
import {
  askMessage, groupMessage, linkedinPost, type MessageMe, nudgeMessage, REFERRAL_RULES, REFERRAL_STATUS, type Referee, type ReferralJob,
  type ReferralOpportunity, thankMessage,
} from "../referrals";
import { C, fmtDate, themed } from "../theme";
import { useLoad } from "../useLoad";

type Offer = { id: string; name: string; company: string | null; contact: string | null; job: string | null; message: string | null; handled: boolean };
type Data = {
  today: string; jobs: ReferralJob[]; opportunities: ReferralOpportunity[]; me: MessageMe & { custom: boolean };
  pages: { id: string; revoked: boolean; companies: string[] | null }[]; offers: Offer[];
};
type AskTarget = { applicationId: string | null; company: string; role: string; jobRef: string; applied: boolean; preselect: string[] };

const days = (today: string, d: string) => Math.round((Date.parse(today) - Date.parse(d)) / 86_400_000);

export function ReferralsScreen() {
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { data, error, reload, refreshing, onRefresh } = useLoad(() => api<Data>("/referrals"), "Couldn't load your referrals.");
  const [ask, setAsk] = useState<AskTarget | null>(null);

  if (!data && error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading />;

  const copy = async (text: string, what = "Message") => { await copyText(text); toast(`${what} copied`, "success"); };
  const call = async (fn: () => Promise<unknown>, msg: string) => {
    try { await fn(); toast(msg, "success"); reload(); } catch (e) { toast(errorMessage(e, "Something went wrong."), "error"); }
  };
  const todo = data.jobs.flatMap((j) => j.todo.map((t) => ({ j, t })));

  return (
    <>
      <ScrollView
        style={{ flex: 1, backgroundColor: C.bg }}
        contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 32 }}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.primary} colors={[C.primaryText]} progressBackgroundColor={C.primary} onRefresh={onRefresh} />}
      >
        <Muted>
          Ask {REFERRAL_RULES.minReferees}+ people per job. When someone refers you, apply with their link and thank the others. No referral in {REFERRAL_RULES.applyAnywayAfterDays} days? Apply directly.
        </Muted>
        <Button title="Ask for a referral" icon="plus" onPress={() => setAsk({ applicationId: null, company: "", role: "", jobRef: "", applied: false, preselect: [] })} />

        {todo.length ? (
          <Card style={{ gap: 8 }}>
            <Text style={st.h}>Needs attention ({todo.length})</Text>
            {todo.slice(0, 10).map(({ j, t }, i) => (
              <View key={i} style={{ gap: 2 }}>
                <Text style={{ color: C.text, fontWeight: "600" }} numberOfLines={1}>{j.company}{j.role ? ` · ${j.role}` : ""}</Text>
                <Muted style={{ fontSize: 12 }}>{t.text}</Muted>
              </View>
            ))}
          </Card>
        ) : null}

        <Text style={st.h}>Your jobs ({data.jobs.length})</Text>
        {data.jobs.length ? data.jobs.map((j) => (
          <JobCard key={j.key} j={j} me={data.me} today={data.today} copy={copy} call={call}
            onAskMore={() => setAsk({ applicationId: j.applicationId, company: j.company, role: j.role ?? "", jobRef: j.jobRef ?? "", applied: j.applied, preselect: [] })} />
        )) : <Muted>No referral asks yet. Start with the opportunities below.</Muted>}

        {data.opportunities.length ? (
          <>
            <Text style={st.h}>Opportunities ({data.opportunities.length})</Text>
            <Muted style={{ fontSize: 12, marginTop: -8 }}>Open applications where you know someone. ★ = warm lead (alumni, ex-colleague).</Muted>
            {data.opportunities.slice(0, 20).map((o) => (
              <Card key={o.applicationId} style={{ gap: 6 }}>
                <Text style={{ color: C.text, fontWeight: "600" }} numberOfLines={1}>{o.company} · {o.role}</Text>
                <Muted style={{ fontSize: 12 }} numberOfLines={2}>{o.people.slice(0, 4).map((p) => `${p.name}${p.warm ? " ★" : ""}`).join(", ")}{o.people.length > 4 ? ` +${o.people.length - 4}` : ""}</Muted>
                <Button title="Ask" icon="upload" small variant="outline" onPress={() => setAsk({
                  applicationId: o.applicationId, company: o.company, role: o.role, jobRef: o.jobUrl ?? "",
                  applied: !["saved", "interested"].includes(o.status), preselect: o.people.slice(0, REFERRAL_RULES.minReferees + 1).map((p) => p.contactId),
                })} />
              </Card>
            ))}
          </>
        ) : null}

        <IntroCard me={data.me} onSaved={reload} />
        <ReferPageCard data={data} copy={copy} call={call} />
      </ScrollView>
      <AskSheet target={ask} me={data.me} onClose={() => setAsk(null)} onSaved={() => { setAsk(null); reload(); }} copy={copy} />
    </>
  );
}

function JobCard({ j, me, today, copy, call, onAskMore }: {
  j: ReferralJob; me: MessageMe; today: string; onAskMore: () => void;
  copy: (t: string, w?: string) => void; call: (fn: () => Promise<unknown>, msg: string) => void;
}) {
  const waiting = j.referees.filter((r) => r.status === "asked" || r.status === "no_reply");
  return (
    <Card style={{ gap: 10 }}>
      <View style={{ gap: 2 }}>
        <Text style={{ color: C.text, fontWeight: "700" }}>{j.company}{j.role ? ` · ${j.role}` : ""}</Text>
        <Muted style={{ fontSize: 12 }}>{j.applied ? "Applied" : "Not applied yet"}{j.jobRef && !/^https?:/.test(j.jobRef) ? ` · Job ID ${j.jobRef}` : ""}</Muted>
      </View>
      {j.todo[0] ? <Text style={st.todo}>{j.todo[0].text}</Text> : null}
      {j.referees.map((r) => <RefereeRow key={r.referralId} r={r} j={j} me={me} today={today} copy={copy} call={call} />)}
      {j.referredBy && !j.applied ? (
        <Button title={`I applied with ${j.referredBy.firstName}'s referral`} icon="offer" onPress={() => call(() => api(`/referrals/${j.referredBy!.referralId}/apply`, { method: "POST" }), "Logged as applied")} />
      ) : null}
      {j.referredBy && waiting.length > 1 ? (
        <Button title={`Mark all ${waiting.length} as thanked`} variant="ghost" small onPress={() => call(() => api("/referrals/thank", { method: "POST", body: { ids: waiting.map((w) => w.referralId) } }), "Marked as thanked")} />
      ) : null}
      {!j.referredBy ? <Button title="Ask more people" variant="outline" small onPress={onAskMore} /> : null}
    </Card>
  );
}

function RefereeRow({ r, j, me, today, copy, call }: {
  r: Referee; j: ReferralJob; me: MessageMe; today: string; copy: (t: string, w?: string) => void; call: (fn: () => Promise<unknown>, msg: string) => void;
}) {
  const [linkOpen, setLinkOpen] = useState(false);
  const [link, setLink] = useState(r.referralLink ?? "");
  const meta = REFERRAL_STATUS[r.status];
  const waiting = r.status === "asked" || r.status === "no_reply";
  const someoneElse = !!j.referredBy && j.referredBy.referralId !== r.referralId;
  const d = days(today, r.askedOn);
  const args = { to: r.name, me, company: j.company, role: j.role, jobRef: j.jobRef, applied: j.applied };
  const [msg, label] = someoneElse && waiting ? [thankMessage(args), "Copy thank-you"] : waiting && d >= REFERRAL_RULES.slowAfterDays ? [nudgeMessage(args), "Copy follow-up"] : [askMessage(args), "Copy ask"];
  const patch = (body: Record<string, unknown>, m: string) => call(() => api(`/referrals/${r.referralId}`, { method: "PATCH", body }), m);
  return (
    <View style={st.row}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: C.text, fontWeight: "600" }}>{r.name}</Text>
          <Muted style={{ fontSize: 11 }}>asked {fmtDate(r.askedOn)}{waiting ? ` (${d}d)` : ""} via {r.channel}</Muted>
        </View>
        <View style={[st.pill, { backgroundColor: `${meta.color}22` }]}><Text style={{ color: meta.color, fontSize: 11, fontWeight: "600" }}>{meta.label}</Text></View>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {waiting ? <Chip label={label} onPress={() => copy(msg)} /> : null}
        {r.linkedinUrl ? <Chip label="LinkedIn" onPress={() => Linking.openURL(r.linkedinUrl!).catch(() => {})} /> : null}
        {r.phone ? <Chip label="WhatsApp" onPress={() => Linking.openURL(`https://wa.me/${r.phone!.replace(/\D/g, "")}?text=${encodeURIComponent(msg)}`).catch(() => {})} /> : null}
        {waiting && !someoneElse ? <Chip label="Referred me" active onPress={() => setLinkOpen((v) => !v)} /> : null}
        {waiting && !someoneElse ? <Chip label="Declined" onPress={() => patch({ status: "declined" }, "Marked declined")} /> : null}
        {waiting && !someoneElse && r.status !== "no_reply" && d >= REFERRAL_RULES.slowAfterDays ? <Chip label="No reply" onPress={() => patch({ status: "no_reply" }, "Marked no reply")} /> : null}
        {waiting && someoneElse ? <Chip label="Thanked" active onPress={() => call(() => api("/referrals/thank", { method: "POST", body: { ids: [r.referralId] } }), `Marked ${r.firstName} thanked`)} /> : null}
        {r.referralLink ? <Chip label="Referral link" onPress={() => Linking.openURL(r.referralLink!).catch(() => {})} /> : null}
      </View>
      {linkOpen ? (
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          <TextInput value={link} onChangeText={setLink} placeholder="Referral link (optional)" placeholderTextColor={C.faint} autoCapitalize="none" style={st.input} />
          <Button title="Save" small onPress={() => { setLinkOpen(false); patch({ status: "referred", referralLink: link.trim() || null }, `${r.firstName} referred you`); }} />
        </View>
      ) : null}
    </View>
  );
}

function AskSheet({ target, me, onClose, onSaved, copy }: {
  target: AskTarget | null; me: MessageMe; onClose: () => void; onSaved: () => void; copy: (t: string, w?: string) => void;
}) {
  return (
    <Sheet visible={!!target} onClose={onClose} title="Ask for a referral">
      {target ? <AskForm key={`${target.applicationId}-${target.company}`} t={target} me={me} onSaved={onSaved} copy={copy} /> : null}
    </Sheet>
  );
}

function AskForm({ t, me, onSaved, copy }: { t: AskTarget; me: MessageMe; onSaved: () => void; copy: (t: string, w?: string) => void }) {
  const toast = useToast();
  const [company, setCompany] = useState(t.company);
  const [role, setRole] = useState(t.role);
  const [jobRef, setJobRef] = useState(t.jobRef);
  const [applied, setApplied] = useState(t.applied);
  const [channel, setChannel] = useState<"linkedin" | "whatsapp" | "email">("linkedin");
  const [picked, setPicked] = useState<string[]>(t.preselect);
  const [busy, setBusy] = useState(false);
  const fixed = !!t.applicationId;
  const { data: people } = useLoad(
    () => api<{ contacts: Contact[] }>(`/contacts?q=${encodeURIComponent((company || "").split(" ")[0] ?? "")}`).then((r) => r.contacts),
    "",
  );
  const pool = (people ?? []).filter((c) => !company || (c.company ?? "").toLowerCase().startsWith((company.split(" ")[0] ?? "").toLowerCase()));
  const chosen = pool.filter((c) => picked.includes(c.id));
  const save = async () => {
    setBusy(true);
    try {
      await api("/referrals", { method: "POST", body: fixed ? { contactIds: picked, applicationId: t.applicationId, channel } : { contactIds: picked, company, role, jobRef, channel } });
      toast(`Saved ${picked.length} ask${picked.length === 1 ? "" : "s"}`, "success");
      onSaved();
    } catch (e) {
      toast(errorMessage(e, "Couldn't save."), "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <ScrollView style={{ maxHeight: 560 }} contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">
      {fixed ? (
        <Muted>{company} · {role}{"\n"}{applied ? "You've applied: the message says so and asks them to refer you for it." : "Not applied yet: the message gives the job ID and asks for a referral first."}</Muted>
      ) : (
        <>
          <Field label="Company" value={company} onChangeText={setCompany} placeholder="e.g. Microsoft" />
          <Field label="Role" value={role} onChangeText={setRole} placeholder="e.g. Software Engineer II" />
          <Field label="Job ID or link" value={jobRef} onChangeText={setJobRef} autoCapitalize="none" placeholder="e.g. 200069046" />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Chip label="Not applied yet" active={!applied} onPress={() => setApplied(false)} />
            <Chip label="Already applied" active={applied} onPress={() => setApplied(true)} />
          </View>
        </>
      )}
      <Text style={st.h}>People at {company || "the company"}</Text>
      {pool.length ? pool.slice(0, 20).map((c) => {
        const on = picked.includes(c.id);
        return (
          <Pressable key={c.id} onPress={() => setPicked((p) => (on ? p.filter((x) => x !== c.id) : [...p, c.id]))} style={[st.pick, on && { borderColor: C.primary }]}>
            <Text style={{ color: C.text, fontWeight: on ? "700" : "500", flex: 1 }} numberOfLines={1}>{on ? "✓ " : ""}{c.name}</Text>
            <Muted style={{ fontSize: 11, maxWidth: 160 }} numberOfLines={1}>{/warm lead/i.test(c.notes ?? "") ? "★ " : ""}{c.role ?? ""}</Muted>
          </Pressable>
        );
      }) : <Muted style={{ fontSize: 12 }}>No contacts at {company || "this company"} yet. Add them in Contacts first.</Muted>}
      <View style={{ flexDirection: "row", gap: 8 }}>
        {(["linkedin", "whatsapp", "email"] as const).map((c) => <Chip key={c} label={c === "linkedin" ? "LinkedIn" : c === "whatsapp" ? "WhatsApp" : "Email"} active={channel === c} onPress={() => setChannel(c)} />)}
      </View>
      {chosen.map((c) => {
        const msg = askMessage({ to: c.name, me, company, role, jobRef, applied });
        return (
          <Card key={c.id} style={{ gap: 8 }}>
            <Text style={{ color: C.text, fontWeight: "600" }}>{c.name}</Text>
            <Text style={{ color: C.muted, fontSize: 12, lineHeight: 17 }}>{msg}</Text>
            <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
              <Chip label="Copy" onPress={() => copy(msg)} />
              {c.linkedinUrl ? <Chip label="LinkedIn" onPress={() => Linking.openURL(c.linkedinUrl!).catch(() => {})} /> : null}
              {c.phone ? <Chip label="WhatsApp" onPress={() => Linking.openURL(`https://wa.me/${c.phone!.replace(/\D/g, "")}?text=${encodeURIComponent(msg)}`).catch(() => {})} /> : null}
            </View>
          </Card>
        );
      })}
      <Button title={`Save ${picked.length || ""} ask${picked.length === 1 ? "" : "s"}`} loading={busy} disabled={!picked.length || !company.trim()} onPress={save} />
    </ScrollView>
  );
}

function IntroCard({ me, onSaved }: { me: MessageMe & { custom: boolean }; onSaved: () => void }) {
  const toast = useToast();
  const [open, setOpen] = useState(!me.custom);
  const [intro, setIntro] = useState(me.intro);
  const [pitch, setPitch] = useState(me.pitch);
  const [busy, setBusy] = useState(false);
  return (
    <Card style={{ gap: 10 }}>
      <Pressable onPress={() => setOpen((v) => !v)}><Text style={st.h}>Your message {open ? "▾" : "▸"}</Text></Pressable>
      {open ? (
        <>
          <Field label="First paragraph: who you are" value={intro} onChangeText={setIntro} multiline maxLength={600} />
          <Field label="Second paragraph: why you, and that you're keen" value={pitch} onChangeText={setPitch} multiline maxLength={600} />
          <Muted style={{ fontSize: 12 }}>{"Asks start with \"Hi <first name>,\" then these two paragraphs, with the job and the ask added: \"I have already applied…\" when you have, the job ID when you haven't."}</Muted>
          <Button title="Save" small loading={busy} onPress={async () => {
            setBusy(true);
            try { await api("/referrals/me", { method: "PUT", body: { intro, pitch } }); toast("Saved", "success"); onSaved(); }
            catch (e) { toast(errorMessage(e, "Couldn't save."), "error"); }
            finally { setBusy(false); }
          }} />
        </>
      ) : null}
    </Card>
  );
}

function ReferPageCard({ data, copy, call }: { data: Data; copy: (t: string, w?: string) => void; call: (fn: () => Promise<unknown>, msg: string) => void }) {
  const toast = useToast();
  const [url, setUrl] = useState<string | null>(null);
  const live = data.pages.find((p) => !p.revoked);
  const companies = live?.companies ?? [...new Set(data.opportunities.map((o) => o.company).concat(data.jobs.map((j) => j.company)))];
  const make = async () => {
    try { const r = await api<{ url: string }>("/referrals/pages", { method: "POST", body: {} }); setUrl(r.url); }
    catch (e) { toast(errorMessage(e, "Couldn't make the link."), "error"); }
  };
  const current = url;
  return (
    <Card style={{ gap: 10 }}>
      <Text style={st.h}>"Refer me" link for groups</Text>
      <Muted style={{ fontSize: 12 }}>For your alumni WhatsApp group or a LinkedIn post: one link. People who can refer pick their company and leave their details; offers show up here, and you reach out with the job ID.</Muted>
      {current ? (
        <>
          <Text style={{ color: C.primary, fontSize: 13 }} selectable>{current}</Text>
          <Button title="Copy WhatsApp group message" icon="copy" small onPress={() => copy(groupMessage({ me: data.me, url: current, companies }), "Group message")} />
          <Button title="Share to WhatsApp" variant="outline" small onPress={() => Linking.openURL(`https://wa.me/?text=${encodeURIComponent(groupMessage({ me: data.me, url: current, companies }))}`).catch(() => {})} />
          <Button title="Copy LinkedIn post" icon="copy" variant="outline" small onPress={() => copy(linkedinPost({ me: data.me, url: current, companies }), "LinkedIn post")} />
          <Button title="Post on LinkedIn" small style={{ backgroundColor: "#0a66c2" }} onPress={() => Linking.openURL(`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(current)}`).catch(() => {})} />
          <Image source={{ uri: `${current}/opengraph-image` }} style={{ width: "100%", aspectRatio: 1200 / 630, borderRadius: 10, backgroundColor: "#0a0a0a" }} resizeMode="cover" accessibilityLabel="Your referral banner" />
        </>
      ) : (
        <Button title={live ? "Make a fresh link (latest jobs)" : "Make a link"} small variant="outline" onPress={make} />
      )}
      {data.offers.length ? (
        <View style={{ gap: 6 }}>
          <Text style={{ color: C.text, fontWeight: "600" }}>Offers ({data.offers.filter((o) => !o.handled).length} new)</Text>
          {data.offers.slice(0, 15).map((o) => (
            <View key={o.id} style={st.row}>
              <Text style={{ color: C.text, fontWeight: "600" }}>{o.name}{o.company ? ` · ${o.company}` : ""}</Text>
              <Muted style={{ fontSize: 12 }}>{[o.job, o.contact, o.message].filter(Boolean).join(" · ")}</Muted>
              {!o.handled ? <Chip label="Add as referrer" onPress={() => call(() => api(`/referrals/offers/${o.id}`, { method: "POST" }), `${o.name} added`)} /> : <Muted style={{ fontSize: 11 }}>Added</Muted>}
            </View>
          ))}
        </View>
      ) : null}
    </Card>
  );
}

const st = themed(() => ({
  h: { color: C.text, fontWeight: "700", fontSize: 15 },
  todo: { color: C.warn, fontSize: 12, backgroundColor: "rgba(255,176,32,0.10)", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  row: { gap: 6, borderWidth: 1, borderColor: C.border, borderRadius: 10, padding: 10 },
  pill: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999 },
  input: { flex: 1, color: C.text, borderWidth: 1, borderColor: C.border, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 13 },
  pick: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: C.border, borderRadius: 10, padding: 10 },
}));
