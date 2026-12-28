// Your data: CSV/ICS exports, the JSON backup, CSV import and backup restore
// (mirrors the web app's settings-extras.tsx DataSettingsCard and the CSV import dialog).
import * as DocumentPicker from "expo-document-picker";
import { File, FileMode, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useState } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { accountHeader, api, ApiError, errorMessage, getServerUrl, getToken } from "../api";
import { useAuth } from "../auth";
import { backupSummary, sendPdfs, type BackupSummary, type MissingPdf, type Pdfs } from "../backup";
import { BrandIcon, type IconName } from "../components/BrandIcon";
import { Text } from "../components/Typography";
import { Button, Card, ErrorBox, Muted, useToast } from "../components/ui";
import { C, themed } from "../theme";
import { useLoad } from "../useLoad";

// ---------------------------------------------------------------- shared download helpers
// Also used by the Privacy and Resumes screens.

/** Auth header for the web routes outside /api/v1 (exports, backup, resumes): they accept the app's Bearer token. */
export function webAuthHeaders(): Record<string, string> {
  return { Authorization: `Bearer ${getToken() ?? ""}`, ...accountHeader() };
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

function Note({ warn, children }: { warn?: boolean; children: React.ReactNode }) {
  return (
    <View style={[st.note, warn && { backgroundColor: "rgba(255,176,32,0.1)" }]}>
      <Text style={{ color: warn ? C.warn : C.muted, fontSize: 12, lineHeight: 17 }}>{children}</Text>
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
/** A backup file, ready to send: everything but the PDFs as text, then the PDFs. */
type Backup = { name: string; summary: BackupSummary; data: string; pdfs: Pdfs };
type Answer = { ok?: boolean; error?: string; issues?: string[]; missingPdfs?: MissingPdf[]; missing?: string[] };

const CSV_UTI = "public.comma-separated-values-text";
const EXPORTS: { key: string; label: string; path: string; file: (today: string) => string; mime: string; uti?: string }[] = [
  { key: "applications", label: "Applications", path: "/api/export/applications?scope=all", file: (d) => `jobtracker-applications-${d}.csv`, mime: "text/csv", uti: CSV_UTI },
  { key: "activities", label: "Activity log", path: "/api/export/activities", file: (d) => `jobtracker-activities-${d}.csv`, mime: "text/csv", uti: CSV_UTI },
  { key: "portals", label: "Career portals", path: "/api/export/portals", file: (d) => `jobtracker-portals-${d}.csv`, mime: "text/csv", uti: CSV_UTI },
  { key: "calendar", label: "Calendar (.ics)", path: "/api/export/calendar", file: (d) => `jobtracker-${d}.ics`, mime: "text/calendar", uti: "public.calendar-event" },
];

const MAX_CSV = 1_000_000;
const MAX_BACKUP = 60 * 1024 * 1024;
/** The server takes at most 4.5 MB at a time. The website compresses what it sends, so it can send more. */
const MAX_SEND = 4_300_000;
const tooBig = (pdf: string) => pdf.length > MAX_SEND;
/** React Native itself waits forever for a connection that went dead. */
const GIVE_UP_MS = 120_000;

const listed = (names: string[], word: "and" | "or") => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} ${word} ${names[names.length - 1]}`);
const dayOf = (iso: string) => new Date(iso).toLocaleDateString("en-US", { dateStyle: "medium" });

async function send(method: "POST" | "PUT", body: string): Promise<Answer> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), GIVE_UP_MS);
  try {
    const res = await fetch(webUrl("/api/backup"), {
      method, headers: { ...webAuthHeaders(), "Content-Type": "application/json", Accept: "application/json" }, body, signal: stop.signal,
    });
    const answer = (await res.json().catch(() => ({}))) as Answer;
    return { ...answer, ok: res.ok && !!answer.ok };
  } finally {
    clearTimeout(timer);
  }
}

/** Rows under the header, roughly (quoted line breaks aside). */
const rowCount = (csv: string) => Math.max(0, csv.split(/\r?\n/).filter((l) => l.trim()).length - 1);

/** Reads a file a few MB at a time. File.text() takes many times the file's size in memory, too much for a backup on some phones. */
async function readText(uri: string) {
  const file = new File(uri).open(FileMode.ReadOnly);
  const decoder = new TextDecoder();
  const parts: string[] = [];
  try {
    for (;;) {
      const bytes = await file.readBytes(4_000_000);
      if (!bytes.length) break;
      parts.push(decoder.decode(bytes, { stream: true }));
    }
  } finally {
    file.close();
  }
  return parts.join("") + decoder.decode();
}

/** Picks a .csv/.json file and reads it as text. null = cancelled; a string = why it can't be used. */
async function pickText(ext: "csv" | "json", maxBytes: number, tooBig: string): Promise<Picked | string | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: "*/*", copyToCacheDirectory: true, multiple: false });
  if (r.canceled || !r.assets?.[0]) return null;
  const a = r.assets[0];
  if (!a.name.toLowerCase().endsWith(`.${ext}`)) return `Pick a .${ext} file.`;
  if ((a.size ?? 0) > maxBytes) return tooBig;
  try {
    return { name: a.name, text: await readText(a.uri) };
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
  const [backup, setBackup] = useState<Backup | null>(null);
  const [backupErr, setBackupErr] = useState<string[] | null>(null);
  /** What's happening right now, while a restore runs. */
  const [restoring, setRestoring] = useState<string | null>(null);
  /** The data is back, but these resumes still wait for their PDF. */
  const [waiting, setWaiting] = useState<MissingPdf[]>([]);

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
    setWaiting([]);
    const r = await pickText("json", MAX_BACKUP, "The file is larger than 60 MB. Restore it on the website: Settings, then Data.");
    if (r === null) return;
    if (typeof r === "string") return setBackupErr([r]);
    let file: Record<string, unknown> & { resumePdfs?: Pdfs };
    try {
      file = JSON.parse(r.text);
    } catch {
      return setBackupErr(["That file isn't valid JSON."]);
    }
    const summary = backupSummary(file, me?.user.email ?? "");
    if (!summary) return setBackupErr(["That file isn't a JobTracker backup."]);
    const { resumePdfs: pdfs = {}, ...rest } = file;
    const data = JSON.stringify({ ...rest, pdfNames: Object.keys(pdfs).filter((name) => !tooBig(pdfs[name])) });
    if (new TextEncoder().encode(data).length > MAX_SEND) {
      return setBackupErr(["It's too big to send from the app. Restore it on the website: Settings, then Data."]);
    }
    setBackup({ name: r.name, summary, data, pdfs });
  };

  const restore = async () => {
    if (!backup) return;
    setRestoring("Restoring your data…");
    try {
      const answer = await send("POST", backup.data);
      if (answer.ok) return await sendFiles(backup, answer.missingPdfs ?? []);
      toast(answer.error ?? "The restore failed, so nothing was changed.", "error");
      if (answer.issues?.length) setBackupErr(answer.issues);
    } catch {
      toast("Couldn't reach the server. Check your connection. It's safe to try again.", "error");
    } finally {
      setRestoring(null);
    }
  };

  const sendFiles = async (from: Backup, missing: MissingPdf[]) => {
    const tell = (done: number) => setRestoring(`Sending resume PDFs: ${done} of ${missing.length}. Keep the app open.`);
    if (missing.length) tell(0);
    const left = await sendPdfs(missing, from.pdfs, tell, async (pdfs) => (pdfs.some((p) => tooBig(p.data)) ? {} : send("PUT", JSON.stringify({ pdfs }))));
    setRestoring(null);
    setWaiting(left);
    if (!left.length) {
      toast(from.summary.own ? `Backup restored. Your data is back to how it was on ${dayOf(from.summary.exportedAt)}.` : "Backup restored.");
      setBackup(null);
    }
    refreshMe().catch(() => {});
  };

  const confirmRestore = () => {
    if (!backup) return;
    const { own, exportedAt, kept } = backup.summary;
    const losing = own
      ? `Your data goes back to how it was on ${dayOf(exportedAt)}. Everything you've added since is deleted, including new portals and their saved passwords.`
      : "The backup isn't from this account. Everything here that isn't in it is deleted, including portals and their saved passwords.";
    Alert.alert(
      own ? "Go back to this backup?" : "Replace this account's data?",
      kept.length ? `${losing} Your ${listed(kept, "and")} stay as they are now.` : losing,
      [{ text: "Cancel", style: "cancel" }, { text: "Restore it", style: "destructive", onPress: restore }],
    );
  };
  const inFile = waiting.flatMap((m) => backup?.pdfs[m.pdf] ?? []);
  const canSend = inFile.some((pdf) => !tooBig(pdf));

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
        note="One JSON file with everything you've saved: applications, interviews, activities, portals, resumes with their PDFs and versions, contacts, referrals, job openings, daily tasks, salary notes, experiments, LinkedIn posts and drafts, your profile and settings. Saved passwords, refer links, shared cards and pictures of drafts aren't in it."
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
            Puts this account back to how it was when the backup was made. Portals with a saved password keep it, with the address and login it belongs to.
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
                    Exported {new Date(backup.summary.exportedAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}
                    {backup.summary.account ? ` from ${backup.summary.account}` : ""}
                  </Muted>
                </View>
              </View>
              <View style={st.counts}>
                {backup.summary.counts.map((c) => (
                  <View key={c.label} style={st.countRow}>
                    <Muted>{c.label}</Muted>
                    <Text style={{ color: C.text, fontSize: 13, fontWeight: "600" }}>{c.n}</Text>
                  </View>
                ))}
              </View>
              {waiting.length ? (
                <>
                  <Note warn>
                    Your data is restored, but {waiting.length} {waiting.length === 1 ? "resume doesn't have its" : "resumes don't have their"} PDF from the backup
                    {canSend ? " yet: sending didn't finish."
                      : inFile.length ? " yet: too big to send from the app. Restore this file on the website: Settings, then Data."
                        : `: the file doesn't include ${waiting.length === 1 ? "it" : "them"}.`}
                  </Note>
                  {canSend ? <Button title="Send the PDFs again" loading={!!restoring} onPress={() => sendFiles(backup, waiting)} /> : null}
                  <Button title="Close" variant="ghost" disabled={!!restoring} onPress={() => { setBackup(null); setWaiting([]); }} />
                </>
              ) : (
                <>
                  {backup.summary.kept.length ? (
                    <Note>
                      This backup is from before JobTracker included everything. It has no {listed(backup.summary.kept, "or")}, so those stay as they are now.
                    </Note>
                  ) : null}
                  <Note warn>
                    {backup.summary.own
                      ? `Restoring deletes what you've added since ${dayOf(backup.summary.exportedAt)} and undoes your changes.`
                      : "This backup isn't from this account. Restoring deletes everything here that isn't in it, including portals and their saved passwords."}
                    {" "}Download a backup first if you might want today's data back.
                  </Note>
                  <Button title="Restore this backup" variant="danger" loading={!!restoring} onPress={confirmRestore} />
                  <Button title="Cancel" variant="ghost" disabled={!!restoring} onPress={() => setBackup(null)} />
                </>
              )}
              {restoring ? <Muted style={{ fontSize: 12, textAlign: "center" }}>{restoring}</Muted> : null}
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
  note: { backgroundColor: C.surface2, borderRadius: 10, padding: 10 },
}));
