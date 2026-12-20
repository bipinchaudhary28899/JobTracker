// Your data: CSV/ICS exports, the JSON backup, CSV import and backup restore
// (mirrors the web app's settings-extras.tsx DataSettingsCard and the CSV import dialog).
import * as DocumentPicker from "expo-document-picker";
import { File, FileMode, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useState } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, ApiError, errorMessage, getServerUrl, getToken } from "../api";
import { useAuth } from "../auth";
import { BrandIcon, type IconName } from "../components/BrandIcon";
import { Text } from "../components/Typography";
import { Button, Card, ErrorBox, Muted, useToast } from "../components/ui";
import { C, themed } from "../theme";
import { useLoad } from "../useLoad";

// ---------------------------------------------------------------- shared download helpers
// Also used by the Privacy and Resumes screens.

/** Auth header for the web routes outside /api/v1 (exports, backup, resumes): they accept the app's Bearer token. */
export function webAuthHeaders(): Record<string, string> {
  return { Authorization: `Bearer ${getToken() ?? ""}` };
}

export const webUrl = (path: string) => `${getServerUrl()}${path}`;

/** A file name that's safe on every file system. */
export const safeFileName = (name: string) => name.replace(/[^\w.\- ]+/g, "_").replace(/\s+/g, "_").slice(0, 120) || "file";

/** Downloads a web route (with the account's token) into the cache; rejects if the server sent its sign-in page. */
export async function downloadToCache(path: string, filename: string, mimeType: string) {
  const dest = new File(Paths.cache, safeFileName(filename));
  if (dest.exists) dest.delete();
  let file: File;
  try {
    file = await File.downloadFileAsync(webUrl(path), dest, { headers: webAuthHeaders(), idempotent: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (/\b404\b/.test(msg)) throw new ApiError("That file isn't available any more.", 404);
    if (/\b40[13]\b/.test(msg)) throw new ApiError("The server didn't accept this session. Sign out and in again.", 401);
    throw new ApiError("Couldn't download it. Check your connection and try again.", 0);
  }
  if (!/html/.test(mimeType)) {
    let head = "";
    try {
      const h = file.open(FileMode.ReadOnly);
      head = String.fromCharCode(...h.readBytesSync(64));
      h.close();
    } catch {}
    if (/^\s*<(!doctype|html)/i.test(head)) {
      file.delete();
      throw new ApiError("The server asked to sign in again. Sign out and back in, then retry.", 401);
    }
  }
  return file;
}

/** Downloads, then opens the share sheet. Returns false when sharing isn't available (the file stays in the cache). */
export async function downloadAndShare(o: { path: string; filename: string; mimeType: string; title: string; uti?: string }) {
  const file = await downloadToCache(o.path, o.filename, o.mimeType);
  if (!(await Sharing.isAvailableAsync())) return false;
  await Sharing.shareAsync(file.uri, { mimeType: o.mimeType, dialogTitle: o.title, UTI: o.uti });
  return true;
}

// ---------------------------------------------------------------- list styling (same as Profile)

function Row({ icon, label, value, onPress }: { icon: IconName; label: string; value?: string; onPress?: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? "button" : undefined}
      style={({ pressed }) => [st.row, pressed && { backgroundColor: C.surface2 }]}
    >
      <View style={st.rowIcon}><BrandIcon name={icon} size={18} color={C.text} dot="transparent" /></View>
      <Text style={{ color: C.text, fontSize: 15, flex: 1 }}>{label}</Text>
      {value ? <Muted style={{ maxWidth: "45%", textAlign: "right" }} numberOfLines={1}>{value}</Muted> : null}
    </Pressable>
  );
}

function Group({ title, children, note }: { title: string; children: React.ReactNode; note?: string }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={st.groupTitle}>{title}</Text>
      <View style={st.group}>{children}</View>
      {note ? <Muted style={{ fontSize: 12, marginHorizontal: 4 }}>{note}</Muted> : null}
    </View>
  );
}

// ---------------------------------------------------------------- types

type Plan = {
  paymentsEnabled: boolean; plan: "free" | "premium"; admin: boolean; requested: boolean;
  premiumFeatures: { key: string; label: string; description: string }[];
};
type ImportResult = { ok: true; imported: number; duplicates: number; failed: { line: number; errors: string[] }[]; portalsCreated: number };
type Picked = { name: string; text: string };
type BackupInfo = {
  exportedAt: string | null; account: string | null; portalLogins: number;
  counts: { label: string; n: number }[]; applications: number; activities: number;
};

const CSV_UTI = "public.comma-separated-values-text";
const EXPORTS: { key: string; label: string; path: string; file: (today: string) => string; mime: string; uti?: string }[] = [
  { key: "applications", label: "Applications", path: "/api/export/applications?scope=all", file: (d) => `jobtracker-applications-${d}.csv`, mime: "text/csv", uti: CSV_UTI },
  { key: "activities", label: "Activity log", path: "/api/export/activities", file: (d) => `jobtracker-activities-${d}.csv`, mime: "text/csv", uti: CSV_UTI },
  { key: "portals", label: "Career portals", path: "/api/export/portals", file: (d) => `jobtracker-portals-${d}.csv`, mime: "text/csv", uti: CSV_UTI },
  { key: "calendar", label: "Calendar (.ics)", path: "/api/export/calendar", file: (d) => `jobtracker-${d}.ics`, mime: "text/calendar", uti: "public.calendar-event" },
];

const MAX_CSV = 1_000_000;
const MAX_BACKUP = 25 * 1024 * 1024;

const arr = (v: unknown) => (Array.isArray(v) ? v : []);

/** What a backup file holds (same counts as the web's backupSummary), or a reason it can't be restored. */
function summarize(data: unknown): BackupInfo | string {
  if (!data || typeof data !== "object" || Array.isArray(data)) return "That file isn't a JobTracker backup.";
  const b = data as Record<string, unknown>;
  if (!Array.isArray(b.applications) || !Array.isArray(b.activities)) return "That file isn't a JobTracker backup (no applications or activities in it).";
  const portals = arr(b.portals) as { loginEmail?: unknown; loginUsername?: unknown }[];
  const account = b.account && typeof b.account === "object" ? (b.account as { email?: unknown }).email : null;
  return {
    exportedAt: typeof b.exportedAt === "string" ? b.exportedAt : null,
    account: typeof account === "string" ? account : null,
    portalLogins: portals.filter((p) => p && (p.loginEmail || p.loginUsername)).length,
    applications: b.applications.length,
    activities: b.activities.length,
    counts: [
      { label: "Applications", n: b.applications.length },
      { label: "Interview rounds", n: arr(b.interviewRounds).length },
      { label: "Activities", n: b.activities.length },
      { label: "Portals", n: portals.length },
      { label: "Resume versions", n: arr(b.resumeVersions).length },
      { label: "Status changes", n: arr(b.statusEvents).length },
    ],
  };
}

/** Rows under the header, roughly (quoted line breaks aside). */
const rowCount = (csv: string) => Math.max(0, csv.split(/\r?\n/).filter((l) => l.trim()).length - 1);

/** Picks a .csv/.json file and reads it as text. null = cancelled; a string = why it can't be used. */
async function pickText(ext: "csv" | "json", maxBytes: number, tooBig: string): Promise<Picked | string | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: "*/*", copyToCacheDirectory: true, multiple: false });
  if (r.canceled || !r.assets?.[0]) return null;
  const a = r.assets[0];
  if (!a.name.toLowerCase().endsWith(`.${ext}`)) return `Pick a .${ext} file.`;
  if ((a.size ?? 0) > maxBytes) return tooBig;
  try {
    return { name: a.name, text: await new File(a.uri).text() };
  } catch {
    return "Couldn't read that file.";
  }
}

// ---------------------------------------------------------------- screen

export function DataScreen() {
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { me, refreshMe } = useAuth();
  // The plan only decides whether CSV import is locked; the screen works without it.
  const { data: plan, setData: setPlan, refreshing, onRefresh } = useLoad(
    () => api<{ plan: Plan }>("/plan").then((r) => r.plan).catch(() => null),
    "",
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [csv, setCsv] = useState<Picked | null>(null);
  const [importErr, setImportErr] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [requesting, setRequesting] = useState(false);
  const [backup, setBackup] = useState<(Picked & { info: BackupInfo }) | null>(null);
  const [backupErr, setBackupErr] = useState<string[] | null>(null);
  const [restoring, setRestoring] = useState(false);

  const today = me?.user.today ?? new Date().toISOString().slice(0, 10);
  const premium = !!plan && (plan.plan === "premium" || plan.admin);
  const csvFeature = plan?.premiumFeatures.find((f) => f.key === "csv_import");
  const importLocked = !!plan && plan.paymentsEnabled && !!csvFeature && !premium;

  const exportFile = async (key: string, path: string, filename: string, mimeType: string, title: string, uti?: string) => {
    setBusy(key);
    try {
      const shared = await downloadAndShare({ path, filename, mimeType, title, uti });
      if (!shared) toast("Saved the file, but sharing isn't available on this device.", "info");
    } catch (e) {
      toast(errorMessage(e, "Couldn't export right now. Try again on Wi-Fi."), "error");
    } finally {
      setBusy(null);
    }
  };

  const chooseCsv = async () => {
    setImportErr(null);
    setResult(null);
    const r = await pickText("csv", MAX_CSV, "The file is too large (1 MB max). Split it and import in parts.");
    if (r === null) return;
    if (typeof r === "string") return setImportErr(r);
    if (!r.text.trim()) return setImportErr("The file is empty.");
    setCsv(r);
  };

  const runImport = async () => {
    if (!csv) return;
    setImporting(true);
    setImportErr(null);
    try {
      const r = await api<ImportResult>("/import", { method: "POST", body: { csv: csv.text } });
      setResult(r);
      setCsv(null);
      toast(r.imported ? `Imported ${r.imported} ${r.imported === 1 ? "application" : "applications"}` : "Nothing new to import", r.imported ? "success" : "info");
    } catch (e) {
      // Includes the Premium lock message when CSV import needs Premium.
      setImportErr(errorMessage(e, "The import failed and nothing was saved. Check the file and try again."));
    } finally {
      setImporting(false);
    }
  };

  const requestPremium = async () => {
    setRequesting(true);
    try {
      await api("/plan", { method: "POST", body: { feature: "csv_import" } });
      if (plan) setPlan({ ...plan, requested: true });
      toast("Premium requested");
    } catch (e) {
      toast(errorMessage(e, "Couldn't send the request. Try again."), "error");
    } finally {
      setRequesting(false);
    }
  };

  const chooseBackup = async () => {
    setBackupErr(null);
    setBackup(null);
    const r = await pickText("json", MAX_BACKUP, "The file is larger than 25 MB.");
    if (r === null) return;
    if (typeof r === "string") return setBackupErr([r]);
    let parsed: unknown;
    try {
      parsed = JSON.parse(r.text);
    } catch {
      return setBackupErr(["That file isn't valid JSON."]);
    }
    const info = summarize(parsed);
    if (typeof info === "string") return setBackupErr([info]);
    setBackup({ ...r, info });
  };

  const restore = async () => {
    if (!backup) return;
    setRestoring(true);
    try {
      const res = await fetch(webUrl("/api/backup"), {
        method: "POST",
        headers: { ...webAuthHeaders(), "Content-Type": "application/json", Accept: "application/json" },
        body: backup.text,
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; issues?: string[] };
      if (!res.ok || !body.ok) {
        toast(body.error ?? "The restore failed, so nothing was changed.", "error");
        if (body.issues?.length) setBackupErr(body.issues);
        return;
      }
      toast("Backup restored. Your data now matches the backup.");
      setBackup(null);
      refreshMe().catch(() => {});
    } catch {
      toast("Couldn't reach the server. Nothing was changed.", "error");
    } finally {
      setRestoring(false);
    }
  };

  const confirmRestore = () => {
    if (!backup) return;
    const { applications, activities } = backup.info;
    Alert.alert(
      "Replace all your data with this backup?",
      `Everything currently in this account (applications, rounds, activities, portals, resume versions and reminder state) is deleted and replaced with the ${applications} applications and ${activities} activities in the file. Saved portal passwords are lost.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Continue", style: "destructive",
          onPress: () =>
            Alert.alert("Are you sure?", "This can't be undone. Download a backup first if you might want today's data back.", [
              { text: "Cancel", style: "cancel" },
              { text: "Replace my data", style: "destructive", onPress: restore },
            ]),
        },
      ],
    );
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={{ padding: 16, gap: 22, paddingBottom: insets.bottom + 32 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.primary} colors={[C.primary]} />}
    >
      <Muted>Take your data anywhere. Saved portal passwords are never included in exports or backups.</Muted>

      <Group title="Export as CSV" note="Opens in Excel, Numbers or Google Sheets.">
        {EXPORTS.map((x) => (
          <Row
            key={x.key}
            icon="download"
            label={x.label}
            value={busy === x.key ? "Preparing…" : undefined}
            onPress={busy ? undefined : () => exportFile(x.key, x.path, x.file(today), x.mime, `Export ${x.label.toLowerCase()}`, x.uti)}
          />
        ))}
      </Group>

      <Group
        title="Backup"
        note="One JSON file with your applications, interview rounds, status history, activities, portals (with login emails and usernames), resume versions, reminder state and settings."
      >
        <Row
          icon="download"
          label="Download backup (JSON)"
          value={busy === "backup" ? "Preparing…" : undefined}
          onPress={busy ? undefined : () => exportFile("backup", "/api/backup", `jobtracker-backup-${today}.json`, "application/json", "Download backup", "public.json")}
        />
      </Group>

      <View style={{ gap: 8 }}>
        <Text style={st.groupTitle}>Import applications</Text>
        {importLocked ? (
          <Card style={{ gap: 10, alignItems: "center" }}>
            <View style={st.lockIcon}><BrandIcon name="lock" size={22} color={C.primary} dot="transparent" /></View>
            <Text style={{ color: C.text, fontSize: 16, fontWeight: "700", textAlign: "center" }}>
              {csvFeature?.label ?? "CSV import"} is a Premium feature
            </Text>
            <Muted style={{ textAlign: "center" }}>
              {csvFeature?.description ? `${csvFeature.description} ` : ""}Your data stays yours either way: you can still view, export and delete everything.
            </Muted>
            {plan?.requested ? (
              <Muted style={{ color: C.primary, textAlign: "center" }}>Requested. You'll get Premium as soon as it's approved.</Muted>
            ) : (
              <Button title="Request Premium" icon="star" loading={requesting} onPress={requestPremium} style={{ alignSelf: "stretch" }} />
            )}
          </Card>
        ) : (
          <Card style={{ gap: 12 }}>
            <Muted>
              Bring in applications from a spreadsheet. Columns are matched by their headers, the same way the web import does.
              Duplicates (same company, title, date and job link) are skipped.
            </Muted>
            {csv ? (
              <View style={st.fileBox}>
                <BrandIcon name="notes" size={18} color={C.muted} dot="transparent" />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: C.text, fontSize: 14, fontWeight: "600" }} numberOfLines={1}>{csv.name}</Text>
                  <Muted style={{ fontSize: 12 }}>About {rowCount(csv.text)} rows</Muted>
                </View>
              </View>
            ) : null}
            {importErr ? <ErrorBox message={importErr} /> : null}
            {csv ? (
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Button title="Import" icon="upload" loading={importing} onPress={runImport} style={{ flex: 1 }} />
                <Button title="Cancel" variant="ghost" disabled={importing} onPress={() => setCsv(null)} />
              </View>
            ) : (
              <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                <Button title="Choose CSV file" icon="upload" variant="outline" small onPress={chooseCsv} />
                <Button
                  title={busy === "template" ? "Preparing…" : "Get the template"} icon="download" variant="ghost" small disabled={!!busy}
                  onPress={() => exportFile("template", "/api/export/template", "jobtracker-import-template.csv", "text/csv", "Import template", CSV_UTI)}
                />
              </View>
            )}
            {result ? (
              <View style={{ gap: 8 }}>
                <View style={st.stats}>
                  {[
                    { label: "Imported", n: result.imported, color: C.primary },
                    { label: "Duplicates", n: result.duplicates, color: C.text },
                    { label: "Failed", n: result.failed.length, color: result.failed.length ? C.danger : C.text },
                  ].map((t) => (
                    <View key={t.label} style={st.stat}>
                      <Text style={{ color: t.color, fontSize: 20, fontWeight: "700" }}>{t.n}</Text>
                      <Muted style={{ fontSize: 11 }}>{t.label}</Muted>
                    </View>
                  ))}
                </View>
                {result.portalsCreated ? (
                  <Muted style={{ fontSize: 12 }}>
                    Added {result.portalsCreated} new {result.portalsCreated === 1 ? "portal" : "portals"} from the Platform column.
                  </Muted>
                ) : null}
                {result.failed.length ? (
                  <View style={st.failBox}>
                    <Text style={{ color: C.danger, fontSize: 13, fontWeight: "600" }}>Rows that weren't imported</Text>
                    {result.failed.slice(0, 25).map((f) => (
                      <Text key={f.line} style={{ color: C.text, fontSize: 12 }}>
                        <Text style={{ color: C.muted, fontSize: 12 }}>Line {f.line}: </Text>{f.errors.join("; ")}
                      </Text>
                    ))}
                    {result.failed.length > 25 ? <Muted style={{ fontSize: 12 }}>+{result.failed.length - 25} more</Muted> : null}
                  </View>
                ) : null}
              </View>
            ) : null}
          </Card>
        )}
      </View>

      <View style={{ gap: 8 }}>
        <Text style={st.groupTitle}>Restore from a backup</Text>
        <Card style={{ gap: 12 }}>
          <Muted>
            Replaces everything in this account with the backup, in one step: if anything fails, nothing changes.
            Saved portal passwords can't be restored, so you'll need to add them again.
          </Muted>
          {!backup ? (
            <Button title="Choose backup file" icon="upload" variant="outline" small onPress={chooseBackup} style={{ alignSelf: "flex-start" }} />
          ) : null}
          {backupErr ? (
            <View style={st.failBox}>
              <Text style={{ color: C.danger, fontSize: 13, fontWeight: "600" }}>That isn't a backup this app can restore:</Text>
              {backupErr.map((p) => <Text key={p} style={{ color: C.danger, fontSize: 12 }}>• {p}</Text>)}
            </View>
          ) : null}
          {backup ? (
            <View style={{ gap: 12 }}>
              <View style={st.fileBox}>
                <BrandIcon name="notes" size={18} color={C.muted} dot="transparent" />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: C.text, fontSize: 14, fontWeight: "600" }} numberOfLines={1}>{backup.name}</Text>
                  <Muted style={{ fontSize: 12 }}>
                    {backup.info.exportedAt
                      ? `Exported ${new Date(backup.info.exportedAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}`
                      : "Export date unknown"}
                    {backup.info.account ? ` from ${backup.info.account}` : ""}
                  </Muted>
                </View>
              </View>
              <View style={st.counts}>
                {backup.info.counts.map((c) => (
                  <View key={c.label} style={st.countRow}>
                    <Muted>{c.label}</Muted>
                    <Text style={{ color: C.text, fontSize: 13, fontWeight: "600" }}>{c.n}</Text>
                  </View>
                ))}
              </View>
              <View style={st.warn}>
                <Text style={{ color: C.warn, fontSize: 12, lineHeight: 17 }}>
                  Restoring deletes the applications, activities and portals in this account now and replaces them with the file's.
                  Portal passwords aren't in backups
                  {backup.info.portalLogins ? ` (${backup.info.portalLogins} portals have login details you'll need to re-enter passwords for)` : ""}.
                </Text>
              </View>
              <Button title="Restore and replace my data" variant="danger" loading={restoring} onPress={confirmRestore} />
              <Button title="Cancel" variant="ghost" disabled={restoring} onPress={() => setBackup(null)} />
            </View>
          ) : null}
        </Card>
      </View>
    </ScrollView>
  );
}

const st = themed(() => ({
  groupTitle: { color: C.muted, fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.6, marginLeft: 4 },
  group: { backgroundColor: C.surface, borderRadius: 16, borderWidth: 1, borderColor: C.border, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  rowIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: C.surface2, alignItems: "center", justifyContent: "center" },
  lockIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(43,255,136,0.1)", alignItems: "center", justifyContent: "center" },
  fileBox: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderColor: C.border, borderRadius: 12, padding: 12, backgroundColor: C.surface2 },
  stats: { flexDirection: "row", gap: 8 },
  stat: { flex: 1, backgroundColor: C.surface2, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 10, gap: 2 },
  failBox: { gap: 4, borderWidth: 1, borderColor: "rgba(255,90,95,0.3)", backgroundColor: "rgba(255,90,95,0.08)", borderRadius: 12, padding: 12 },
  counts: { borderWidth: 1, borderColor: C.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 6 },
  countRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 },
  warn: { backgroundColor: "rgba(255,176,32,0.1)", borderRadius: 10, padding: 10 },
}));
