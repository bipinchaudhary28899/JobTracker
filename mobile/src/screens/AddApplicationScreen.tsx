import * as Haptics from "expo-haptics";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useRoute, type RouteProp } from "@react-navigation/native";
import { api, ApiError, errorMessage } from "../api";
import { useAuth } from "../auth";
import { BrandIcon } from "../components/BrandIcon";
import { Text } from "../components/Typography";
import {
  Button, Chip, DateStepper, ErrorBox, ErrorState, Field, FormScroll, Loading, Muted, Sheet, useToast,
} from "../components/ui";
import { useNav, type RootStackParams } from "../nav";
import { addDays, C, STATUSES, themed } from "../theme";

// Same option lists as the web app (src/lib/constants.ts).
const WORK_MODES = ["Remote", "Hybrid", "On-site"];
const JOB_LEVELS = ["Intern", "Junior", "Mid-level", "Senior", "Lead"];
const EMPLOYMENT_TYPES = ["Full-time", "Contract", "Internship", "Part-time"];
/** Statuses that mean the application actually went out (they carry a date applied). */
const SUBMITTED = [
  "applied", "resume_viewed", "recruiter_contacted", "online_assessment",
  "interview_scheduled", "interview_completed", "offer", "rejected", "withdrawn", "no_response",
];
const QUICK_STATUSES = ["applied", "saved", "interested", "recruiter_contacted", "online_assessment", "interview_scheduled"];

/** The application as GET /applications/{id} returns it (only the fields this form edits). */
type AppRecord = {
  company: string; title: string; status: string; roleCategory: string | null; jobLevel: string | null;
  dateApplied: string | null; portalId: string | null; resumeVersionId: string | null; location: string | null;
  workMode: string | null; employmentType: string | null; jobUrl: string | null; companyWebsite: string | null;
  salaryMinLpa: number | string | null; salaryMaxLpa: number | string | null;
  experienceMin: number | string | null; experienceMax: number | string | null; techStack: string[] | null;
  recruiterName: string | null; recruiterEmail: string | null; recruiterLinkedin: string | null;
  nextFollowUp: string | null; notes: string | null; description: string | null; experimentGroupId?: string | null;
};

type Form = {
  company: string; title: string; status: string; dateApplied: string | null; portalId: string | null;
  resumeVersionId: string | null; location: string; workMode: string | null; employmentType: string | null;
  jobLevel: string | null; roleCategory: string | null; salaryMinLpa: string; salaryMaxLpa: string;
  experienceMin: string; experienceMax: string; techStack: string[]; jobUrl: string; companyWebsite: string;
  recruiterName: string; recruiterEmail: string; recruiterLinkedin: string; nextFollowUp: string | null;
  notes: string; description: string; experimentGroupId: string | null;
};

type SectionKey = "role" | "skills" | "recruiter" | "followup";
/** Which collapsible section holds each field (so a 422 error opens the right one). */
const FIELD_SECTION: Record<string, SectionKey> = {
  roleCategory: "role", jobLevel: "role", employmentType: "role", salaryMinLpa: "role", salaryMaxLpa: "role",
  experienceMin: "role", experienceMax: "role",
  techStack: "skills", resumeVersionId: "skills", companyWebsite: "skills",
  recruiterName: "recruiter", recruiterEmail: "recruiter", recruiterLinkedin: "recruiter",
  nextFollowUp: "followup", description: "followup",
};

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const withScheme = (u: string) => (u && !/^https?:\/\//i.test(u) ? `https://${u}` : u);

function fromRecord(a: AppRecord): Form {
  return {
    company: a.company, title: a.title, status: a.status, dateApplied: a.dateApplied, portalId: a.portalId,
    resumeVersionId: a.resumeVersionId, location: str(a.location), workMode: a.workMode, employmentType: a.employmentType,
    jobLevel: a.jobLevel, roleCategory: a.roleCategory, salaryMinLpa: str(a.salaryMinLpa), salaryMaxLpa: str(a.salaryMaxLpa),
    experienceMin: str(a.experienceMin), experienceMax: str(a.experienceMax), techStack: a.techStack ?? [],
    jobUrl: str(a.jobUrl), companyWebsite: str(a.companyWebsite), recruiterName: str(a.recruiterName),
    recruiterEmail: str(a.recruiterEmail), recruiterLinkedin: str(a.recruiterLinkedin), nextFollowUp: a.nextFollowUp,
    notes: str(a.notes), description: str(a.description), experimentGroupId: a.experimentGroupId ?? null,
  };
}

function blankForm(today: string): Form {
  return {
    company: "", title: "", status: "applied", dateApplied: today, portalId: null, resumeVersionId: null, location: "",
    workMode: null, employmentType: null, jobLevel: null, roleCategory: null, salaryMinLpa: "", salaryMaxLpa: "",
    experienceMin: "", experienceMax: "", techStack: [], jobUrl: "", companyWebsite: "", recruiterName: "",
    recruiterEmail: "", recruiterLinkedin: "", nextFollowUp: null, notes: "", description: "", experimentGroupId: null,
  };
}

/** Add (no id) or edit (id) an application: the same fields as the web form. */
export function AddApplicationScreen() {
  const id = useRoute<RouteProp<RootStackParams, "AddApplication">>().params?.id;
  const { me } = useAuth();
  const today = me?.user.today ?? new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState<Form | null>(id ? null : blankForm(today));
  const [loadError, setLoadError] = useState<string | null>(null);

  // Load once (not on every focus), so returning from elsewhere never wipes edits in progress.
  const load = useCallback(async () => {
    if (!id) return;
    try {
      const d = await api<{ application: AppRecord }>(`/applications/${id}`);
      setForm(fromRecord(d.application));
      setLoadError(null);
    } catch (e) {
      setLoadError(errorMessage(e, "Couldn't load this application."));
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  if (!form && loadError) return <ErrorState message={loadError} onRetry={load} />;
  if (!form) return <Loading />;
  return <ApplicationForm id={id} initial={form} today={today} />;
}

function ApplicationForm({ id, initial, today }: { id?: string; initial: Form; today: string }) {
  const nav = useNav();
  const toast = useToast();
  const { me, refreshMe } = useAuth();
  const editing = !!id;
  const [f, setF] = useState<Form>(initial);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }));
  const [allStatuses, setAllStatuses] = useState(editing || !QUICK_STATUSES.includes(initial.status));
  const [open, setOpen] = useState<Record<SectionKey, boolean>>(() => ({
    role: editing && !!(initial.roleCategory || initial.jobLevel || initial.employmentType || initial.salaryMinLpa || initial.salaryMaxLpa || initial.experienceMin || initial.experienceMax),
    skills: editing && !!(initial.techStack.length || initial.resumeVersionId || initial.companyWebsite),
    recruiter: editing && !!(initial.recruiterName || initial.recruiterEmail || initial.recruiterLinkedin),
    followup: editing && !!(initial.nextFollowUp || initial.description),
  }));
  const [picker, setPicker] = useState<null | "portal" | "resume" | "role" | "group">(null);
  const [error, setError] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);

  const portals = me?.options.portals ?? [];
  const resumes = me?.options.resumes ?? [];
  // Running experiments only, and the group this application is already in.
  const groups = (me?.options.groups ?? []).filter((g) => g.running || g.id === initial.experimentGroupId);
  const trackRoles = me?.track.roles ?? [];
  const skillLabel = me?.track.skillLabel ?? "Tech stack";
  const submitted = SUBMITTED.includes(f.status);
  const err = (k: string) => fe[k]?.[0];

  const save = async () => {
    setBusy(true);
    setError(null);
    setFe({});
    // Edit: send every field (null clears it; PATCH merges). Add: leave blanks out.
    const none = editing ? null : undefined;
    const t = (v: string) => v.trim() || none;
    const body: Record<string, unknown> = {
      company: f.company.trim(),
      title: f.title.trim(),
      status: f.status,
      dateApplied: submitted ? f.dateApplied ?? today : editing ? f.dateApplied : undefined,
      portalId: f.portalId ?? none,
      resumeVersionId: f.resumeVersionId ?? none,
      location: t(f.location),
      workMode: f.workMode ?? none,
      employmentType: f.employmentType ?? none,
      jobLevel: f.jobLevel ?? none,
      roleCategory: f.roleCategory ?? none,
      salaryMinLpa: t(f.salaryMinLpa),
      salaryMaxLpa: t(f.salaryMaxLpa),
      experienceMin: t(f.experienceMin),
      experienceMax: t(f.experienceMax),
      techStack: f.techStack,
      jobUrl: t(withScheme(f.jobUrl.trim())),
      companyWebsite: t(withScheme(f.companyWebsite.trim())),
      recruiterName: t(f.recruiterName),
      recruiterEmail: t(f.recruiterEmail),
      recruiterLinkedin: t(withScheme(f.recruiterLinkedin.trim())),
      nextFollowUp: f.nextFollowUp ?? none,
      notes: t(f.notes),
      description: t(f.description),
      experimentGroupId: groups.length ? f.experimentGroupId ?? none : undefined,
    };
    try {
      if (editing) await api(`/applications/${id}`, { method: "PATCH", body });
      else await api("/applications", { method: "POST", body });
      if (groups.length) refreshMe().catch(() => {}); // the "so far" counts of each group
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      const name = f.company.trim();
      toast(editing ? "Application updated" : submitted ? `Applied to ${name}. +1 on today's square` : `Saved ${name}`);
      nav.goBack();
    } catch (e) {
      setError(errorMessage(e, "Couldn't save the application."));
      if (e instanceof ApiError && e.fieldErrors) {
        const errs = e.fieldErrors;
        setFe(errs);
        setOpen((o) => {
          const next = { ...o };
          for (const k of Object.keys(errs)) if (FIELD_SECTION[k]) next[FIELD_SECTION[k]] = true;
          return next;
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const roles = trackRoles.filter((r) => !f.title || r.toLowerCase().includes(f.title.toLowerCase())).slice(0, 6);
  const statuses = allStatuses ? STATUSES : STATUSES.filter((s) => QUICK_STATUSES.includes(s.key));
  const portalName = portals.find((p) => p.id === f.portalId)?.name ?? null;
  const resumeName = resumes.find((r) => r.id === f.resumeVersionId)?.name ?? null;
  const group = groups.find((g) => g.id === f.experimentGroupId);
  const roleOptions = [...trackRoles, ...(f.roleCategory && !trackRoles.includes(f.roleCategory) ? [f.roleCategory] : [])];
  const count = (vals: unknown[]) => vals.filter((v) => (Array.isArray(v) ? v.length : !!v)).length;
  const showDate = submitted || (editing && !!f.dateApplied);

  return (
    <>
      <FormScroll>
        {!editing ? <Muted>Company and title are all you need. Everything else is optional.</Muted> : null}
        <Field label="Company *" value={f.company} onChangeText={(v) => set("company", v)} placeholder="e.g. Acme Corp" error={err("company")} autoFocus={!editing} autoCapitalize="words" returnKeyType="next" />
        <View style={{ gap: 8 }}>
          <Field label="Job title *" value={f.title} onChangeText={(v) => set("title", v)} placeholder={trackRoles[0] ?? "Role title"} error={err("title")} autoCapitalize="words" />
          {roles.length && !trackRoles.includes(f.title) ? (
            <View style={st.wrap}>
              {roles.map((r) => <Chip key={r} label={r} onPress={() => set("title", r)} />)}
            </View>
          ) : null}
        </View>

        <View style={{ gap: 8 }}>
          <Muted>Status</Muted>
          <View style={st.wrap}>
            {statuses.map((s) => (
              <Chip key={s.key} label={s.label} color={s.color} active={f.status === s.key} onPress={() => set("status", s.key)} />
            ))}
            {!allStatuses ? <Chip label="More…" onPress={() => setAllStatuses(true)} /> : null}
          </View>
          {err("status") ? <Text style={st.error}>{err("status")}</Text> : null}
        </View>

        {showDate ? (
          <View style={{ gap: 8 }}>
            <Muted>Date applied</Muted>
            <DateStepper value={f.dateApplied ?? today} onChange={(d) => set("dateApplied", d)} today={today} />
            {!submitted ? <View style={st.wrap}><Chip label="Clear date" onPress={() => set("dateApplied", null)} /></View> : null}
            {err("dateApplied") ? <Text style={st.error}>{err("dateApplied")}</Text> : null}
          </View>
        ) : null}

        <SelectRow label="Source / platform" value={portalName} placeholder="Choose a portal" onPress={() => setPicker("portal")} error={err("portalId")} />
        <Field label="Location" value={f.location} onChangeText={(v) => set("location", v)} placeholder="City, or Remote" autoCapitalize="words" error={err("location")} />
        <ChipGroup label="Work mode" options={WORK_MODES} value={f.workMode} onChange={(v) => set("workMode", v)} error={err("workMode")} />
        <Field label="Job link" value={f.jobUrl} onChangeText={(v) => set("jobUrl", v)} placeholder="https://…" autoCapitalize="none" keyboardType="url" autoCorrect={false} error={err("jobUrl")} />
        <Field label="Notes" value={f.notes} onChangeText={(v) => set("notes", v)} placeholder="Referral, salary, anything to remember" multiline error={err("notes")} />
        {groups.length ? (
          <SelectRow label="Experiment group" value={group?.label ?? null} placeholder="Not in an experiment" onPress={() => setPicker("group")} error={err("experimentGroupId")} />
        ) : null}

        <Section
          title="Role & pay"
          sub="Category, level, type, salary, experience"
          filled={count([f.roleCategory, f.jobLevel, f.employmentType, f.salaryMinLpa, f.salaryMaxLpa, f.experienceMin, f.experienceMax])}
          open={open.role}
          onToggle={() => setOpen((o) => ({ ...o, role: !o.role }))}
        >
          <SelectRow label="Role category" value={f.roleCategory} placeholder="Choose a role" onPress={() => setPicker("role")} error={err("roleCategory")} />
          <ChipGroup label="Level" options={JOB_LEVELS} value={f.jobLevel} onChange={(v) => set("jobLevel", v)} error={err("jobLevel")} />
          <ChipGroup label="Employment type" options={EMPLOYMENT_TYPES} value={f.employmentType} onChange={(v) => set("employmentType", v)} error={err("employmentType")} />
          <View style={st.row}>
            <View style={{ flex: 1 }}><Field label="Salary min (LPA)" value={f.salaryMinLpa} onChangeText={(v) => set("salaryMinLpa", v)} keyboardType="decimal-pad" placeholder="12" error={err("salaryMinLpa")} /></View>
            <View style={{ flex: 1 }}><Field label="Salary max (LPA)" value={f.salaryMaxLpa} onChangeText={(v) => set("salaryMaxLpa", v)} keyboardType="decimal-pad" placeholder="18" error={err("salaryMaxLpa")} /></View>
          </View>
          <View style={st.row}>
            <View style={{ flex: 1 }}><Field label="Experience min (yrs)" value={f.experienceMin} onChangeText={(v) => set("experienceMin", v)} keyboardType="decimal-pad" placeholder="2" error={err("experienceMin")} /></View>
            <View style={{ flex: 1 }}><Field label="Experience max (yrs)" value={f.experienceMax} onChangeText={(v) => set("experienceMax", v)} keyboardType="decimal-pad" placeholder="5" error={err("experienceMax")} /></View>
          </View>
        </Section>

        <Section
          title={`${skillLabel}, resume & links`}
          sub="What the role needs and what you sent"
          filled={count([f.techStack, f.resumeVersionId, f.companyWebsite])}
          open={open.skills}
          onToggle={() => setOpen((o) => ({ ...o, skills: !o.skills }))}
        >
          <TagInput label={skillLabel} values={f.techStack} onChange={(v) => set("techStack", v)} suggestions={me?.track.skills ?? []} error={err("techStack")} />
          <SelectRow label="Resume version" value={resumeName} placeholder={resumes.length ? "Choose a resume" : "No resumes yet"} onPress={() => setPicker("resume")} error={err("resumeVersionId")} />
          <Field label="Company website" value={f.companyWebsite} onChangeText={(v) => set("companyWebsite", v)} placeholder="https://…" autoCapitalize="none" keyboardType="url" autoCorrect={false} error={err("companyWebsite")} />
        </Section>

        <Section
          title="Recruiter"
          sub="Who you're talking to"
          filled={count([f.recruiterName, f.recruiterEmail, f.recruiterLinkedin])}
          open={open.recruiter}
          onToggle={() => setOpen((o) => ({ ...o, recruiter: !o.recruiter }))}
        >
          <Field label="Recruiter name" value={f.recruiterName} onChangeText={(v) => set("recruiterName", v)} autoCapitalize="words" error={err("recruiterName")} />
          <Field label="Recruiter email" value={f.recruiterEmail} onChangeText={(v) => set("recruiterEmail", v)} autoCapitalize="none" keyboardType="email-address" autoCorrect={false} error={err("recruiterEmail")} />
          <Field label="Recruiter LinkedIn" value={f.recruiterLinkedin} onChangeText={(v) => set("recruiterLinkedin", v)} placeholder="https://www.linkedin.com/in/…" autoCapitalize="none" keyboardType="url" autoCorrect={false} error={err("recruiterLinkedin")} />
        </Section>

        <Section
          title="Follow-up & description"
          sub="Next follow-up date and the job description"
          filled={count([f.nextFollowUp, f.description])}
          open={open.followup}
          onToggle={() => setOpen((o) => ({ ...o, followup: !o.followup }))}
        >
          <View style={{ gap: 8 }}>
            <Muted>Next follow-up</Muted>
            <View style={st.wrap}>
              <Chip label="None" active={!f.nextFollowUp} onPress={() => set("nextFollowUp", null)} />
              {[3, 7, 14].map((n) => (
                <Chip key={n} label={`In ${n} days`} active={f.nextFollowUp === addDays(today, n)} onPress={() => set("nextFollowUp", addDays(today, n))} />
              ))}
            </View>
            {f.nextFollowUp ? (
              <DateStepper value={f.nextFollowUp} onChange={(d) => set("nextFollowUp", d)} today={today} max={addDays(today, 365)} quick={[]} />
            ) : (
              <Muted style={{ fontSize: 12 }}>
                {submitted && !editing ? "Your default follow-up from Reminders will apply." : "No follow-up set."}
              </Muted>
            )}
            {err("nextFollowUp") ? <Text style={st.error}>{err("nextFollowUp")}</Text> : null}
          </View>
          <Field label="Job description" value={f.description} onChangeText={(v) => set("description", v)} placeholder="Paste the key requirements" multiline error={err("description")} />
        </Section>

        {error ? <ErrorBox message={error} /> : null}
        <Button
          title={editing ? "Save changes" : submitted ? "Add application" : "Save job"}
          icon={editing ? undefined : "plus"}
          onPress={save}
          loading={busy}
          disabled={!f.company.trim() || !f.title.trim()}
        />
        {!editing ? <Muted style={{ textAlign: "center", fontSize: 12 }}>Applications count toward today's heatmap square.</Muted> : null}
      </FormScroll>

      {picker === "portal" ? (
        <PickerSheet
          title="Source / platform"
          options={portals.map((p) => ({ value: p.id, label: p.name }))}
          value={f.portalId}
          searchable={portals.length > 8}
          empty="Add portals from the Portals tab."
          onPick={(v) => { set("portalId", v); setPicker(null); }}
          onClose={() => setPicker(null)}
        />
      ) : null}
      {picker === "resume" ? (
        <PickerSheet
          title="Resume version"
          options={resumes.map((r) => ({ value: r.id, label: r.name }))}
          value={f.resumeVersionId}
          searchable={resumes.length > 8}
          empty="Upload resumes from the Resumes screen."
          onPick={(v) => { set("resumeVersionId", v); setPicker(null); }}
          onClose={() => setPicker(null)}
        />
      ) : null}
      {picker === "group" ? (
        <PickerSheet
          title="Experiment group"
          options={groups.map((g) => ({ value: g.id, label: `${g.label} (${g.assigned} so far)${new Set(groups.map((x) => x.experiment)).size > 1 ? `, ${g.experiment}` : ""}` }))}
          value={f.experimentGroupId}
          searchable={false}
          empty="No experiment is running."
          onPick={(v) => { set("experimentGroupId", v); setPicker(null); }}
          onClose={() => setPicker(null)}
        />
      ) : null}
      {picker === "role" ? (
        <PickerSheet
          title="Role category"
          options={roleOptions.map((r) => ({ value: r, label: r }))}
          value={f.roleCategory}
          searchable={roleOptions.length > 8}
          onPick={(v) => { set("roleCategory", v); setPicker(null); }}
          onClose={() => setPicker(null)}
        />
      ) : null}
    </>
  );
}

/** Collapsible group of optional fields. */
function Section({
  title, sub, filled, open, onToggle, children,
}: { title: string; sub: string; filled: number; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <View style={st.section}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => [st.sectionHead, pressed && { opacity: 0.8 }]}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: C.text, fontWeight: "600", fontSize: 15 }}>{title}</Text>
          <Muted style={{ fontSize: 12 }}>{filled ? `${filled} filled` : sub}</Muted>
        </View>
        <View style={{ transform: [{ rotate: open ? "270deg" : "90deg" }] }}>
          <BrandIcon name="chevron" size={18} color={C.muted} dot="transparent" />
        </View>
      </Pressable>
      {open ? <View style={{ gap: 16, paddingHorizontal: 14, paddingBottom: 16 }}>{children}</View> : null}
    </View>
  );
}

/** A field-styled row that opens a picker sheet. */
function SelectRow({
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

/** Single-choice chips; tapping the active one clears it. */
function ChipGroup({
  label, options, value, onChange, error,
}: { label: string; options: string[]; value: string | null; onChange: (v: string | null) => void; error?: string }) {
  return (
    <View style={{ gap: 8 }}>
      <Muted>{label}</Muted>
      <View style={st.wrap}>
        {options.map((o) => <Chip key={o} label={o} active={value === o} onPress={() => onChange(value === o ? null : o)} />)}
      </View>
      {error ? <Text style={st.error}>{error}</Text> : null}
    </View>
  );
}

/** Comma/Enter separated tags with removable chips and suggestions. */
function TagInput({
  label, values, onChange, suggestions, error,
}: { label: string; values: string[]; onChange: (v: string[]) => void; suggestions: string[]; error?: string }) {
  const [draft, setDraft] = useState("");
  const add = (raw: string) => {
    const next = [...values];
    for (const x of raw.split(",").map((y) => y.trim()).filter(Boolean))
      if (!next.some((v) => v.toLowerCase() === x.toLowerCase())) next.push(x);
    if (next.length !== values.length) onChange(next);
    setDraft("");
  };
  const matches = useMemo(() => {
    const q = draft.trim().toLowerCase();
    return suggestions
      .filter((s) => !values.some((v) => v.toLowerCase() === s.toLowerCase()) && (!q || s.toLowerCase().includes(q)))
      .slice(0, 8);
  }, [draft, suggestions, values]);
  return (
    <View style={{ gap: 8 }}>
      <Field
        label={label}
        value={draft}
        onChangeText={(v) => (v.includes(",") ? add(v) : setDraft(v))}
        onSubmitEditing={() => add(draft)}
        onBlur={() => { if (draft.trim()) add(draft); }}
        submitBehavior="submit"
        returnKeyType="done"
        placeholder={values.length ? "Add another" : `${suggestions.slice(0, 3).join(", ")}…`}
        autoCorrect={false}
        error={error}
        hint="Separate with commas. Tap a tag to remove it."
      />
      {values.length ? (
        <View style={st.wrap}>
          {values.map((t) => (
            <Pressable
              key={t}
              onPress={() => onChange(values.filter((x) => x !== t))}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${t}`}
              style={({ pressed }) => [st.tag, pressed && { backgroundColor: "rgba(255,90,95,0.2)" }]}
            >
              <Text style={{ color: C.text, fontSize: 13 }}>{t}</Text>
              <Text style={{ color: C.muted, fontSize: 13 }}>×</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {matches.length ? (
        <View style={st.wrap}>
          {matches.map((s) => <Chip key={s} label={`+ ${s}`} onPress={() => add(s)} />)}
        </View>
      ) : null}
    </View>
  );
}

/** Bottom-sheet list picker with an optional search box and a "None" option. */
function PickerSheet({
  title, options, value, onPick, onClose, searchable, empty,
}: {
  title: string; options: { value: string; label: string }[]; value: string | null; onPick: (v: string | null) => void;
  onClose: () => void; searchable?: boolean; empty?: string;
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
        <Pressable onPress={() => onPick(null)} style={({ pressed }) => [st.option, pressed && { backgroundColor: C.surface }]}>
          <Text style={{ color: C.muted, flex: 1, fontSize: 15 }}>None</Text>
          {!value ? <Text style={{ color: C.primary, fontWeight: "700" }}>✓</Text> : null}
        </Pressable>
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
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  row: { flexDirection: "row", gap: 10 },
  error: { color: C.danger, fontSize: 12 },
  label: { color: C.muted, fontSize: 12, fontWeight: "500" },
  section: { borderColor: C.border, borderWidth: 1, borderRadius: 16 },
  sectionHead: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  select: {
    minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: C.inputBorder, paddingHorizontal: 14,
    backgroundColor: C.surface, flexDirection: "row", alignItems: "center", gap: 8,
  },
  tag: {
    flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: C.surface2, borderRadius: 8,
    paddingHorizontal: 10, paddingVertical: 6,
  },
  option: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14, paddingHorizontal: 8, borderRadius: 10 },
}));
