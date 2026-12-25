// Resumes: match one to a job, keep every version, and see which text got callbacks. The server compares,
// suggests and writes the sentences (src/lib/resume-lab.ts in the web app); this lays them out.
import * as Clipboard from "expo-clipboard";
import { useEffect, useRef, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, errorMessage } from "../api";
import { BrandIcon, type IconName } from "../components/BrandIcon";
import { PickerSheet, SelectRow } from "../components/Picker";
import { DiffView, EvidenceList, type Evidence, type ResumeDiff } from "../components/ResumeDiff";
import { Text } from "../components/Typography";
import { Button, Card, Chip, ErrorBox, ErrorState, Field, FormScroll, Loading, Muted, Sheet, useToast } from "../components/ui";
import { useNav } from "../nav";
import { C, fmtDate, themed } from "../theme";
import { useLoad } from "../useLoad";

// ---- Types (GET /resumes/lab)
type LabResume = { id: string; name: string; company: string | null; hash: string; number: number; hasPdf: boolean; pdfRevision: number | null; pending: number };
type Lab = {
  resumes: LabResume[]; withoutText: number; allResumes: { id: string; name: string }[]; jobs: { id: string; company: string; title: string }[];
  texts: { hash: string; resumes: string[]; sent: number; callbacks: number; interviews: number }[];
  callbacks: { id: string; company: string; title: string; applied: string | null; resumeId: string | null; number: number | null; calledOn: string | null; reached: string | null }[];
  totals: { sent: number; unknown: number; unknownVersion: number };
};
type Pending = { id: string; where: string; before: string; after: string; reason: string; evidence: Evidence[]; by: string | null; newWords: string[]; stale: boolean };
type History = {
  resume: { id: string; name: string }; pending: Pending[];
  versions: { id: string; number: number; source: string; reason: string | null; madeFor: string | null; on: string; sent: number; callbacks: number }[];
};
type Payload = { lab: Lab; history: History | null };
type SkillMatch = { skill: string; must: boolean; state: "shown" | "listed" | "covered" | "elsewhere" | "alternative" | "missing"; where: string[] };
type JobCheck = {
  resume: { id: string; name: string; number: number }; tried: { name: string }[]; pending: Pending[]; baseName: string | null;
  matches: SkillMatch[]; must: { met: number; total: number }; nice: { met: number; total: number }; years: { asked: string; have: number } | null;
  suggestions: { id: string; title: string; before: string; after: string; reason: string; evidence: Evidence[] }[];
  experience: { text: string; source: string; entry: string | null; matches: string[]; inResume: boolean }[]; advice: { title: string; detail: string }[];
};
type VersionDiff = ResumeDiff & { from: { name: string; number: number }; to: { name: string; number: number }; reasons: { number: number; reason: string }[] };

export type LabTab = "match" | "versions" | "callbacks";
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const day = (d: string | null) => (d ? fmtDate(d, true) : "date not known");
const act = async <T,>(action: string, body: unknown) => (await api<{ data: T }>(`/resumes/lab/${action}`, { method: "POST", body })).data;

export function ResumeLab({ tab, header, onAdd }: { tab: LabTab; header: React.ReactNode; onAdd: () => void }) {
  const [resume, setResume] = useState<string | null>(null);
  const wanted = useRef(resume);
  wanted.current = resume;
  const { data, error, reload, refreshing, onRefresh } = useLoad(async () => {
    for (;;) {
      const id = wanted.current;
      const r = await api<Payload>(`/resumes/lab${tab === "versions" ? `?versions=1${id ? `&resume=${id}` : ""}` : ""}`);
      if (id === wanted.current) return r;
    }
  }, "Couldn't load your resumes.");
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    reload();
  }, [resume, reload]);

  if (!data) return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={{ padding: 16 }}>{header}</View>
      {error ? <ErrorState message={error} onRetry={reload} /> : <Loading />}
    </View>
  );
  const { lab, history } = data;
  // Callbacks work without LaTeX; the other two need the text.
  if (tab !== "callbacks" && !lab.resumes.length) return (
    <Page header={header} refreshing={refreshing} onRefresh={onRefresh}>
      <Card style={{ gap: 10 }}>
        <Text style={st.title}>Add a resume with its LaTeX source</Text>
        <Muted style={st.body}>
          {lab.withoutText ? `You have ${many(lab.withoutText, "resume")} saved without LaTeX source. ` : ""}The text is read from the .tex file, so a PDF alone isn't enough. In Overleaf, download main.tex and upload it with the PDF.
        </Muted>
        <Button small title="Add a resume" onPress={onAdd} style={{ alignSelf: "flex-start" }} />
      </Card>
    </Page>
  );
  if (tab === "match") return <FormScroll>{header}<MatchTab lab={lab} onSaved={reload} /></FormScroll>;
  return (
    <Page header={header} refreshing={refreshing} onRefresh={onRefresh}>
      {tab === "callbacks" ? <Callbacks lab={lab} onSaved={reload} />
        : history ? <Versions key={history.resume.id} lab={lab} history={history} loading={!!resume && resume !== history.resume.id} onResume={setResume} onSaved={reload} /> : null}
    </Page>
  );
}

function Page({ header, refreshing, onRefresh, children }: { header: React.ReactNode; refreshing: boolean; onRefresh: () => void; children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: insets.bottom + 32 }}
      refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.primary} colors={[C.primaryText]} progressBackgroundColor={C.primary} onRefresh={onRefresh} />}>
      {header}
      {children}
    </ScrollView>
  );
}

/** Runs one request at a time, with its error as a toast. */
function useAct() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (e) { toast(errorMessage(e), "error"); } finally { setBusy(false); }
  };
  return { busy, run, toast };
}

// ---------------------------------------------------------------- match

type Sent = { resumeId: string | null; jobText: string; applicationId: string | null };

function MatchTab({ lab, onSaved }: { lab: Lab; onSaved: () => Promise<void> }) {
  const { busy, run } = useAct();
  const [resumeId, setResumeId] = useState<string | null>(null);
  const [applicationId, setApplicationId] = useState<string | null>(null);
  const [jobText, setJobText] = useState("");
  const [picker, setPicker] = useState<"job" | "resume" | null>(null);
  const [result, setResult] = useState<{ check: JobCheck; sent: Sent; n: number } | null>(null);
  const job = lab.jobs.find((j) => j.id === applicationId);

  const check = (sent: Sent) => run(async () => {
    const c = await act<JobCheck>("match", sent);
    setResult((r) => ({ check: c, sent, n: (r?.n ?? 0) + 1 }));
  });

  return (
    <>
      <Card style={{ gap: 14 }}>
        {lab.jobs.length ? <SelectRow label="Job" value={job ? `${job.title} at ${job.company}` : null} placeholder="Paste a job description" onPress={() => setPicker("job")} /> : null}
        {job ? null : (
          <Field label="Job description" value={jobText} onChangeText={setJobText} multiline maxLength={20000} placeholder="Paste the whole posting, including its requirements" style={{ minHeight: 140, maxHeight: 260 }} />
        )}
        <SelectRow label="Resume" value={lab.resumes.find((r) => r.id === resumeId)?.name ?? null} placeholder="Pick the closest one for me" onPress={() => setPicker("resume")} />
        <Button title="Compare" loading={busy} disabled={!job && jobText.trim().length < 80} onPress={() => check({ resumeId, jobText: job ? "" : jobText, applicationId })} />
      </Card>
      {result ? <Report key={result.n} check={result.check} sent={result.sent} onSaved={async (id) => { await onSaved(); await check({ ...result.sent, resumeId: id }); }} /> : null}

      {picker === "job" ? (
        <PickerSheet title="Job" none="Paste a job description" options={lab.jobs.map((j) => ({ value: j.id, label: `${j.title} at ${j.company}` }))} value={applicationId} searchable={lab.jobs.length > 8}
          onPick={(v) => { setApplicationId(v); setPicker(null); }} onClose={() => setPicker(null)} />
      ) : null}
      {picker === "resume" ? (
        <PickerSheet title="Resume" none="Pick the closest one for me" options={lab.resumes.map((r) => ({ value: r.id, label: r.name }))} value={resumeId} searchable={lab.resumes.length > 8}
          onPick={(v) => { setResumeId(v); setPicker(null); }} onClose={() => setPicker(null)} />
      ) : null}
    </>
  );
}

const STATE: Record<SkillMatch["state"], { label: (m: SkillMatch) => string; icon: IconName; color: "primary" | "muted" | "danger"; says: string }> = {
  shown: { label: (m) => `Shown in ${m.where.slice(0, 2).join(" and ")}`, icon: "offer", color: "primary", says: "Has it" },
  listed: { label: () => "Only in your skills list or summary", icon: "offer", color: "primary", says: "Has it" },
  covered: { label: (m) => `Covered by ${m.where[0]}`, icon: "offer", color: "primary", says: "Has it" },
  elsewhere: { label: (m) => `Not in this resume, but in: ${m.where[0]}`, icon: "info", color: "muted", says: "Partly" },
  alternative: { label: (m) => `Not needed: the job also accepts ${m.where[0]}`, icon: "info", color: "muted", says: "Partly" },
  missing: { label: () => "Not on your profile or resume", icon: "close", color: "danger", says: "Missing" },
};

function SkillRows({ title, rows }: { title: string; rows: SkillMatch[] }) {
  if (!rows.length) return null;
  return (
    <View style={{ gap: 8 }}>
      <Text style={st.strong}>{title}</Text>
      {rows.map((m) => {
        const s = STATE[m.state] ?? STATE.missing;
        return (
          <View key={m.skill} style={{ flexDirection: "row", gap: 8 }} accessible accessibilityLabel={`${m.skill}. ${s.says}. ${s.label(m)}`}>
            <BrandIcon name={s.icon} size={18} color={C[s.color]} dot="transparent" />
            <View style={{ flex: 1 }}><Text style={st.text}>{m.skill}</Text><Muted style={{ fontSize: 12, lineHeight: 17 }}>{s.label(m)}</Muted></View>
          </View>
        );
      })}
    </View>
  );
}

function Report({ check: c, sent, onSaved }: { check: JobCheck; sent: Sent; onSaved: (id: string) => Promise<void> }) {
  const facts = [
    c.tried.length > 1 ? `Closest of your ${c.tried.length} different texts` : "",
    c.must.total && c.nice.total ? `${c.nice.met} of ${c.nice.total} nice-to-haves` : "",
    c.years ? `Asks for ${c.years.asked} years; you have ${c.years.have}` : "",
  ].filter(Boolean).join(". ");
  return (
    <>
      <Card style={{ gap: 16 }}>
        <View style={{ gap: 4 }}>
          <Text style={st.title}>{c.must.total ? `${c.resume.name} covers ${c.must.met} of ${c.must.total} required skills` : `${c.resume.name} covers ${c.nice.met} of ${c.nice.total} skills`}</Text>
          {facts ? <Muted style={st.body}>{facts}</Muted> : null}
        </View>
        <SkillRows title="Required" rows={c.matches.filter((m) => m.must)} />
        <SkillRows title="Nice to have" rows={c.matches.filter((m) => !m.must)} />
        {c.advice.length ? (
          <View style={st.divided}>
            {c.advice.map((a) => <View key={a.title} style={{ gap: 2 }}><Text style={st.strong}>{a.title}</Text><Muted style={st.body}>{a.detail}</Muted></View>)}
          </View>
        ) : null}
      </Card>
      <Suggestions c={c} sent={sent} onSaved={onSaved} />
      {c.experience.length ? (
        <Card style={{ gap: 14 }}>
          <View style={{ gap: 4 }}>
            <Text style={st.title}>Your most relevant experience</Text>
            <Muted style={st.body}>Lines you already have that fit this job best. Useful for a cover note or an interview answer too.</Muted>
          </View>
          {c.experience.map((e) => (
            <View key={e.text} style={{ gap: 3 }}>
              <Text style={st.text}>{e.text}</Text>
              <Muted style={{ fontSize: 12, lineHeight: 17 }}>{e.entry ? `${e.entry}. ` : ""}Shows {e.matches.join(", ")}.{e.inResume ? "" : ` Not in this resume; it's from ${e.source}.`}</Muted>
            </View>
          ))}
        </Card>
      ) : null}
    </>
  );
}

function SuggestionRow({ checked, onChange, title, meta, before, after, reason, evidence, note, disabled, children }: {
  checked: boolean; onChange: (on: boolean) => void; title: string; meta?: string; before: string; after: string; reason: string;
  evidence: Evidence[]; note?: string; disabled?: boolean; children?: React.ReactNode;
}) {
  return (
    <View style={st.suggestion}>
      <Pressable onPress={() => onChange(!checked)} disabled={disabled} accessibilityRole="checkbox" accessibilityState={{ checked, disabled }} accessibilityLabel={title}
        style={{ flexDirection: "row", gap: 12, opacity: disabled ? 0.5 : 1 }}>
        <View style={[st.box, checked && { backgroundColor: C.primary, borderColor: C.primary }]}>{checked ? <Text style={{ color: C.primaryText, fontSize: 14, fontWeight: "700", lineHeight: 18 }}>✓</Text> : null}</View>
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={st.strong}>{title}{meta ? <Text style={{ color: C.muted, fontSize: 13 }}>  {meta}</Text> : null}</Text>
          {before === after ? null : <Text style={[st.text, { color: C.muted, textDecorationLine: "line-through" }]}>{before}</Text>}
          <Text style={st.text}>{after}</Text>
          <Muted style={{ fontSize: 12, lineHeight: 17 }}><Text style={{ color: C.text, fontSize: 12, fontWeight: "600" }}>Why:</Text> {reason}</Muted>
          {before === after ? null : <EvidenceList evidence={evidence} />}
          {note ? <Muted style={{ fontSize: 12, lineHeight: 17 }}>{note}</Muted> : null}
        </View>
      </Pressable>
      {children}
    </View>
  );
}

function PendingRow({ p, checked, onChange, onGone }: { p: Pending; checked: boolean; onChange: (on: boolean) => void; onGone?: () => Promise<void> }) {
  const [gone, setGone] = useState(false);
  const { busy, run } = useAct();
  if (gone) return null;
  return (
    <SuggestionRow
      checked={checked} onChange={onChange} disabled={p.stale} title={`Reword ${p.where || "a line"}`} meta={p.by ? `from ${p.by}` : undefined}
      before={p.before} after={p.after.replace(/\*\*/g, "")} reason={p.reason} evidence={p.evidence}
      note={p.stale ? "The resume has changed since this was suggested, so it can't be used." : p.newWords.length ? `Words that are new here, so check they're true: ${p.newWords.join(", ")}` : undefined}
    >
      <Button small variant="ghost" title="Dismiss" disabled={busy} style={{ alignSelf: "flex-start", marginLeft: 20 }}
        onPress={() => run(async () => { await act("dismiss", { id: p.id }); onChange(false); setGone(true); await onGone?.(); })} />
    </SuggestionRow>
  );
}

const toggled = (id: string, on: boolean) => (l: string[]) => (on ? [...l.filter((x) => x !== id), id] : l.filter((x) => x !== id));

/** Pick suggestions, see exactly what they change, then save them as a new version. */
function Suggestions({ c, sent, onSaved }: { c: JobCheck; sent: Sent; onSaved: (id: string) => Promise<void> }) {
  const { busy, run, toast } = useAct();
  const [picks, setPicks] = useState<string[]>([]);
  const [pendingIds, setPending] = useState<string[]>([]);
  const [preview, setPreview] = useState<ResumeDiff | null>(null);
  const input = { resumeId: c.resume.id, number: c.resume.number, jobText: sent.jobText, applicationId: sent.applicationId, picks, pendingIds };
  const n = picks.length + pendingIds.length;
  const prompt = `Use JobTracker to improve my resume ${c.resume.name} for the job below. Call match_resume_to_job first, then suggest_resume_edits with better wording for the lines that matter most. Use only facts it returns, quote them as evidence, and never add anything I haven't done. Ask me if a stronger line needs a fact that isn't there.\n\nJob description:\n`;
  return (
    <Card style={{ gap: 14 }}>
      <View style={{ gap: 4 }}>
        <Text style={st.title}>Suggested changes</Text>
        <Muted style={st.body}>Each one uses only what your profile{c.baseName ? ` and ${c.baseName}` : " and first resumes"} already say.</Muted>
      </View>
      {c.suggestions.length + c.pending.length === 0 ? <Muted>Nothing to reorder or add for this job.</Muted> : null}
      {c.pending.map((p) => <PendingRow key={p.id} p={p} checked={pendingIds.includes(p.id)} onChange={(on) => setPending(toggled(p.id, on))} />)}
      {c.suggestions.map((s) => <SuggestionRow key={s.id} {...s} checked={picks.includes(s.id)} onChange={(on) => setPicks(toggled(s.id, on))} />)}
      <Button title={`Preview ${n ? many(n, "change") : "changes"}`} loading={busy && !preview} disabled={!n} onPress={() => run(async () => setPreview(await act<ResumeDiff>("preview", input)))} />
      <Button variant="outline" icon="copy" title="Copy a prompt for rewording" onPress={() => run(async () => { await Clipboard.setStringAsync(prompt); toast("Copied. Paste it into Claude with the job description."); })} />
      <Sheet visible={!!preview} onClose={() => setPreview(null)} title="What will change">
        {preview ? (
          <SavePreview diff={preview} name={c.resume.name} next={c.resume.number + 1} canCopy
            save={(company) => act<{ id: string; name: string; number: number }>("save", { ...input, company })}
            onSaved={async (r) => { setPreview(null); toast(`Saved as ${r.name}, version ${r.number}`); await onSaved(r.id); }} />
        ) : null}
      </Sheet>
    </Card>
  );
}

/** The change in full, and where to save it. Used in a sheet, so errors show here and not as a toast behind it. */
function SavePreview({ diff, name, next, canCopy, save, onSaved }: {
  diff: ResumeDiff; name: string; next: number; canCopy?: boolean;
  save: (company: string | null) => Promise<{ id: string; name: string; number: number }>; onSaved: (r: { id: string; name: string; number: number }) => Promise<void>;
}) {
  const [asCopy, setAsCopy] = useState(false);
  const [company, setCompany] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const go = async () => {
    setBusy(true);
    setProblem("");
    let r;
    try { r = await save(asCopy ? company : null); } catch (e) { setProblem(errorMessage(e)); return setBusy(false); }
    await onSaved(r);
  };
  return (
    <>
      <ScrollView style={{ maxHeight: 600 }} contentContainerStyle={{ gap: 14, paddingBottom: 14 }} keyboardShouldPersistTaps="handled">
        <Muted style={st.body}>Nothing is saved yet. Read it through: these are your words to stand behind.</Muted>
        <DiffView diff={diff} />
        {canCopy ? (
          <View style={{ gap: 10 }}>
            <Muted>Save as</Muted>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              <Chip label={`Version ${next} of ${name}`} active={!asCopy} onPress={() => setAsCopy(false)} />
              <Chip label="A new resume for a company" active={asCopy} onPress={() => setAsCopy(true)} />
            </View>
            {asCopy ? <Field label="Company" value={company} onChangeText={setCompany} maxLength={200} autoCapitalize="words" placeholder="Company name" /> : null}
          </View>
        ) : null}
        <Muted style={{ fontSize: 12, lineHeight: 17 }}>This saves the LaTeX. To get the PDF, copy it into Overleaf from Versions, recompile, and upload the new PDF.</Muted>
      </ScrollView>
      {problem ? <View style={{ marginBottom: 12 }}><ErrorBox message={problem} /></View> : null}
      <Button title={canCopy ? "Save" : `Save as version ${next}`} loading={busy} disabled={asCopy && !company.trim()} onPress={go} />
    </>
  );
}

// ---------------------------------------------------------------- versions

const SOURCES: Record<string, string> = { upload: "uploaded", agent: "saved by a connected AI", optimizer: "edited here", restore: "restored" };
type Ref = { resumeId: string; number?: number };

function Compared({ diff }: { diff: VersionDiff }) {
  return (
    <View style={{ gap: 14 }}>
      <View style={{ gap: 3 }}>
        <Text style={st.strong}>{diff.from.name}, version {diff.from.number}, to {diff.to.name}, version {diff.to.number}</Text>
        {diff.reasons.map((r) => <Muted key={r.number} style={st.body}>Version {r.number}: {r.reason}</Muted>)}
      </View>
      <DiffView diff={diff} />
    </View>
  );
}

function Versions({ lab, history, loading, onResume, onSaved }: { lab: Lab; history: History; loading: boolean; onResume: (id: string) => void; onSaved: () => Promise<void> }) {
  const { busy, run, toast } = useAct();
  const { resume, versions } = history;
  const row = lab.resumes.find((r) => r.id === resume.id);
  const twins = lab.resumes.filter((r) => r.hash === row?.hash && r.id !== resume.id);
  const latest = versions[0]?.number ?? 1;
  const base = lab.resumes.find((r) => /[\s_.-](base|master)$/i.test(r.name) && r.id !== resume.id);
  const [from, setFrom] = useState(latest > 1 ? `${resume.id}:${latest - 1}` : base ? `${base.id}:` : null);
  const [to, setTo] = useState(String(latest));
  const [picker, setPicker] = useState<"resume" | "from" | "to" | null>(null);
  const [diff, setDiff] = useState<VersionDiff | null>(null);
  const [step, setStep] = useState<VersionDiff | null>(null); // one version against the one before it
  const [ids, setIds] = useState<string[]>([]);
  const [preview, setPreview] = useState<ResumeDiff | null>(null);

  const ref = (key: string): Ref => { const [id, n] = key.split(":"); return { resumeId: id, number: n ? Number(n) : undefined }; };
  const compare = (a: string, b: string, show: (d: VersionDiff) => void) => run(async () => show(await act<VersionDiff>("compare", { from: ref(a), to: { resumeId: resume.id, number: Number(b) } })));
  const froms = [
    ...versions.filter((v) => String(v.number) !== to).map((v) => ({ value: `${resume.id}:${v.number}`, label: `This resume, version ${v.number}` })),
    ...lab.resumes.filter((r) => r.id !== resume.id && r.hash !== row?.hash).map((r) => ({ value: `${r.id}:`, label: r.name })),
  ];
  const input = { resumeId: resume.id, number: latest, picks: [], pendingIds: ids };

  return (
    <View style={{ gap: 16, opacity: loading ? 0.5 : 1 }} pointerEvents={loading ? "none" : "auto"}>
      <Card style={{ gap: 14 }}>
        <SelectRow label="Resume" value={resume.name} placeholder="Choose a resume" onPress={() => setPicker("resume")} />
        {twins.length ? <Muted style={st.body}>Same text as {many(twins.length, "other resume")}: {twins.slice(0, 5).map((t) => t.company ?? t.name).join(", ")}{twins.length > 5 ? " and more" : ""}.</Muted> : null}
        {row?.hasPdf && row.pdfRevision !== null && row.pdfRevision < latest ? (
          <Text style={[st.text, { color: C.warn }]}>The saved PDF is still version {row.pdfRevision}. Copy version {latest} into Overleaf, recompile, and upload the new PDF before sending it.</Text>
        ) : null}
        {versions.map((v) => (
          <View key={v.id} style={st.version}>
            <Text style={st.strong}>Version {v.number}{v.number === latest ? <Text style={{ color: C.muted, fontSize: 13 }}>  current</Text> : null}</Text>
            <Muted style={st.body}>{v.reason ?? "No reason was recorded."}</Muted>
            <Muted style={{ fontSize: 12, lineHeight: 17 }}>
              {[day(v.on), SOURCES[v.source], v.madeFor && !v.reason?.includes(v.madeFor) ? `for ${v.madeFor}` : "", v.sent ? `sent ${many(v.sent, "time")}, ${many(v.callbacks, "callback")}` : "not sent yet"].filter(Boolean).join(" · ")}
            </Muted>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, paddingTop: 6 }}>
              {v.number > 1 ? <Button small variant="outline" title="See changes" disabled={busy} onPress={() => compare(`${resume.id}:${v.number - 1}`, String(v.number), setStep)} /> : null}
              <Button small variant="outline" icon="copy" title="LaTeX" disabled={busy}
                onPress={() => run(async () => { await Clipboard.setStringAsync(await act<string>("source", { resumeId: resume.id, number: v.number })); toast(`Copied the LaTeX of version ${v.number}`); })} />
              {v.number !== latest ? (
                <Button small variant="outline" title="Restore" disabled={busy} onPress={() => run(async () => {
                  const r = await act<{ number: number; added: boolean }>("restore", { resumeId: resume.id, number: v.number });
                  await onSaved();
                  toast(r.added ? `Version ${v.number} is back, as version ${r.number}` : "That's already the current text");
                })} />
              ) : null}
            </View>
          </View>
        ))}
      </Card>

      {history.pending.length ? (
        <Card style={{ gap: 14 }}>
          <View style={{ gap: 4 }}>
            <Text style={st.title}>Waiting for your yes</Text>
            <Muted style={st.body}>Every number, skill and name here was checked against your profile and base resume. The wording is still yours to judge.</Muted>
          </View>
          {history.pending.map((p) => <PendingRow key={p.id} p={p} checked={ids.includes(p.id)} onChange={(on) => setIds(toggled(p.id, on))} onGone={onSaved} />)}
          <Button title={`Preview ${ids.length ? many(ids.length, "change") : "changes"}`} loading={busy && !preview} disabled={!ids.length} onPress={() => run(async () => setPreview(await act<ResumeDiff>("preview", input)))} />
        </Card>
      ) : null}

      <Card style={{ gap: 14 }}>
        <Text style={st.title}>What changed</Text>
        <SelectRow label="From" value={froms.find((f) => f.value === from)?.label ?? null} placeholder="Choose a resume" onPress={() => setPicker("from")} />
        <SelectRow label="To" value={`${resume.name}, version ${to}`} placeholder="" onPress={() => setPicker("to")} />
        <Button title="Compare" loading={busy} disabled={!froms.some((f) => f.value === from)} onPress={() => from && compare(from, to, setDiff)} />
        {diff ? (
          <View style={st.divided}><Compared diff={diff} /></View>
        ) : null}
      </Card>

      {picker === "resume" ? (
        <PickerSheet title="Resume" none={null} searchable={lab.resumes.length > 8} value={resume.id}
          options={lab.resumes.map((r) => ({ value: r.id, label: `${r.name}${r.number > 1 ? `, ${r.number} versions` : ""}${r.pending ? `, ${many(r.pending, "suggestion")} waiting` : ""}` }))}
          onPick={(v) => { if (v) onResume(v); setPicker(null); }} onClose={() => setPicker(null)} />
      ) : null}
      {picker === "from" ? (
        <PickerSheet title="Compare from" none={null} searchable={froms.length > 8} value={from} options={froms} onPick={(v) => { setFrom(v); setPicker(null); }} onClose={() => setPicker(null)} />
      ) : null}
      {picker === "to" ? (
        <PickerSheet title="Compare to" none={null} value={to} options={versions.map((v) => ({ value: String(v.number), label: `${resume.name}, version ${v.number}` }))} onPick={(v) => { if (v) setTo(v); setPicker(null); }} onClose={() => setPicker(null)} />
      ) : null}
      <Sheet visible={!!step} onClose={() => setStep(null)} title="What changed">{step ? <Compared diff={step} /> : null}</Sheet>
      <Sheet visible={!!preview} onClose={() => setPreview(null)} title="What will change">
        {preview ? (
          <SavePreview diff={preview} name={resume.name} next={latest + 1} save={() => act("save", input)}
            onSaved={async (r) => { setPreview(null); setIds([]); toast(`Saved as version ${r.number}`); await onSaved(); }} />
        ) : null}
      </Sheet>
    </View>
  );
}

// ---------------------------------------------------------------- callbacks

function Callbacks({ lab, onSaved }: { lab: Lab; onSaved: () => Promise<void> }) {
  const nav = useNav();
  const { busy, run, toast } = useAct();
  const [picking, setPicking] = useState<Lab["callbacks"][number] | null>(null);
  const { sent, unknown, unknownVersion } = lab.totals;
  const used = lab.texts.filter((t) => t.sent);
  return (
    <>
      <Card style={{ gap: 14 }}>
        <View style={{ gap: 4 }}>
          <Text style={st.title}>Which text got replies</Text>
          <Muted style={st.body}>
            {sent === 0 ? "No applications sent yet."
              : unknown + unknownVersion === 0 ? `All ${many(sent, "application")} have their resume recorded.`
                : `The exact text is known for ${sent - unknown - unknownVersion} of ${many(sent, "application")}.${unknownVersion ? ` ${unknownVersion} name a resume that had no text saved at the time.` : ""}`}
          </Muted>
        </View>
        {used.map((t) => (
          <View key={t.hash} style={{ gap: 2 }}>
            <Text style={st.text}>{t.resumes[0]}{t.resumes.length > 1 ? <Text style={{ color: C.muted, fontSize: 14 }}> and {many(t.resumes.length - 1, "other")} with the same text</Text> : null}</Text>
            <Muted style={st.tab}>Sent {many(t.sent, "time")}, {many(t.callbacks, "callback")}, {many(t.interviews, "interview")}</Muted>
          </View>
        ))}
        {used.length ? <Muted style={{ fontSize: 12, lineHeight: 17 }}>Callbacks are rare, so a small difference between two texts can easily be luck.</Muted> : null}
      </Card>
      <Card style={{ gap: 16 }}>
        <View style={{ gap: 4 }}>
          <Text style={st.title}>Your callbacks</Text>
          <Muted style={st.body}>{lab.callbacks.length ? "Record which resume you sent, if you remember. Leave it empty rather than guess." : "No callbacks yet. They show up here when an application moves to a recruiter reply, test or interview."}</Muted>
        </View>
        {lab.callbacks.map((c) => (
          <View key={c.id} style={{ gap: 6 }}>
            <Pressable onPress={() => nav.navigate("ApplicationDetail", { id: c.id })} accessibilityRole="link"><Text style={st.strong}>{c.title} at {c.company}</Text></Pressable>
            <Muted style={{ fontSize: 12, lineHeight: 17 }}>{c.reached}, {day(c.calledOn)}. Applied {day(c.applied)}.{c.number ? ` Sent version ${c.number}.` : c.resumeId ? " Its text on that day wasn't saved." : ""}</Muted>
            <SelectRow label="Resume sent" value={lab.allResumes.find((r) => r.id === c.resumeId)?.name ?? null} placeholder="Not recorded" onPress={() => !busy && setPicking(c)} />
          </View>
        ))}
      </Card>
      {picking ? (
        <PickerSheet title={`Resume sent to ${picking.company}`} none="Not recorded" searchable={lab.allResumes.length > 8} value={picking.resumeId} options={lab.allResumes.map((r) => ({ value: r.id, label: r.name }))}
          onPick={(v) => { setPicking(null); run(async () => { await act("sent", { applicationId: picking.id, resumeId: v }); await onSaved(); toast("Saved"); }); }} onClose={() => setPicking(null)} />
      ) : null}
    </>
  );
}

const st = themed(() => ({
  tab: { fontVariant: ["tabular-nums"] },
  title: { color: C.text, fontSize: 16, fontWeight: "700", lineHeight: 22 },
  strong: { color: C.text, fontSize: 14, fontWeight: "600", lineHeight: 20 },
  text: { color: C.text, fontSize: 14, lineHeight: 20 },
  body: { lineHeight: 19 },
  divided: { gap: 14, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
  version: { gap: 3, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
  suggestion: { gap: 4, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: C.muted, alignItems: "center", justifyContent: "center" },
}));
