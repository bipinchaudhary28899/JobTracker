// Analytics: the web app's Analytics page (src/components/analytics-charts.tsx) on a phone.
// Same numbers and insights; charts are drawn with react-native-svg.
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useEffect, useMemo, useRef, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View, type ScrollViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from "react-native-svg";
import { api, errorMessage } from "../api";
import { PlatformReportCards, ShortlistReportCard, type PlatformReport, type ShortlistReport } from "../components/AnalyticsReports";
import { BrandIcon } from "../components/BrandIcon";
import { ConversionReportCard, type ConversionReport } from "../components/ConversionReport";
import { ExperimentsCard, type ExperimentsReport } from "../components/Experiments";
import { RejectionReportCard, type RejectionReport } from "../components/RejectionReport";
import { Text } from "../components/Typography";
import { Button, Card, Chip, ErrorState, Loading, Muted, Sheet, useToast } from "../components/ui";
import { C, F, STATUSES, fmtDate, roundLabel, themed } from "../theme";
import { useLoad } from "../useLoad";
import { JtLoader } from "../components/JtLoader";

// ---- Types (GET /analytics)
type AppRow = {
  company: string; title: string; role_category: string | null; salary_max_lpa: number | null; salary_min_lpa: number | null;
  tech_stack: string[]; callback: boolean; interviewed: boolean; responded: boolean; offered: boolean; portal: string | null;
};
type TrendRow = { bucket: string; applications: number; responses: number; interviews: number };
type RoundStat = { round_type: string; total: number; passed: number; failed: number; pending: number; avg_difficulty: number | null };
type Goals = { applications: number; portals: number; recruiter: number; assessments: number; prep: number };
type Unlocked = {
  locked: false; range: string; by: string; from: string; today: string; track: string;
  trend: TrendRow[]; funnel: Record<string, number>; statuses: { status: string; n: number }[]; apps: AppRow[];
  roundStats: RoundStat[]; topics: { topic: string; n: number }[];
  week: { start: string; current: Record<string, number>; previous: Record<string, number> }; goals: Goals;
  /** Missing on servers from before these reports. */
  shortlist?: ShortlistReport; rejections?: RejectionReport; platforms?: PlatformReport;
  conversion?: ConversionReport; experiments?: ExperimentsReport;
};
type Locked = { locked: true; access: { plan: string; requested: boolean } };
type Loaded = { a: Unlocked | Locked; discovered: Record<string, number> };

// ---- Same constants and helpers as the web page
const RANGES: { key: string; label: string }[] = [
  { key: "30d", label: "30 days" }, { key: "90d", label: "90 days" }, { key: "6m", label: "6 months" },
  { key: "1y", label: "1 year" }, { key: "all", label: "All time" },
];
const BYS = ["day", "week", "month"] as const;
const CHART = { applications: "#2BFF88", responses: "#5AA9FF", interviews: "#FFB020" }; // web dark --chart-1..3

const TRACK_LABELS: Record<string, { core: string; skill: string }> = {
  software: { core: "Technical interview", skill: "Tech stack" },
  data: { core: "Technical / case round", skill: "Tools & skills" },
  design: { core: "Portfolio / design round", skill: "Tools & skills" },
  product: { core: "Product / case round", skill: "Skills" },
  marketing: { core: "Functional round", skill: "Skills" },
  sales: { core: "Functional round", skill: "Skills" },
  finance: { core: "Technical / case round", skill: "Skills" },
  operations: { core: "Functional round", skill: "Skills" },
  general: { core: "Main interview", skill: "Skills" },
};
const ROUND_SHORT: Record<string, string> = {
  recruiter_screen: "Screen", online_assessment: "OA", take_home: "Take-home", dsa: "DSA", machine_coding: "Machine coding",
  lld: "LLD", hld: "HLD", technical: "Technical", skills_interview: "Skills", case_study: "Case", portfolio_review: "Portfolio",
  presentation: "Presentation", panel: "Panel", hiring_manager: "HM", hr: "HR",
};

const pctNum = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const pct = (a: number, b: number) => (b ? `${pctNum(a, b)}%` : "—");
const num = (n: number) => Number(n).toLocaleString("en-IN");

type Grouped = { label: string; n: number; callbacks: number; interviews: number; responses: number; offers: number };
function group(apps: AppRow[], key: (a: AppRow) => string | string[] | null): Grouped[] {
  const m = new Map<string, Omit<Grouped, "label">>();
  for (const a of apps) {
    const keys = key(a);
    for (const k of Array.isArray(keys) ? keys : keys ? [keys] : []) {
      const g = m.get(k) ?? { n: 0, callbacks: 0, interviews: 0, responses: 0, offers: 0 };
      g.n++;
      if (a.callback) g.callbacks++;
      if (a.interviewed) g.interviews++;
      if (a.responded) g.responses++;
      if (a.offered) g.offers++;
      m.set(k, g);
    }
  }
  return [...m.entries()].map(([label, g]) => ({ label, ...g })).sort((x, y) => y.n - x.n);
}

function roleGroup(track: string, category: string | null, title: string): string {
  if (track !== "software") return category || "Uncategorised";
  const s = `${category ?? ""} ${title}`.toLowerCase();
  if (/full.?stack|mern|mean/.test(s)) return "Full Stack";
  if (/front.?end|react|ui engineer/.test(s)) return "Frontend";
  if (/back.?end|node|java|python|golang|platform/.test(s)) return "Backend";
  if (/data|ml|machine learning|\bai\b/.test(s)) return "Data / AI";
  if (/devops|cloud|sre/.test(s)) return "DevOps / Cloud";
  if (/mobile|android|ios/.test(s)) return "Mobile";
  return "General SDE";
}

function salaryBand(a: AppRow) {
  const v = a.salary_max_lpa ?? a.salary_min_lpa;
  if (v == null) return "Not disclosed";
  if (v < 15) return "Under 15 LPA";
  if (v < 25) return "15–25 LPA";
  if (v < 40) return "25–40 LPA";
  return "40+ LPA";
}
const BAND_ORDER = ["Under 15 LPA", "15–25 LPA", "25–40 LPA", "40+ LPA", "Not disclosed"];

const WEEK_ROWS: { key: string; label: string; goal?: keyof Goals }[] = [
  { key: "applications", label: "Quality applications", goal: "applications" },
  { key: "portals", label: "Portals explored", goal: "portals" },
  { key: "recruiter", label: "Recruiter interactions", goal: "recruiter" },
  { key: "assessments", label: "Assessments", goal: "assessments" },
  { key: "prep", label: "Interview prep sessions", goal: "prep" },
  { key: "jobs_found", label: "Jobs discovered" },
  { key: "interviews", label: "Interviews completed" },
  { key: "profile", label: "Resume / profile updates" },
];

// ---- CSV (same cells as the web export: formula guard, BOM, CRLF)
type CsvValue = string | number | null | undefined;
const csvCell = (v: CsvValue) => {
  if (v === null || v === undefined) return "";
  let s = String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const toCsv = (rows: CsvValue[][]) => "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
type ExportSection = { key: string; title: string; header: string[]; rows: CsvValue[][] };

// ---- Screen
export function AnalyticsScreen() {
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [range, setRange] = useState("6m");
  const [by, setBy] = useState<string | null>(null); // null = the server's default for the range
  const [switching, setSwitching] = useState(false);
  const [requested, setRequested] = useState(false);
  const [requesting, setRequesting] = useState(false);

  const { data, error, reload, refreshing, onRefresh } = useLoad<Loaded>(async () => {
    const a = await api<Unlocked | Locked>(`/analytics?range=${range}${by ? `&by=${by}` : ""}`);
    if (a.locked) return { a, discovered: {} };
    // "Jobs found" per platform comes from the portals list, like the web page.
    const p = await api<{ portals: { name: string; jobs_discovered: number }[] }>("/portals").catch(() => null);
    return { a, discovered: Object.fromEntries((p?.portals ?? []).map((x) => [x.name, x.jobs_discovered])) };
  }, "Couldn't load your analytics.");

  // Reload when the range or granularity changes (the first load happens on focus).
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    setSwitching(true);
    reload().finally(() => setSwitching(false));
  }, [range, by, reload]);

  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />;

  const requestPremium = async () => {
    setRequesting(true);
    try {
      await api("/plan", { method: "POST", body: { feature: "analytics" } });
      setRequested(true);
      toast("Premium requested");
    } catch (e) {
      toast(errorMessage(e, "Couldn't send the request. Try again."), "error");
    } finally {
      setRequesting(false);
    }
  };

  const refresh = <RefreshControl refreshing={refreshing} tintColor={C.primary} colors={[C.primaryText]} progressBackgroundColor={C.primary} onRefresh={onRefresh} />;

  if (data.a.locked) {
    const done = requested || data.a.access.requested;
    return (
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: insets.bottom + 32 }} refreshControl={refresh}>
        <Card style={{ gap: 12, alignItems: "center", paddingVertical: 24 }}>
          <View style={st.lockIcon}><BrandIcon name="stats" size={24} color={C.primary} dot="transparent" /></View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <BrandIcon name="lock" size={16} color={C.text} dot="transparent" />
            <Text style={{ color: C.text, fontSize: 17, fontWeight: "700" }}>Analytics is a Premium feature</Text>
          </View>
          <Muted style={{ textAlign: "center", lineHeight: 19 }}>
            Charts, funnels and response rates on the Analytics page. Your data stays yours either way: you can still view, export and delete everything.
          </Muted>
          {done ? (
            <Muted style={{ color: C.primary, textAlign: "center" }}>Requested. You'll get Premium as soon as it's approved.</Muted>
          ) : (
            <Button title="Request Premium" icon="star" loading={requesting} onPress={requestPremium} style={{ alignSelf: "stretch" }} />
          )}
        </Card>
      </ScrollView>
    );
  }

  return (
    <Charts
      p={data.a}
      discovered={data.discovered}
      range={range}
      onRange={(r) => { setRange(r); setBy(null); }}
      onBy={setBy}
      switching={switching}
      reload={reload}
      refresh={refresh}
      bottom={insets.bottom + 32}
    />
  );
}

function Charts({
  p, discovered, range, onRange, onBy, switching, reload, refresh, bottom,
}: {
  p: Unlocked; discovered: Record<string, number>; range: string; onRange: (r: string) => void; onBy: (b: string) => void;
  switching: boolean; reload: () => Promise<void>; refresh: React.ReactElement<React.ComponentProps<typeof RefreshControl>>; bottom: number;
}) {
  const toast = useToast();
  const { funnel } = p;
  const labels = TRACK_LABELS[p.track] ?? TRACK_LABELS.general;
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);

  const platforms = useMemo(() => group(p.apps, (a) => a.portal ?? "Unknown source"), [p.apps]);
  const companies = useMemo(
    () => group(p.apps, (a) => a.company).filter((c) => c.responses > 0)
      .sort((x, y) => y.responses - x.responses || pctNum(y.responses, y.n) - pctNum(x.responses, x.n)).slice(0, 8),
    [p.apps],
  );
  const families = useMemo(() => group(p.apps, (a) => roleGroup(p.track, a.role_category, a.title)), [p.apps, p.track]);
  const bands = useMemo(() => group(p.apps, salaryBand).sort((x, y) => BAND_ORDER.indexOf(x.label) - BAND_ORDER.indexOf(y.label)), [p.apps]);
  const stacks = useMemo(() => group(p.apps, (a) => a.tech_stack).slice(0, 12), [p.apps]);

  const bestPlatform = [...platforms].filter((x) => x.n >= 3)
    .sort((x, y) => y.interviews - x.interviews || pctNum(y.interviews, y.n) - pctNum(x.interviews, x.n))[0];
  const bestRole = [...families].filter((f) => f.n >= 3).sort((x, y) => pctNum(y.callbacks, y.n) - pctNum(x.callbacks, x.n))[0];
  const backend = families.find((f) => f.label === "Backend");
  const fullstack = families.find((f) => f.label === "Full Stack");

  const steps = [
    { key: "tracked", label: "Tracked" },
    { key: "applied", label: "Applied" },
    { key: "contacted", label: "Recruiter contact" },
    { key: "assessment", label: "Assessment" },
    { key: "interview", label: "Interview" },
    { key: "technical", label: labels.core },
    { key: "offer", label: "Offer" },
  ];
  const rangeLabel = RANGES.find((r) => r.key === p.range)?.label ?? p.range;
  const fmtBucket = (b: string) =>
    new Date(b + "T00:00:00Z").toLocaleDateString(
      "en-US",
      p.by === "month" ? { month: "short", year: "2-digit", timeZone: "UTC" } : { month: "short", day: "numeric", timeZone: "UTC" },
    );

  const rates = [
    { label: "Response rate", value: pct(funnel.responded, funnel.response_base), hint: "Any recruiter response ÷ submitted (excl. withdrawn)" },
    { label: "Assessment rate", value: pct(funnel.assessment, funnel.applied), hint: "Reached an online test or assignment ÷ submitted" },
    { label: `${labels.core} rate`, value: pct(funnel.technical, funnel.applied), hint: "Reached a core interview round ÷ submitted" },
    { label: "Interview → offer", value: pct(funnel.offer, funnel.interview), hint: "Offers ÷ applications that reached an interview" },
  ];
  const sections: ExportSection[] = [
    {
      key: "kpis", title: "KPIs", header: ["Metric", "Value", "Definition"],
      rows: [...rates.map((k) => [k.label, k.value, k.hint]), ["Offers", String(funnel.offer), `from ${funnel.applied} applications`]],
    },
    {
      key: "funnel", title: "Funnel", header: ["Stage", "Applications", "% of applied"],
      rows: steps.map((s) => [s.label, funnel[s.key] ?? 0, s.key === "tracked" ? "" : pct(funnel[s.key] ?? 0, funnel.applied)]),
    },
    {
      key: "trend", title: `Trend (by ${p.by})`, header: ["Period start", "Applications", "Got a response", "Reached interview"],
      rows: p.trend.map((t) => [t.bucket, t.applications, t.responses, t.interviews]),
    },
    {
      key: "platforms", title: "Platform performance",
      header: ["Platform", "Jobs found (all time)", "Applied", "Callbacks", "Interviews", "Offers", "Callback rate", "Interview rate"],
      rows: platforms.map((x) => [x.label, discovered[x.label] ?? "", x.n, x.callbacks, x.interviews, x.offers, pct(x.callbacks, x.n), pct(x.interviews, x.n)]),
    },
  ];

  const exportCsv = async (which: ExportSection | null) => {
    setExporting(which?.key ?? "all");
    try {
      const stamp = `${p.from}-to-${p.today}`;
      let rows: CsvValue[][];
      let name: string;
      if (which) {
        rows = [which.header, ...which.rows];
        name = `jobtracker-analytics-${which.key}-${stamp}.csv`;
      } else {
        rows = [["JobTracker analytics", rangeLabel, `Applications submitted ${p.from} to ${p.today}`]];
        for (const s of sections) rows.push([], [s.title], s.header, ...s.rows);
        name = `jobtracker-analytics-${stamp}.csv`;
      }
      const file = new File(Paths.cache, name);
      if (file.exists) file.delete();
      file.create();
      await file.write(toCsv(rows));
      setExportOpen(false);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, { mimeType: "text/csv", dialogTitle: "Export analytics", UTI: "public.comma-separated-values-text" });
      } else {
        toast("Saved the export, but sharing isn't available on this device.", "info");
      }
    } catch (e) {
      toast(errorMessage(e, "Couldn't export right now. Try again."), "error");
    } finally {
      setExporting(null);
    }
  };

  const statusTotal = p.statuses.reduce((n, s) => n + s.n, 0);
  const donut = STATUSES.map((s) => ({ key: s.key, label: s.label, color: s.color, value: p.statuses.find((x) => x.status === s.key)?.n ?? 0 })).filter((d) => d.value);
  const weekHit = WEEK_ROWS.filter((r) => r.goal && (p.week.current[r.key] ?? 0) >= p.goals[r.goal]).length;
  const weekGoals = WEEK_ROWS.filter((r) => r.goal).length;

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: bottom }} refreshControl={refresh}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Muted style={{ flex: 1 }}>Applications submitted since {fmtDate(p.from, true)}.</Muted>
        {switching ? <JtLoader size={22} /> : null}
        <Button title="Export" icon="download" variant="outline" small onPress={() => setExportOpen(true)} />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }} style={{ marginHorizontal: -16, flexGrow: 0 }}>
        {RANGES.map((r) => <Chip key={r.key} label={r.label} active={range === r.key} onPress={() => range !== r.key && onRange(r.key)} />)}
      </ScrollView>

      {/* Headline numbers */}
      <View style={st.tileRow}>
        <Stat label="Applied" value={num(funnel.applied)} hint={`of ${num(funnel.tracked)} tracked`} />
        <Stat label="Interviews" value={num(funnel.interview)} hint={`${pct(funnel.interview, funnel.applied)} of applied`} />
        <Stat label="Offers" value={num(funnel.offer)} hint={`from ${num(funnel.applied)} apps`} accent={funnel.offer > 0} />
      </View>
      {[rates.slice(0, 2), rates.slice(2, 4)].map((row, i) => (
        <View key={i} style={[st.tileRow, { marginTop: -6 }]}>
          {row.map((k) => <Stat key={k.label} label={k.label} value={k.value} hint={k.hint} big />)}
        </View>
      ))}

      {/* What brings callbacks, and what is holding the search back */}
      {p.conversion ? <ConversionReportCard report={p.conversion} /> : null}
      {p.experiments ? <ExperimentsCard report={p.experiments} onChanged={reload} /> : null}
      {p.shortlist ? <ShortlistReportCard report={p.shortlist} /> : null}
      {p.rejections ? <RejectionReportCard report={p.rejections} /> : null}
      {p.platforms ? <PlatformReportCards report={p.platforms} onSaved={reload} /> : null}

      {/* Trend */}
      <Section title="Application trend" subtitle="Applications per period, and how many got a response or reached an interview">
        <View style={{ flexDirection: "row", gap: 8 }}>
          {BYS.map((b) => <Chip key={b} label={b[0].toUpperCase() + b.slice(1)} active={p.by === b} onPress={() => p.by !== b && onBy(b)} />)}
        </View>
        {p.trend.some((t) => t.applications || t.responses || t.interviews) ? (
          <ColumnChart
            key={`${p.range}-${p.by}`}
            buckets={p.trend.map((t) => t.bucket)}
            fmt={fmtBucket}
            detailPrefix={p.by === "week" ? "Week of " : ""}
            series={[
              { label: "Applications", color: CHART.applications, values: p.trend.map((t) => t.applications) },
              { label: "Got a response", color: CHART.responses, values: p.trend.map((t) => t.responses) },
              { label: "Reached interview", color: CHART.interviews, values: p.trend.map((t) => t.interviews) },
            ]}
          />
        ) : (
          <Muted>No applications submitted in this period.</Muted>
        )}
      </Section>

      {/* Funnel */}
      <Section title="Application funnel" subtitle="Applications that ever reached each stage">
        <Funnel steps={steps} funnel={funnel} />
        <Muted style={{ fontSize: 12 }}>
          Applied is a share of tracked jobs; later stages are a share of applications submitted. "Step" is the share of the stage before.
        </Muted>
      </Section>

      {/* Status distribution */}
      <Section title="Status distribution">
        {donut.length ? <Donut rows={donut} total={statusTotal} /> : <Muted>Not enough data yet.</Muted>}
      </Section>

      {/* Answers */}
      <View style={{ gap: 10 }}>
        <Text style={st.groupTitle}>Your questions, answered</Text>
        <Answer
          q="Which platform gives me the most interview calls?"
          a={bestPlatform ? bestPlatform.label : "Not enough data"}
          d={bestPlatform ? `${bestPlatform.interviews} interviews from ${bestPlatform.n} applications (${pct(bestPlatform.interviews, bestPlatform.n)})` : "Needs 3+ applications on one platform"}
        />
        {p.track === "software" && backend && fullstack ? (
          <Answer
            q="Are backend roles getting more responses than full stack?"
            a={pctNum(backend.callbacks, backend.n) >= pctNum(fullstack.callbacks, fullstack.n) ? "Yes, backend leads" : "No, full stack leads"}
            d={`Backend ${pct(backend.callbacks, backend.n)} callbacks (${backend.n} apps) vs full stack ${pct(fullstack.callbacks, fullstack.n)} (${fullstack.n})`}
          />
        ) : (
          <Answer
            q="Which role category gets the most callbacks?"
            a={bestRole ? bestRole.label : "Not enough data"}
            d={bestRole ? `${pct(bestRole.callbacks, bestRole.n)} callback rate across ${bestRole.n} applications` : "Set role categories on 3+ applications to compare"}
          />
        )}
        <Answer
          q="What share of applications lead to an assessment?"
          a={pct(funnel.assessment, funnel.applied)}
          d={`${funnel.assessment} reached an assessment · ${funnel.technical} reached a ${labels.core.toLowerCase()}`}
        />
      </View>

      {/* Platforms */}
      <Section title="Platform performance" subtitle="Callbacks and interviews by where you applied">
        {platforms.length ? <Platforms rows={platforms} discovered={discovered} /> : <Muted>Not enough data yet.</Muted>}
      </Section>

      <Section title="Role category" subtitle="Callback and interview rate by role">
        <RateList rows={families.map((f) => ({ label: f.label, n: f.n, hits: f.callbacks, extra: `${pct(f.interviews, f.n)} interview` }))} />
      </Section>
      <Section title="Salary range vs interviews" subtitle="Which bands turn into interviews">
        <RateList rows={bands.map((b) => ({ label: b.label, n: b.n, hits: b.interviews, unit: "interview" }))} />
      </Section>
      <Section title="Most responsive companies" subtitle="Companies that replied, rejections included">
        <RateList rows={companies.map((c) => ({ label: c.label, n: c.n, hits: c.responses, unit: "responded" }))} />
      </Section>
      <Section title={`${labels.skill} demand`} subtitle="What you applied for most, with callback rate">
        <RateList rows={stacks.map((s) => ({ label: s.label, n: s.n, hits: s.callbacks }))} />
      </Section>

      {/* Rounds */}
      <Section title="Interview rounds" subtitle="Pass rate by round type">
        {p.roundStats.length === 0 ? (
          <Muted>Log interview rounds from an application's detail screen to see pass rates.</Muted>
        ) : (
          <Rounds rows={p.roundStats} />
        )}
      </Section>

      <Section title="Topics tested" subtitle="What interviewers keep asking you">
        {p.topics.length === 0 ? (
          <Muted>Add topics to interview rounds to see patterns.</Muted>
        ) : (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {p.topics.map((t) => (
              <View key={t.topic} style={st.topic}>
                <Text style={{ color: C.text, fontSize: Math.min(15, 11 + t.n) }}>
                  {t.topic} <Text style={{ color: C.muted, fontSize: Math.min(15, 11 + t.n) }}>{t.n}</Text>
                </Text>
              </View>
            ))}
          </View>
        )}
      </Section>

      {/* This week vs last week, against goals */}
      <Card style={{ gap: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
          <Text style={st.cardTitle}>This week</Text>
          <Muted style={{ fontSize: 12 }}>{weekHit}/{weekGoals} goals hit · from {fmtDate(p.week.start)}</Muted>
        </View>
        {WEEK_ROWS.map((r) => {
          const v = p.week.current[r.key] ?? 0;
          const prev = p.week.previous[r.key] ?? 0;
          const goal = r.goal ? p.goals[r.goal] : null;
          const fill = goal ? Math.min(100, Math.round((v / goal) * 100)) : null;
          const diff = v - prev;
          return (
            <View key={r.key} style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Muted style={{ flex: 1, fontSize: 14 }}>{r.label}</Muted>
                {diff !== 0 ? (
                  <Text
                    style={[st.tab, { fontSize: 12, color: diff > 0 ? "#34D399" : C.muted }]}
                    accessibilityLabel={`${Math.abs(diff)} ${diff > 0 ? "more" : "fewer"} than last week`}
                  >
                    {diff > 0 ? "↑" : "↓"}{Math.abs(diff)}
                  </Text>
                ) : null}
                <Text style={[st.tab, { fontSize: 14, color: goal && v >= goal ? C.primary : C.text }]}>
                  {v}{goal ? <Text style={[st.tab, { color: C.muted, fontSize: 14 }]}> / {goal}</Text> : null}
                </Text>
              </View>
              {fill !== null ? (
                <View style={st.track}>
                  <View style={[st.fill, { width: `${fill}%`, backgroundColor: fill >= 100 ? C.primary : "rgba(43,255,136,0.6)" }]} />
                </View>
              ) : null}
            </View>
          );
        })}
        <Muted style={{ fontSize: 12 }}>Arrows compare with last week. Goals are set in Settings.</Muted>
      </Card>

      {p.by === "day" && p.trend.length > 0 ? (
        <Section title="Daily responses" subtitle="Responses received from applications submitted each day">
          <ColumnChart
            key={`line-${p.range}`}
            mode="line"
            height={120}
            buckets={p.trend.map((t) => t.bucket)}
            fmt={fmtBucket}
            detailPrefix=""
            series={[{ label: "Responses", color: CHART.responses, values: p.trend.map((t) => t.responses) }]}
          />
        </Section>
      ) : null}

      <Sheet visible={exportOpen} onClose={() => setExportOpen(false)} title="Export CSV">
        <Muted style={{ marginBottom: 12 }}>{rangeLabel} · applications submitted {fmtDate(p.from, true)} to {fmtDate(p.today, true)}</Muted>
        <View style={{ gap: 10 }}>
          <Button title="Everything (one file)" icon="download" loading={exporting === "all"} disabled={!!exporting} onPress={() => exportCsv(null)} />
          {sections.map((s) => (
            <Button key={s.key} title={s.title} variant="outline" loading={exporting === s.key} disabled={!!exporting} onPress={() => exportCsv(s)} />
          ))}
        </View>
      </Sheet>
    </ScrollView>
  );
}

// ---- Pieces

function Section({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <Card style={{ gap: 12 }}>
      <View style={{ gap: 2 }}>
        <Text style={st.cardTitle} accessibilityRole="header">{title}</Text>
        {subtitle ? <Muted>{subtitle}</Muted> : null}
      </View>
      {children}
    </Card>
  );
}

function Stat({ label, value, hint, big, accent }: { label: string; value: string; hint: string; big?: boolean; accent?: boolean }) {
  return (
    <Card style={{ flex: 1, padding: 12, gap: 4 }}>
      <Text style={{ color: C.muted, fontSize: 12, fontWeight: "500", lineHeight: 16, minHeight: big ? 32 : undefined }} numberOfLines={2}>{label}</Text>
      <Text style={[st.tab, { color: accent ? C.primary : C.text, fontSize: 22, fontWeight: "700" }]}>{value}</Text>
      <Text style={{ color: C.faint, fontSize: 11, lineHeight: 14, minHeight: big ? 42 : 28 }} numberOfLines={3}>{hint}</Text>
    </Card>
  );
}

function Answer({ q, a, d }: { q: string; a: string; d: string }) {
  return (
    <Card style={{ gap: 4 }}>
      <Muted style={{ fontSize: 12 }}>{q}</Muted>
      <Text style={{ color: C.text, fontSize: 16, fontWeight: "700" }}>{a}</Text>
      <Muted style={{ fontSize: 12 }}>{d}</Muted>
    </Card>
  );
}

function Funnel({ steps, funnel }: { steps: { key: string; label: string }[]; funnel: Record<string, number> }) {
  const top = Math.max(funnel.tracked ?? 0, funnel.applied ?? 0, 1);
  return (
    <View style={{ gap: 10 }}>
      {steps.map((s, i) => {
        const v = funnel[s.key] ?? 0;
        const base = i === 0 ? null : i === 1 ? funnel.tracked ?? 0 : funnel.applied ?? 0;
        const prev = i > 1 ? funnel[steps[i - 1].key] ?? 0 : null;
        const w = Math.max((v / top) * 100, v ? 2 : 0);
        return (
          <View key={s.key} style={{ gap: 4 }} accessible accessibilityLabel={`${s.label}: ${v}${base !== null ? `, ${pct(v, base)}` : ""}`}>
            <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
              <Text style={{ color: C.muted, fontSize: 13, flex: 1 }} numberOfLines={1}>{s.label}</Text>
              {prev !== null ? <Text style={[st.tab, { color: C.faint, fontSize: 11 }]}>step {pct(v, prev)}</Text> : null}
              <Text style={[st.tab, { color: C.text, fontSize: 12, width: 48, textAlign: "right" }]}>{base !== null ? pct(v, base) : ""}</Text>
            </View>
            <View style={st.funnelTrack}>
              <View style={[st.funnelFill, { width: `${w}%` }]} />
              <Text style={[st.tab, st.funnelCount]}>{num(v)}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

function RateBar({ value, color = C.primary }: { value: number; color?: string }) {
  return (
    <View style={st.track}>
      <View style={[st.fill, { width: `${Math.min(Math.max(value, 0), 100)}%`, backgroundColor: color }]} />
    </View>
  );
}

function RateList({ rows }: { rows: { label: string; n: number; hits: number; extra?: string; unit?: string }[] }) {
  if (!rows.length) return <Muted>Not enough data yet.</Muted>;
  return (
    <View style={{ gap: 12 }}>
      {rows.map((r) => {
        const rate = r.n ? (r.hits / r.n) * 100 : 0;
        return (
          <View key={r.label} style={{ gap: 5 }}>
            <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
              <Text style={{ color: C.text, fontSize: 14, flex: 1 }} numberOfLines={1}>{r.label}</Text>
              <Text style={[st.tab, { color: C.muted, fontSize: 12 }]}>
                <Text style={[st.tab, { color: C.text, fontSize: 12, fontWeight: "600" }]}>{Math.round(rate)}%</Text> {r.unit ?? "callback"} · {r.n} apps
                {r.extra ? ` · ${r.extra}` : ""}
              </Text>
            </View>
            <RateBar value={rate} />
          </View>
        );
      })}
    </View>
  );
}

/** Platform table: one row per platform, numbers in aligned columns, callback rate bar under the name. */
function Platforms({ rows, discovered }: { rows: Grouped[]; discovered: Record<string, number> }) {
  const cols = [
    { key: "n", label: "Applied" }, { key: "callbacks", label: "Calls" }, { key: "interviews", label: "Interv." }, { key: "offers", label: "Offers" },
  ] as const;
  return (
    <View>
      <View style={[st.tRow, { paddingTop: 0 }]}>
        <Text style={[st.th, { flex: 1 }]}>Platform · callback rate</Text>
        {cols.map((c) => <Text key={c.key} style={[st.th, st.tCell]}>{c.label}</Text>)}
      </View>
      {rows.map((x, i) => {
        const rate = pctNum(x.callbacks, x.n);
        return (
          <View key={x.label} style={[st.tRow, i === rows.length - 1 && { borderBottomWidth: 0 }]}>
            <View style={{ flex: 1, gap: 4, paddingRight: 8 }}>
              <Text style={{ color: C.text, fontSize: 14, fontWeight: "600" }} numberOfLines={1}>{x.label}</Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <View style={{ flex: 1, maxWidth: 80 }}><RateBar value={rate} /></View>
                <Text style={[st.tab, { color: C.muted, fontSize: 11 }]}>{rate}%</Text>
              </View>
              <Text style={[st.tab, { color: C.faint, fontSize: 11 }]} numberOfLines={2}>
                {discovered[x.label] !== undefined ? `${num(discovered[x.label])} jobs found (all time) · ` : ""}{pct(x.interviews, x.n)} interview rate
              </Text>
            </View>
            {cols.map((c) => <Text key={c.key} style={[st.tab, st.tCell, { color: C.text, fontSize: 14 }]}>{num(x[c.key])}</Text>)}
          </View>
        );
      })}
    </View>
  );
}

const PASS = "#10B981";
const FAIL = "#F43F5E";
const PENDING = "#F59E0B";

function Rounds({ rows }: { rows: RoundStat[] }) {
  return (
    <View style={{ gap: 12 }}>
      {[...rows].sort((a, b) => b.total - a.total).map((r) => {
        const decided = r.passed + r.failed;
        const w = (n: number) => `${r.total ? (n / r.total) * 100 : 0}%` as const;
        return (
          <View key={r.round_type} style={{ gap: 5 }}>
            <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
              <Text style={{ color: C.text, fontSize: 14, flex: 1 }} numberOfLines={1}>{ROUND_SHORT[r.round_type] ?? roundLabel(r.round_type)}</Text>
              <Text style={[st.tab, { color: C.muted, fontSize: 12 }]}>
                {decided ? `${pct(r.passed, decided)} pass` : "pending"} · {r.total} round{r.total > 1 ? "s" : ""}
                {r.avg_difficulty ? ` · ★${r.avg_difficulty}` : ""}
              </Text>
            </View>
            <View style={[st.track, { flexDirection: "row" }]}>
              <View style={{ width: w(r.passed), backgroundColor: PASS }} />
              <View style={{ width: w(r.failed), backgroundColor: FAIL }} />
              <View style={{ width: w(r.pending), backgroundColor: PENDING, opacity: 0.6 }} />
            </View>
          </View>
        );
      })}
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
        <Legend color={PASS} label="passed" />
        <Legend color={FAIL} label="not cleared" />
        <Legend color={PENDING} label="pending" />
      </View>
      <Muted style={{ fontSize: 12, marginTop: -6 }}>Pass rate counts decided rounds only. ★ is average difficulty (1–5).</Muted>
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
      <Text style={{ color: C.muted, fontSize: 11 }}>{label}</Text>
    </View>
  );
}

function Donut({ rows, total }: { rows: { key: string; label: string; color: string; value: number }[]; total: number }) {
  const size = 150;
  const stroke = 22;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const gap = rows.length > 1 ? 2 : 0;
  const arcs = rows.reduce<{ key: string; color: string; len: number; offset: number }[]>((acc, d) => {
    const prev = acc[acc.length - 1];
    acc.push({ key: d.key, color: d.color, len: (d.value / Math.max(total, 1)) * circ, offset: prev ? prev.offset + prev.len : 0 });
    return acc;
  }, []);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
      <View style={{ width: size, height: size }}>
        <Svg width={size} height={size}>
          <G rotation={-90} origin={`${size / 2}, ${size / 2}`}>
            {arcs.map((a) => (
              <Circle
                key={a.key} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={a.color} strokeWidth={stroke}
                strokeDasharray={`${Math.max(a.len - gap, 0.5)} ${circ}`} strokeDashoffset={-a.offset}
              />
            ))}
          </G>
        </Svg>
        <View style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]} pointerEvents="none">
          <Text style={[st.tab, { color: C.text, fontSize: 22, fontWeight: "700" }]}>{num(total)}</Text>
          <Muted style={{ fontSize: 11 }}>tracked</Muted>
        </View>
      </View>
      <View style={{ flex: 1, gap: 5 }}>
        {rows.map((d) => (
          <View key={d.key} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: d.color }} />
            <Text style={{ color: C.muted, fontSize: 12, flex: 1 }} numberOfLines={1}>{d.label}</Text>
            <Text style={[st.tab, { color: C.text, fontSize: 12 }]}>{d.value}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Rounds an axis maximum up to 1/2/5 × 10ⁿ steps; returns the ticks. */
function niceTicks(max: number) {
  if (max <= 0) return [0, 1];
  if (max <= 4) return Array.from({ length: max + 1 }, (_, i) => i);
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const top = Math.ceil(max / step) * step;
  const out: number[] = [];
  for (let v = 0; v <= top + 1e-9; v += step) out.push(Math.round(v));
  return out;
}

/**
 * Grouped columns (or a line) per time bucket with a fixed y axis and a horizontally scrollable plot.
 * Tap a bucket to read its exact values (the web chart's tooltip).
 */
function ColumnChart({
  buckets, fmt, series, detailPrefix, mode = "bars", height = 170,
}: {
  buckets: string[]; fmt: (b: string) => string; detailPrefix: string;
  series: { label: string; color: string; values: number[] }[]; mode?: "bars" | "line"; height?: number;
}) {
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState(buckets.length - 1);
  const scroll = useRef<ScrollViewInstance>(null);
  const AXIS = 30;
  const TOP = 8;
  const LABEL = 22;
  const n = buckets.length;
  const max = Math.max(0, ...series.flatMap((s) => s.values));
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1] || 1;
  const view = Math.max(width - AXIS, 0);
  const bar = 7;
  const minSlot = mode === "bars" ? series.length * (bar + 1) + 10 : 22;
  const contentW = Math.max(view, n * minSlot);
  const slot = n ? contentW / n : 0;
  const y = (v: number) => TOP + height - (v / top) * height;
  const every = Math.max(1, Math.ceil(52 / Math.max(slot, 1)));
  const sel = Math.min(Math.max(selected, 0), n - 1);
  const groupW = series.length * bar + (series.length - 1);

  return (
    <View style={{ gap: 10 }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        {series.map((s) => <Legend key={s.label} color={s.color} label={s.label} />)}
      </View>
      {width > 0 ? (
        <View style={{ flexDirection: "row" }}>
          <Svg width={AXIS} height={TOP + height + LABEL}>
            {ticks.map((t) => (
              <SvgText key={t} x={AXIS - 6} y={y(t) + 4} fontSize={10} fill={C.muted} textAnchor="end" fontFamily={F.regular}>{String(t)}</SvgText>
            ))}
          </Svg>
          <ScrollView
            ref={scroll}
            horizontal
            showsHorizontalScrollIndicator={contentW > view + 1}
            onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
          >
            <Svg width={contentW} height={TOP + height + LABEL}>
              {ticks.map((t) => (
                <Line key={t} x1={0} x2={contentW} y1={y(t)} y2={y(t)} stroke={C.border} strokeWidth={1} />
              ))}
              {n > 0 ? <Rect x={sel * slot} y={TOP} width={slot} height={height} fill={C.border} /> : null}
              {mode === "bars"
                ? buckets.map((b, i) => {
                    const x0 = i * slot + (slot - groupW) / 2;
                    return (
                      <G key={b}>
                        {series.map((s, j) => {
                          const v = s.values[i] ?? 0;
                          const h = (v / top) * height;
                          return v > 0 ? (
                            <Rect key={s.label} x={x0 + j * (bar + 1)} y={TOP + height - h} width={bar} height={h} rx={2} fill={s.color} />
                          ) : null;
                        })}
                      </G>
                    );
                  })
                : series.map((s) => (
                    <G key={s.label}>
                      <Path
                        d={s.values.map((v, i) => `${i ? "L" : "M"}${(i + 0.5) * slot},${y(v)}`).join(" ")}
                        stroke={s.color} strokeWidth={2} fill="none" strokeLinejoin="round"
                      />
                      {n > 0 ? <Circle cx={(sel + 0.5) * slot} cy={y(s.values[sel] ?? 0)} r={3.5} fill={s.color} /> : null}
                    </G>
                  ))}
              {buckets.map((b, i) =>
                (n - 1 - i) % every === 0 ? (
                  <SvgText key={b} x={(i + 0.5) * slot} y={TOP + height + 15} fontSize={10} fill={C.muted} textAnchor="middle" fontFamily={F.regular}>
                    {fmt(b)}
                  </SvgText>
                ) : null,
              )}
              {buckets.map((b, i) => (
                <Rect key={`hit-${b}`} x={i * slot} y={0} width={slot} height={TOP + height + LABEL} fill="#000" fillOpacity={0} onPress={() => setSelected(i)} />
              ))}
            </Svg>
          </ScrollView>
        </View>
      ) : (
        <View style={{ height: TOP + height + LABEL }} />
      )}
      {n > 0 ? (
        <View style={st.detail} accessibilityLiveRegion="polite">
          <Text style={{ color: C.text, fontSize: 12, fontWeight: "600" }}>{detailPrefix}{fmt(buckets[sel])}</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 2 }}>
            {series.map((s) => (
              <View key={s.label} style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: s.color }} />
                <Text style={[st.tab, { color: C.text, fontSize: 12 }]}>{s.values[sel] ?? 0}</Text>
                <Text style={{ color: C.muted, fontSize: 12 }}>{s.label.toLowerCase()}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}
      <Muted style={{ fontSize: 11 }}>Tap a column to see its numbers{contentW > view + 1 ? "; swipe for earlier periods" : ""}.</Muted>
    </View>
  );
}

const st = themed(() => ({
  tab: { fontVariant: ["tabular-nums"] },
  groupTitle: { color: C.muted, fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.6, marginLeft: 4 },
  cardTitle: { color: C.text, fontSize: 15, fontWeight: "700" },
  tileRow: { flexDirection: "row", gap: 10 },
  lockIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: "rgba(43,255,136,0.1)", alignItems: "center", justifyContent: "center" },
  track: { height: 6, borderRadius: 3, backgroundColor: C.surface2, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 3 },
  funnelTrack: { height: 28, borderRadius: 8, backgroundColor: C.surface2, overflow: "hidden", justifyContent: "center" },
  funnelFill: { position: "absolute", left: 0, top: 0, bottom: 0, borderRadius: 8, backgroundColor: "rgba(43,255,136,0.55)" },
  funnelCount: { color: C.text, fontSize: 12, fontWeight: "600", marginLeft: 10 },
  topic: { borderWidth: 1, borderColor: C.border, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  tRow: { flexDirection: "row", alignItems: "center", paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  th: { color: C.muted, fontSize: 11, fontWeight: "600" },
  tCell: { width: 50, textAlign: "right" },
  detail: { backgroundColor: C.surface2, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, gap: 4 },
}));
