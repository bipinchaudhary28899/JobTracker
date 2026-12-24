"use client";

import { useState, useTransition } from "react";
import { Loader2, Plus, Star, X } from "lucide-react";
import { toast } from "sonner";
import { NativeSelect } from "@/components/native-select";
import { useQuickActions } from "@/components/quick-actions";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { saveInterviewRound } from "@/lib/actions";
import { ROUND_OUTCOMES, roundMeta } from "@/lib/constants";
import type { IntelRound } from "@/lib/interview-intel";
import { type AskedQuestion, MAX_QUESTIONS, QUESTION_RESULTS, type QuestionResult, splitQuestions, syncQuestions } from "@/lib/interview-questions";
import { detectTopics } from "@/lib/interview-topics";
import { safe } from "@/lib/safe-call";
import { cn } from "@/lib/utils";

export type EditableRound = Omit<IntelRound, "company" | "role">;

/** Local "YYYY-MM-DDTHH:mm" in the student's time zone for <input type="datetime-local">. */
function toLocalInput(ts: string | null, tz: string) {
  if (!ts) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(ts));
  const g = (t: string) => parts.find((p) => p.type === t)?.value;
  return `${g("year")}-${g("month")}-${g("day")}T${g("hour")}:${g("minute")}`;
}

/** Adds or edits an interview round. With several `apps`, a new round asks which application it belongs to. */
export function RoundDialog({ apps, round, tz, onClose, onSaved }: {
  apps: { id: string; company: string; title: string }[]; round: EditableRound | null; tz: string; onClose: () => void; onSaved: () => void;
}) {
  const { track } = useQuickActions();
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [appId, setAppId] = useState(round?.applicationId ?? (apps.length === 1 ? apps[0].id : ""));
  const [difficulty, setDifficulty] = useState<number>(round?.difficulty ?? 0);
  const [topics, setTopics] = useState<string[]>(round?.topics ?? []);
  const [draft, setDraft] = useState("");
  const [questions, setQuestions] = useState<AskedQuestion[]>(() => (round ? syncQuestions(round.questions, round.questionLog) : []));
  const app = apps.find((a) => a.id === appId);
  const add = (t: string) => {
    const x = t.trim().replace(/,$/, "");
    if (x && !topics.includes(x)) setTopics([...topics, x]);
    setDraft("");
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{round ? "Edit round" : "Add interview round"}</DialogTitle>
          <DialogDescription>{app ? `${app.company} · ${app.title}` : "Pick the application this interview was for."}</DialogDescription>
        </DialogHeader>
        <form
          // Not `action`: React would empty the fields after a failed save, and with them the notes.
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            if (!appId) { toast.error("Pick an application."); return; }
            fd.set("topics", topics.join(","));
            fd.set("difficulty", difficulty ? String(difficulty) : "");
            fd.set("questionLog", JSON.stringify(questions));
            start(async () => {
              const res = await safe(saveInterviewRound(round?.id ?? null, appId, fd));
              if (res.ok) { toast.success(round ? "Round updated" : "Round added"); onSaved(); }
              else { setErrors(res.fieldErrors ?? {}); toast.error(res.error); }
            });
          }}
          className="min-w-0 space-y-4"
        >
          {!round && apps.length > 1 && (
            <Field label="Application" id="applicationId">
              <NativeSelect id="applicationId" value={appId} onChange={(e) => setAppId(e.target.value)} required>
                <option value="">Choose an application</option>
                {apps.map((a) => <option key={a.id} value={a.id}>{a.company} · {a.title}</option>)}
              </NativeSelect>
            </Field>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Round type" id="roundType">
              <NativeSelect id="roundType" name="roundType" defaultValue={round?.roundType ?? track.rounds[2] ?? track.rounds[0]}>
                {[...track.rounds, ...(round && !track.rounds.includes(round.roundType as never) ? [round.roundType] : [])].map((k) => (
                  <option key={k} value={k}>{roundMeta(k).label}</option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Outcome" id="outcome">
              <NativeSelect id="outcome" name="outcome" defaultValue={round?.outcome ?? "scheduled"}>
                {ROUND_OUTCOMES.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
              </NativeSelect>
            </Field>
            <Field label={`Date & time (${tz.split("/").pop()?.replace("_", " ")})`} id="scheduledAt" error={errors.scheduledAt}>
              <Input id="scheduledAt" name="scheduledAt" type="datetime-local" defaultValue={toLocalInput(round?.at ?? null, tz)} />
            </Field>
            <Field label="Label (optional)" id="rtitle">
              <Input id="rtitle" name="title" defaultValue={round?.title ?? ""} placeholder="e.g. Round 2: Graphs" />
            </Field>
          </div>

          <QuestionsEditor questions={questions} onChange={setQuestions} topicOptions={track.topics} error={errors.questionLog} />

          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground" htmlFor="topicDraft">Topics tested</Label>
            <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-input px-2 py-1.5 focus-within:ring-2 focus-within:ring-ring/50">
              {topics.map((t) => (
                <button key={t} type="button" aria-label={`Remove ${t}`} onClick={() => setTopics(topics.filter((x) => x !== t))} className="rounded bg-secondary px-1.5 py-0.5 text-xs hover:bg-destructive/20">{t} ×</button>
              ))}
              <input
                id="topicDraft" value={draft} list="topic-suggestions"
                onChange={(e) => (e.target.value.endsWith(",") ? add(e.target.value) : setDraft(e.target.value))}
                onKeyDown={(e) => {
                  if (e.key === "Enter") { e.preventDefault(); add(draft); }
                  if (e.key === "Backspace" && !draft) setTopics(topics.slice(0, -1));
                }}
                onBlur={() => draft && add(draft)}
                placeholder={topics.length ? "" : `${track.topics.slice(0, 3).join(", ")}…`}
                className="min-w-28 flex-1 bg-transparent text-sm outline-none"
              />
              <datalist id="topic-suggestions">{track.topics.map((t) => <option key={t} value={t} />)}</datalist>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Difficulty</Label>
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" onClick={() => setDifficulty(difficulty === n ? 0 : n)} aria-label={`Difficulty ${n}`} aria-pressed={n === difficulty}>
                  <Star className={cn("size-5", n <= difficulty ? "fill-amber-400 text-amber-400" : "text-muted-foreground")} />
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="How it went" id="performanceNotes">
              <Textarea id="performanceNotes" name="performanceNotes" rows={2} defaultValue={round?.performanceNotes ?? ""} />
            </Field>
            <Field label="Feedback you received" id="feedback">
              <Textarea id="feedback" name="feedback" rows={2} defaultValue={round?.feedback ?? ""} />
            </Field>
          </div>

          <fieldset className="grid gap-3 border-t border-border pt-4 sm:grid-cols-2">
            <legend className="sr-only">Interviewer</legend>
            <Field label="Interviewer" id="interviewerName" error={errors.interviewerName}>
              <Input id="interviewerName" name="interviewerName" maxLength={200} defaultValue={round?.interviewerName ?? ""} placeholder="Name, or several names" />
            </Field>
            <Field label="Their role" id="interviewerRole" error={errors.interviewerRole}>
              <Input id="interviewerRole" name="interviewerRole" maxLength={200} defaultValue={round?.interviewerRole ?? ""} placeholder="e.g. Engineering manager" />
            </Field>
            <Field label="Their LinkedIn" id="interviewerLinkedin" error={errors.interviewerLinkedin}>
              <Input id="interviewerLinkedin" name="interviewerLinkedin" type="url" defaultValue={round?.interviewerLinkedin ?? ""} placeholder="https://www.linkedin.com/in/…" />
            </Field>
            <Field label="About the interviewer" id="interviewerNotes" error={errors.interviewerNotes}>
              <Input id="interviewerNotes" name="interviewerNotes" defaultValue={round?.interviewerNotes ?? ""} placeholder="e.g. Kept asking why, wanted trade-offs" />
            </Field>
          </fieldset>

          <Field label="Next round details" id="nextSteps">
            <Textarea id="nextSteps" name="nextSteps" rows={2} defaultValue={round?.nextSteps ?? ""} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={pending}>{pending && <Loader2 className="animate-spin" />}{round ? "Save round" : "Add round"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, id, error, children }: { label: string; id: string; error?: string[]; children: React.ReactNode }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <Label className="text-xs text-muted-foreground" htmlFor={id}>{label}</Label>
      {children}
      {error && <p className="text-xs text-destructive">{error[0]}</p>}
    </div>
  );
}

const EMPTY: AskedQuestion = { question: "", topic: null, result: null, notes: null };

function QuestionsEditor({ questions, onChange, topicOptions, error }: {
  questions: AskedQuestion[]; onChange: (q: AskedQuestion[]) => void; topicOptions: string[]; error?: string[];
}) {
  // One empty row to type into, so adding the first question takes no extra click.
  const rows = questions.length ? questions : [EMPTY];
  const set = (i: number, patch: Partial<AskedQuestion>) => onChange(rows.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  // Several lines, from a paste or dictation, become several questions.
  const type = (i: number, text: string) => {
    if (!text.includes("\n")) return set(i, { question: text });
    const [first = "", ...more] = splitQuestions(text);
    onChange([...rows.slice(0, i), { ...rows[i], question: first }, ...more.map((question) => ({ ...EMPTY, question })), ...rows.slice(i + 1)].slice(0, MAX_QUESTIONS));
  };
  const addRow = () => {
    onChange([...rows, EMPTY]);
    requestAnimationFrame(() => document.getElementById(`question-${rows.length}`)?.focus());
  };
  return (
    <fieldset className="min-w-0">
      <legend className="text-xs font-medium text-muted-foreground">Questions asked</legend>
      <p className="mt-0.5 text-xs text-muted-foreground">Rate how you did on each one. Paste a list to add several at once.</p>
      <ol className="mt-2 divide-y divide-border rounded-md border border-input">
        {rows.map((q, i) => (
          <li key={i} className="space-y-2 p-2.5">
            <div className="flex items-start gap-1.5">
              <Textarea
                id={`question-${i}`} rows={1} value={q.question} aria-label={`Question ${i + 1}`} placeholder="What were you asked?"
                className="min-h-9 flex-1 resize-none py-1.5 field-sizing-content"
                onChange={(e) => type(i, e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (q.question.trim() && rows.length < MAX_QUESTIONS) addRow(); } }}
              />
              {(rows.length > 1 || q.question) && (
                <Button type="button" variant="ghost" size="icon" className="size-9 shrink-0" aria-label={`Remove question ${i + 1}`} onClick={() => onChange(rows.filter((_, j) => j !== i))}><X /></Button>
              )}
            </div>
            {q.question.trim() && (
              <div className="flex flex-wrap items-center gap-2">
                <ResultPicker value={q.result} onChange={(result) => set(i, { result })} label={`How question ${i + 1} went`} />
                <Input
                  value={q.topic ?? ""} list="topic-suggestions" maxLength={60} aria-label={`Topic of question ${i + 1}`} className="h-8 w-44 flex-1 sm:flex-none"
                  placeholder={detectTopics(q.question, topicOptions)[0] ?? "Topic"} onChange={(e) => set(i, { topic: e.target.value || null })}
                />
                <Input
                  value={q.notes ?? ""} maxLength={2000} aria-label={`Notes on question ${i + 1}`} className="h-8 min-w-40 flex-1"
                  placeholder="Your answer, or the right one" onChange={(e) => set(i, { notes: e.target.value || null })}
                />
              </div>
            )}
          </li>
        ))}
      </ol>
      {error && <p className="mt-1 text-xs text-destructive">{error[0]}</p>}
      {rows.length < MAX_QUESTIONS && <Button type="button" size="sm" variant="outline" className="mt-2" onClick={addRow}><Plus /> Add question</Button>}
    </fieldset>
  );
}

/** Got it, Partly or Missed. Pressing the chosen one again clears it. */
export function ResultPicker({ value, onChange, label, disabled }: {
  value: QuestionResult | null; onChange: (r: QuestionResult | null) => void; label: string; disabled?: boolean;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex shrink-0 overflow-hidden rounded-md border border-input">
      {QUESTION_RESULTS.map((r) => (
        <button
          key={r.key} type="button" disabled={disabled} aria-pressed={value === r.key} onClick={() => onChange(value === r.key ? null : r.key)}
          className={cn(
            "flex h-8 items-center gap-1.5 border-r border-input px-2.5 text-xs outline-none last:border-r-0 focus-visible:bg-secondary focus-visible:underline",
            value === r.key ? "bg-secondary font-medium text-foreground" : "text-muted-foreground hover:bg-secondary/60",
          )}
        >
          <span className="size-2 rounded-full" style={{ background: value === r.key ? r.color : "transparent", boxShadow: `inset 0 0 0 1.5px ${r.color}` }} aria-hidden />
          {r.label}
        </button>
      ))}
    </div>
  );
}
