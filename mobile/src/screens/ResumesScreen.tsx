// Resumes: the files (one version per target company with its PDF, LaTeX source and Overleaf project, like the
// web app's resumes-card.tsx), and next to them matching to a job, versions and callbacks (ResumeLab.tsx).
import * as DocumentPicker from "expo-document-picker";
import * as Sharing from "expo-sharing";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { FlatList, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, errorMessage, type ProfileOverview } from "../api";
import { useAuth } from "../auth";
import { BrandIcon, type IconName } from "../components/BrandIcon";
import { Text } from "../components/Typography";
import { Button, Chip, EmptyState, ErrorBox, ErrorState, Field, Loading, Muted, Sheet, useToast } from "../components/ui";
import { C, fmtDate, themed } from "../theme";
import { useLoad } from "../useLoad";
import { downloadToCache, safeFileName, webAuthHeaders, webUrl } from "./DataScreen";
import { JtLoader } from "../components/JtLoader";
import { LIST_PERF, usePaged } from "../usePaged";
import { ResumeLab, type LabTab } from "./ResumeLab";

type Resume = {
  id: string; name: string; company: string | null; role: string | null; overleafUrl: string | null;
  hasPdf: boolean; hasTex: boolean; applications: number; updatedAt: string; sizeKb: number | null;
};
type Asset = { uri: string; name: string; size?: number; mimeType?: string };

const MAX_PDF = 5 * 1024 * 1024;
const slug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
const kb = (bytes?: number) => (bytes ? (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`) : "");

function Action({ icon, label, onPress, busy }: { icon: IconName; label: string; onPress: () => void; busy?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      style={({ pressed }) => [st.action, (pressed || busy) && { backgroundColor: C.surface2 }]}
    >
      <BrandIcon name={icon} size={15} color={C.text} dot="transparent" />
      <Text style={{ color: C.text, fontSize: 12, fontWeight: "600" }}>{busy ? "Opening…" : label}</Text>
    </Pressable>
  );
}

function FilePick({ label, hint, file, onPick, onClear }: { label: string; hint: string; file: Asset | null; onPick: () => void; onClear?: () => void }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={st.label}>{label}</Text>
      <Pressable onPress={onPick} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [st.pick, pressed && { backgroundColor: C.surface2 }]}>
        <BrandIcon name={file ? "resume" : "upload"} size={18} color={file ? C.primary : C.muted} dot="transparent" />
        <View style={{ flex: 1 }}>
          <Text style={{ color: file ? C.text : C.muted, fontSize: 14 }} numberOfLines={1}>{file ? file.name : hint}</Text>
          {file?.size ? <Muted style={{ fontSize: 11 }}>{kb(file.size)}</Muted> : null}
        </View>
        {file && onClear ? (
          <Pressable onPress={onClear} hitSlop={8} accessibilityLabel={`Remove ${label}`}>
            <BrandIcon name="close" size={16} color={C.faint} dot="transparent" />
          </Pressable>
        ) : null}
      </Pressable>
    </View>
  );
}

const NO_RESUMES: never[] = [];

const TABS: ["files" | LabTab, string][] = [["files", "Files"], ["match", "Match to a job"], ["versions", "Versions"], ["callbacks", "Callbacks"]];

export function ResumesScreen() {
  const [tab, setTab] = useState<"files" | LabTab>("files");
  const [add, setAdd] = useState(false);
  const header = (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      {TABS.map(([key, label]) => <Chip key={key} label={label} active={tab === key} onPress={() => { setAdd(false); setTab(key); }} />)}
    </ScrollView>
  );
  if (tab === "files") return <ResumeFiles header={header} addNow={add} />;
  return <ResumeLab key={tab} tab={tab} header={header} onAdd={() => { setAdd(true); setTab("files"); }} />;
}

function ResumeFiles({ header, addNow }: { header: React.ReactNode; addNow: boolean }) {
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { me } = useAuth();
  const { data, error, reload, refreshing, onRefresh } = useLoad(async () => {
    const [r, profile] = await Promise.all([
      api<{ resumes: Resume[] }>("/resumes"),
      api<ProfileOverview>("/profile").catch(() => null), // only for the suggested file name
    ]);
    const resumes = [...r.resumes].sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));
    return { resumes, profile };
  }, "Couldn't load your resumes.");

  const [opening, setOpening] = useState<string | null>(null);
  const [adding, setAdding] = useState(addNow);
  const [form, setForm] = useState({ company: "", name: "", role: "", overleafUrl: "" });
  const [pdf, setPdf] = useState<Asset | null>(null);
  const [tex, setTex] = useState<Asset | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const paged = usePaged(data?.resumes ?? NO_RESUMES);
  if (!data && error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading />;

  // Same prefix as the web: first name, years of experience (default 4), then the company.
  const fullName = data.profile?.user.name ?? me?.user.name ?? "";
  const first = fullName.trim().split(/\s+/)[0]?.toLowerCase().replace(/[^a-z0-9]/g, "") || "my";
  const years = data.profile?.profile.experienceYears ? Math.floor(Number(data.profile.profile.experienceYears)) : 4;
  const prefix = `${first}_resume_${years}yrs`;
  const suggested = form.company.trim() ? `${prefix}_${slug(form.company)}` : "";

  const pdfPath = (r: Resume) => `/api/resumes/${r.id}/pdf`;

  const view = async (r: Resume) => {
    setOpening(`view:${r.id}`);
    try {
      const file = await downloadToCache(pdfPath(r), `${r.name}.pdf`, "application/pdf");
      let previewed = false;
      try {
        if (await file.canPreview({ mimeType: "application/pdf" })) {
          await file.preview({ mimeType: "application/pdf", title: r.name });
          previewed = true;
        }
      } catch {}
      if (!previewed) {
        if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", dialogTitle: r.name, UTI: "com.adobe.pdf" });
        else toast("No app on this phone can open PDFs.", "error");
      }
    } catch (e) {
      toast(errorMessage(e, "Couldn't open the PDF."), "error");
    } finally {
      setOpening(null);
    }
  };

  const share = async (r: Resume) => {
    setOpening(`share:${r.id}`);
    try {
      const file = await downloadToCache(pdfPath(r), `${r.name}.pdf`, "application/pdf");
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", dialogTitle: r.name, UTI: "com.adobe.pdf" });
      else toast("Sharing isn't available on this device.", "info");
    } catch (e) {
      toast(errorMessage(e, "Couldn't download the PDF."), "error");
    } finally {
      setOpening(null);
    }
  };

  const openLink = (url: string) =>
    WebBrowser.openBrowserAsync(url).catch(() => Linking.openURL(url).catch(() => toast("Couldn't open the browser.", "error")));

  const openAdd = () => {
    setForm({ company: "", name: "", role: "", overleafUrl: "" });
    setPdf(null);
    setTex(null);
    setFormErr(null);
    setAdding(true);
  };

  const pickPdf = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: "application/pdf", copyToCacheDirectory: true });
    if (r.canceled || !r.assets?.[0]) return;
    const a = r.assets[0];
    if ((a.size ?? 0) > MAX_PDF) return setFormErr("The PDF is larger than 5 MB.");
    setFormErr(null);
    setPdf(a);
  };

  const pickTex = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: "*/*", copyToCacheDirectory: true });
    if (r.canceled || !r.assets?.[0]) return;
    const a = r.assets[0];
    if (!a.name.toLowerCase().endsWith(".tex")) return setFormErr("Pick a .tex file for the LaTeX source.");
    setFormErr(null);
    setTex(a);
  };

  const save = async () => {
    const name = form.name.trim() || suggested;
    if (!name) return setFormErr("Enter a company or a file name.");
    if (!pdf) return setFormErr("Choose the resume PDF.");
    if (form.overleafUrl.trim() && !/^https?:\/\//i.test(form.overleafUrl.trim())) return setFormErr("The Overleaf link should start with https://");
    setFormErr(null);
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append("name", name);
      if (form.company.trim()) fd.append("company", form.company.trim());
      if (form.role.trim()) fd.append("role", form.role.trim());
      if (form.overleafUrl.trim()) fd.append("overleafUrl", form.overleafUrl.trim());
      // React Native uploads { uri, name, type } parts as files.
      fd.append("pdf", { uri: pdf.uri, name: pdf.name, type: pdf.mimeType ?? "application/pdf" } as unknown as Blob);
      if (tex) fd.append("tex", { uri: tex.uri, name: tex.name, type: "text/plain" } as unknown as Blob);
      const res = await fetch(webUrl("/api/resumes"), { method: "POST", headers: { ...webAuthHeaders(), Accept: "application/json" }, body: fd });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !body.ok) return setFormErr(body.error ?? "Upload failed.");
      toast("Resume saved");
      setAdding(false);
      reload();
    } catch {
      setFormErr("Couldn't reach the server. Nothing was saved.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {/* Virtualised and paged: 129+ resumes load 20 at a time as you scroll. */}
      <FlatList
        data={paged.items}
        keyExtractor={(r) => r.id}
        {...LIST_PERF}
        onEndReached={paged.more}
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 32 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.primary} colors={[C.primary]} />}
        ListHeaderComponent={
          <View style={{ gap: 16, marginBottom: 16 }}>
            {header}
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <Muted style={{ flex: 1 }}>One version per company ({prefix}_company), kept with its PDF and the Overleaf project it came from.</Muted>
              <Button title="Add resume" icon="upload" variant="outline" small onPress={openAdd} />
            </View>
          </View>
        }
        ListEmptyComponent={<EmptyState icon="resume" title="No resumes yet" text="Add the PDF you send to each company so you always know which version went where." action={{ label: "Add resume", onPress: openAdd }} />}
        ListFooterComponent={paged.hasMore ? <JtLoader size={30} style={{ paddingVertical: 16 }} /> : undefined}
        renderItem={({ item: r, index: i }) => (
    <View style={[st.item, i === 0 && st.first, i === paged.total - 1 && st.last]}>
      <View style={{ flexDirection: "row", gap: 12, alignItems: "flex-start" }}>
        <View style={st.rowIcon}><BrandIcon name="resume" size={18} color={C.text} dot="transparent" /></View>
        <View style={{ flex: 1, gap: 3 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text style={{ color: C.text, fontSize: 15, fontWeight: "600", flexShrink: 1 }} numberOfLines={1}>{r.name}</Text>
            {r.hasTex ? <View style={st.badge}><Text style={{ color: C.muted, fontSize: 10, fontWeight: "600" }}>LaTeX</Text></View> : null}
          </View>
          <Muted style={{ fontSize: 12 }}>
            {[r.company, r.role].filter(Boolean).join(" · ") || "General"} · updated {fmtDate(r.updatedAt, true)}
          </Muted>
          {r.applications || r.sizeKb ? (
            <Muted style={{ fontSize: 12 }}>
              {[
                r.applications ? `Used for ${r.applications} ${r.applications === 1 ? "application" : "applications"}` : null,
                r.sizeKb ? `${r.sizeKb} KB PDF` : null,
              ].filter(Boolean).join(" · ")}
            </Muted>
          ) : null}
        </View>
      </View>
      {r.hasPdf || r.overleafUrl ? (
        <View style={st.actions}>
          {r.hasPdf ? (
            <>
              <Action icon="eye" label="View PDF" busy={opening === `view:${r.id}`} onPress={() => !opening && view(r)} />
              <Action icon="download" label="Share PDF" busy={opening === `share:${r.id}`} onPress={() => !opening && share(r)} />
            </>
          ) : null}
          {r.overleafUrl ? <Action icon="job-link" label="Overleaf" onPress={() => openLink(r.overleafUrl!)} /> : null}
        </View>
      ) : (
        <Muted style={{ fontSize: 12, marginLeft: 44 }}>No PDF uploaded</Muted>
      )}
    </View>
        )}
      />

      <Sheet visible={adding} onClose={() => !saving && setAdding(false)} title="Add resume">
        <ScrollView style={{ maxHeight: height * 0.7 }} contentContainerStyle={{ gap: 12, paddingBottom: 4 }} keyboardShouldPersistTaps="handled">
          <Field label="Company" value={form.company} onChangeText={(company) => setForm({ ...form, company })} placeholder="e.g. Atlassian" maxLength={200} autoCapitalize="words" />
          <Field
            label="File name" value={form.name} onChangeText={(name) => setForm({ ...form, name })} maxLength={120}
            placeholder={suggested || `${prefix}_company`} autoCapitalize="none" autoCorrect={false}
            hint={!form.name.trim() && suggested ? `Leave empty to use ${suggested}` : undefined}
          />
          <Field label="Role (optional)" value={form.role} onChangeText={(role) => setForm({ ...form, role })} placeholder="e.g. Software Engineer II" maxLength={200} />
          <Field
            label="Overleaf link (optional)" value={form.overleafUrl} onChangeText={(overleafUrl) => setForm({ ...form, overleafUrl })}
            placeholder="https://www.overleaf.com/project/…" autoCapitalize="none" autoCorrect={false} keyboardType="url"
          />
          <FilePick label="PDF" hint="Choose the PDF (max 5 MB)" file={pdf} onPick={pickPdf} onClear={() => setPdf(null)} />
          <FilePick label="LaTeX source (optional)" hint="Choose a .tex file" file={tex} onPick={pickTex} onClear={() => setTex(null)} />
          {formErr ? <ErrorBox message={formErr} /> : null}
          <Button title="Save resume" loading={saving} onPress={save} />
          <Button title="Cancel" variant="ghost" disabled={saving} onPress={() => setAdding(false)} />
        </ScrollView>
      </Sheet>
    </View>
  );
}

const st = themed(() => ({
  group: { backgroundColor: C.surface, borderRadius: 16, borderWidth: 1, borderColor: C.border, overflow: "hidden" },
  item: {
    paddingHorizontal: 14, paddingVertical: 12, gap: 10, backgroundColor: C.surface,
    borderLeftWidth: 1, borderRightWidth: 1, borderColor: C.border, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border,
  },
  first: { borderTopWidth: 1, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  last: { borderBottomWidth: 1, borderBottomLeftRadius: 16, borderBottomRightRadius: 16 },
  rowIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: C.surface2, alignItems: "center", justifyContent: "center" },
  badge: { borderWidth: 1, borderColor: C.border, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginLeft: 44 },
  action: {
    flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderColor: C.border, borderRadius: 999,
    paddingHorizontal: 11, paddingVertical: 6,
  },
  label: { color: C.muted, fontSize: 12, fontWeight: "500" },
  pick: {
    flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52, borderRadius: 12, borderWidth: 1, borderStyle: "dashed",
    borderColor: C.inputBorder, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: C.surface,
  },
}));
