"use client";

import { useMemo, useOptimistic, useState, useTransition } from "react";
import { CircleAlert, CircleCheck, CircleHelp, Pencil, Plus, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { NativeSelect } from "@/components/native-select";
import { QuestionList } from "@/components/question-list";
import { useQuickActions } from "@/components/quick-actions";
import { ResultPicker, RoundDialog } from "@/components/round-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { outcomeMeta, roundMeta } from "@/lib/constants";
import { updateQuestionAction } from "@/lib/interview-actions";
import { type BankQuestion, type InterviewReport, type IntelRound, type Level, roundName, type TopicReport } from "@/lib/interview-intel";
import { QUESTION_RESULTS, type QuestionResult, syncQuestions } from "@/lib/interview-questions";
import { safe } from "@/lib/safe-call";
import { cn } from "@/lib/utils";

const LEVELS: Record<Level, { label: string; icon: typeof CircleHelp; tone: string }> = {
  weak: { label: "Weak", icon: CircleAlert, tone: "text-rose-600 dark:text-rose-400" },
  mixed: { label: "Mixed", icon: TriangleAlert, tone: "text-amber-700 dark:text-amber-400" },
  strong: { label: "Strong", icon: CircleCheck, tone: "text-emerald-700 dark:text-emerald-400" },
  unknown: { label: "Can't tell yet", icon: CircleHelp, tone: "text-muted-foreground" },
};
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
const fmtDate = (ts: string | null, tz: string, time = false) =>
  ts ? new Date(ts).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", ...(time ? { hour: "numeric", minute: "2-digit" } : {}), timeZone: tz }) : "No date";

/** Interviews: weak topics across all interviews, every question asked, and every round. */
export function InterviewsView({ rounds, apps, report, timezone }: {
  rounds: IntelRound[]; apps: { id: string; company: string; title: string }[]; report: InterviewReport; timezone: string;
}) {
  const [tab, setTab] = useState("overview");
  const [topic, setTopic] = useState("");
  const [result, setResult] = useState("");
  const [form, setForm] = useState<{ round: IntelRound | null } | null>(null);
  const showQuestions = (t: string, r = "") => { setTopic(t); setResult(r); setTab("questions"); };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Interviews</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">What you get asked, how it goes, and what to work on before the next one.</p>
        </div>
        <Button onClick={() => (apps.length ? setForm({ round: null }) : toast.error("Add the application first, then its interview rounds."))}><Plus /> Add round</Button>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="questions">Questions {report.asked || ""}</TabsTrigger>
          <TabsTrigger value="rounds">Rounds {rounds.length || ""}</TabsTrigger>
        </TabsList>
        <TabsContent value="overview" className="mt-4"><Overview report={report} onTopic={showQuestions} /></TabsContent>
        <TabsContent value="questions" className="mt-4">
          <Questions report={report} tz={timezone} topic={topic} setTopic={setTopic} result={result} setResult={setResult} />
        </TabsContent>
        <TabsContent value="rounds" className="mt-4"><Rounds rounds={rounds} tz={timezone} onEdit={(round) => setForm({ round })} /></TabsContent>
      </Tabs>

      {form && (
        <RoundDialog
          apps={form.round ? [{ id: form.round.applicationId, company: form.round.company, title: form.round.role }] : apps}
          round={form.round} tz={timezone} onClose={() => setForm(null)} onSaved={() => setForm(null)}
        />
      )}
    </div>
  );
}

function LevelTag({ t }: { t: TopicReport }) {
  const l = LEVELS[t.level];
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap", l.tone)}>
      <l.icon className="size-3.5" aria-hidden /> {l.label}{t.early && <span className="font-normal text-muted-foreground">early sign</span>}
    </span>
  );
}

function Overview({ report: r, onTopic }: { report: InterviewReport; onTopic: (topic: string, result?: string) => void }) {
  const { openActivity } = useQuickActions();
  const [all, setAll] = useState(false);
  const topics = all ? r.topics : r.topics.slice(0, 10);
  return (
    <div className="space-y-6">
      <section className="surface rounded-xl border border-border p-5" aria-labelledby="focus-title">
        <h2 id="focus-title" className="text-lg font-semibold text-balance">{r.headline}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{r.detail}</p>
        {r.toRate > 0 && (
          <Button size="sm" variant="outline" className="mt-3" onClick={() => onTopic("", "unrated")}>Rate {plural(r.toRate, "question")}</Button>
        )}
        {r.focus.length > 0 && (
          <ul className="mt-4 divide-y divide-border border-t border-border">
            {r.focus.slice(0, 6).map((t) => (
              <li key={t.topic} className="py-4 last:pb-0">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <h3 className="font-medium">{t.topic}</h3>
                  <LevelTag t={t} />
                  <Button size="sm" variant="ghost" className="ml-auto" onClick={() => openActivity({ type: "interview_prep" })}>Log practice</Button>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{t.why}</p>
                {t.quotes.map((q, i) => (
                  <p key={i} className="mt-1.5 text-sm">&ldquo;{q.text}&rdquo; <span className="text-xs text-muted-foreground">{q.companies.join(", ")}</span></p>
                ))}
                {t.practise.length > 0 && (
                  <div className="mt-2 text-sm">
                    <p className="text-xs text-muted-foreground">Practise these again</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-5">
                      {t.practise.map((q, i) => <li key={i} className="break-words">{q.question} <span className="text-xs text-muted-foreground">{q.company}</span></li>)}
                    </ul>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {r.topics.length > 0 && (
        <section aria-labelledby="topics-title">
          <h2 id="topics-title" className="font-semibold">Topics that come up</h2>
          <p className="text-sm text-muted-foreground">Sorted by how many rounds tested them.</p>
          <div className="mt-3 overflow-x-auto surface rounded-xl border border-border">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b border-border">
                  <th className="px-4 py-2 font-medium">Topic</th><th className="px-4 py-2 text-right font-medium">Rounds</th>
                  <th className="px-4 py-2 font-medium">Your answers</th><th className="px-4 py-2 font-medium">Level</th>
                  <th className="hidden px-4 py-2 font-medium md:table-cell">Companies</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {topics.map((t) => (
                  <tr key={t.topic}>
                    <td className="px-4 py-2.5 font-medium">
                      {t.questions > 0
                        ? <button type="button" className="text-left underline-offset-2 hover:underline" onClick={() => onTopic(t.topic)}>{t.topic}</button>
                        : t.topic}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{t.rounds}</td>
                    <td className="px-4 py-2.5"><Counts t={t} /></td>
                    <td className="px-4 py-2.5"><LevelTag t={t} /></td>
                    <td className="hidden max-w-56 truncate px-4 py-2.5 text-muted-foreground md:table-cell" title={t.companies.join(", ")}>{t.companies.join(", ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {r.topics.length > 10 && <Button size="sm" variant="ghost" className="mt-2" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${r.topics.length}`}</Button>}
        </section>
      )}

      {r.roundTypes.length > 0 && (
        <section aria-labelledby="types-title">
          <h2 id="types-title" className="font-semibold">Results by round</h2>
          <div className="mt-3 overflow-x-auto surface rounded-xl border border-border">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b border-border">
                  <th className="px-4 py-2 font-medium">Round</th>
                  {["Passed", "Not cleared", "Awaiting", "Difficulty"].map((h) => <th key={h} className="px-4 py-2 text-right font-medium">{h}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {r.roundTypes.map((x) => (
                  <tr key={x.type}>
                    <td className="px-4 py-2.5 font-medium">{x.label}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{x.passed}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{x.failed}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{x.waiting}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">{x.avgDifficulty ? `${x.avgDifficulty} of 5` : "Not set"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

function Counts({ t }: { t: TopicReport }) {
  if (!t.questions) return <span className="text-xs text-muted-foreground">No questions recorded</span>;
  const n = { solved: t.solved, partial: t.partial, missed: t.missed };
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs tabular-nums">
      {QUESTION_RESULTS.filter((r) => n[r.key]).map((r) => (
        <span key={r.key} className="inline-flex items-center gap-1.5 whitespace-nowrap"><span className="size-2 rounded-full" style={{ background: r.color }} aria-hidden />{n[r.key]} {r.label.toLowerCase()}</span>
      ))}
      {t.unrated > 0 && <span className="whitespace-nowrap text-muted-foreground">{t.unrated} not rated</span>}
    </span>
  );
}

const NO_TOPIC = "(none)";

function Questions({ report, tz, topic, setTopic, result, setResult }: {
  report: InterviewReport; tz: string; topic: string; setTopic: (t: string) => void; result: string; setResult: (r: string) => void;
}) {
  const [search, setSearch] = useState("");
  const topics = useMemo(() => [...new Set(report.questions.flatMap((q) => q.topic ?? []))].sort((a, b) => a.localeCompare(b)), [report]);
  const shown = report.questions.filter((q) =>
    (!topic || (topic === NO_TOPIC ? !q.topic : q.topic === topic)) && (!result || (result === "unrated" ? q.skill && !q.result : q.result === result)) &&
    `${q.question} ${q.company} ${q.notes ?? ""}`.toLowerCase().includes(search.trim().toLowerCase()));
  if (!report.asked) return <Empty>No questions recorded yet. Write down what you were asked right after a round, while you still remember it.</Empty>;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search questions or companies" aria-label="Search questions" className="min-w-48 flex-1" />
        <NativeSelect value={topic} onChange={(e) => setTopic(e.target.value)} aria-label="Topic" className="w-44">
          <option value="">All topics</option>
          {topics.map((t) => <option key={t} value={t}>{t}</option>)}
          <option value={NO_TOPIC}>No topic</option>
        </NativeSelect>
        <NativeSelect value={result} onChange={(e) => setResult(e.target.value)} aria-label="Result" className="w-36">
          <option value="">All results</option>
          {QUESTION_RESULTS.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
          <option value="unrated">Not rated</option>
        </NativeSelect>
      </div>
      <p className="text-xs text-muted-foreground" aria-live="polite">{shown.length} of {plural(report.asked, "question")}</p>
      {shown.length ? (
        <ul className="divide-y divide-border surface rounded-xl border border-border">
          {shown.map((q) => <QuestionRow key={`${q.roundId}-${q.index}`} q={q} tz={tz} />)}
        </ul>
      ) : <Empty>{result === "unrated" && !search && !topic ? "Every question is rated." : "No questions match."}</Empty>}
    </div>
  );
}

function QuestionRow({ q, tz }: { q: BankQuestion; tz: string }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useOptimistic(q.result);
  const rate = (r: QuestionResult | null) => start(async () => {
    setResult(r);
    const res = await safe(updateQuestionAction(q.roundId, q.index, q.question, { result: r }));
    if (!res.ok) toast.error(res.error);
  });
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 p-4">
      <div className="min-w-0 flex-1 basis-72">
        <p className="text-sm font-medium break-words">{q.question}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{[q.topic ?? "No topic", q.company, q.round, fmtDate(q.at, tz)].join(" · ")}</p>
        {q.notes && <p className="mt-1.5 text-sm whitespace-pre-wrap text-muted-foreground">{q.notes}</p>}
      </div>
      {q.skill && <ResultPicker value={result} onChange={rate} disabled={pending} label={`How this went: ${q.question}`} />}
    </li>
  );
}

function Rounds({ rounds, tz, onEdit }: { rounds: IntelRound[]; tz: string; onEdit: (r: IntelRound) => void }) {
  if (!rounds.length) return <Empty>No rounds yet. Add one when you get an assessment link or an interview invite.</Empty>;
  return (
    <ul className="divide-y divide-border surface rounded-xl border border-border">
      {rounds.map((r) => {
        const o = outcomeMeta(r.outcome);
        const label = roundMeta(r.roundType).label;
        return (
          <li key={r.id} className="p-4">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <h3 className="font-medium">{r.company} <span className="font-normal text-muted-foreground">{r.role}</span></h3>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                  <span className="size-2 rounded-full" style={{ background: o.color }} aria-hidden />
                  {[o.label, roundName(r), ...(r.title?.trim() ? [label] : []), fmtDate(r.at, tz, true), ...(r.difficulty ? [`Difficulty ${r.difficulty} of 5`] : [])].join(" · ")}
                </p>
              </div>
              <Button variant="ghost" size="icon" className="size-8" aria-label={`Edit ${roundName(r)} at ${r.company}`} onClick={() => onEdit(r)}><Pencil className="size-3.5" /></Button>
            </div>
            <dl className="mt-2 space-y-1.5 text-sm">
              {(r.interviewerName || r.interviewerRole || r.interviewerNotes || r.interviewerLinkedin) && (
                <Line label="Interviewer">
                  {[r.interviewerName, r.interviewerRole].filter(Boolean).join(", ")}
                  {r.interviewerLinkedin && <> <a href={r.interviewerLinkedin} target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">LinkedIn</a></>}
                  {r.interviewerNotes && <span className="block text-muted-foreground">{r.interviewerNotes}</span>}
                </Line>
              )}
              {r.topics.length > 0 && <Line label="Topics">{r.topics.join(", ")}</Line>}
              {r.performanceNotes && <Line label="How it went">{r.performanceNotes}</Line>}
              {r.feedback && <Line label="Feedback">{r.feedback}</Line>}
              {r.nextSteps && <Line label="Next">{r.nextSteps}</Line>}
            </dl>
            <QuestionList questions={syncQuestions(r.questions, r.questionLog)} />
          </li>
        );
      })}
    </ul>
  );
}

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="gap-3 sm:flex">
      <dt className="w-24 shrink-0 text-xs leading-5 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words whitespace-pre-wrap">{children}</dd>
    </div>
  );
}
const Empty = ({ children }: { children: React.ReactNode }) => (
  <p className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">{children}</p>
);
