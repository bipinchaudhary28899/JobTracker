import { z } from "zod";

// The questions asked in one interview round. Client-safe: no server imports.
//
// A round keeps them twice: `questions` is plain text (what the phone app and AI agents read and write)
// and `question_log` adds a topic and a result to each. syncQuestions() puts them back in step whenever
// only the text changed, keeping the ratings of questions that are still there.

export const QUESTION_RESULTS = [
  { key: "solved", label: "Got it", color: "#22c55e" },
  { key: "partial", label: "Partly", color: "#f59e0b" },
  { key: "missed", label: "Missed", color: "#f43f5e" },
] as const;
export type QuestionResult = (typeof QUESTION_RESULTS)[number]["key"];
const RESULT_KEYS = QUESTION_RESULTS.map((r) => r.key) as [QuestionResult, ...QuestionResult[]];

export type AskedQuestion = { question: string; topic: string | null; result: QuestionResult | null; notes: string | null };

export const MAX_QUESTIONS = 100;
/** All of a round's questions together, in characters. */
export const MAX_TEXT = 50_000;
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
const emptyToNull = (v: unknown) => (v === undefined || (typeof v === "string" && !v.trim()) ? null : v);

export const AskedQuestionSchema = z.object({
  question: z.string().max(2000).transform(oneLine),
  topic: z.preprocess(emptyToNull, z.string().trim().max(60).nullable()),
  result: z.preprocess(emptyToNull, z.enum(RESULT_KEYS).nullable()),
  notes: z.preprocess(emptyToNull, z.string().trim().max(2000).nullable()),
});
export const questionsText = (log: AskedQuestion[]) => log.map((q) => q.question).join("\n") || null;

/** Blank questions are dropped, so an empty row in the form does no harm. */
export const QuestionLogSchema = z.array(AskedQuestionSchema).max(MAX_QUESTIONS).transform((l) => l.filter((q) => q.question))
  .refine((l) => (questionsText(l)?.length ?? 0) <= MAX_TEXT, "That's too much text for one round. Shorten some questions.");

const BULLET = /^\s*(?:[-*•–]|\(?\d{1,2}[.)]|Q\s?\d{1,2}[.:)]?)\s+/i;

/** Splits free text into questions: one per line, "; " or "1. … 2. …". In a bulleted list, a line without a bullet continues the one above. */
export function splitQuestions(text: string | null | undefined): string[] {
  let lines = (text ?? "").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length === 1 && (lines[0].match(/(?:^|\s)\d{1,2}[.)]\s/g)?.length ?? 0) > 1) lines = lines[0].split(/\s(?=\d{1,2}[.)]\s)/);
  const bulleted = lines.some((l) => BULLET.test(l));
  const items: string[] = [];
  for (const line of lines) {
    if (bulleted && items.length && !BULLET.test(line)) items[items.length - 1] += ` ${line}`;
    else items.push(line.replace(BULLET, ""));
  }
  return items.flatMap((l) => l.split(/;\s+/)).map(oneLine).filter(Boolean).slice(0, MAX_QUESTIONS);
}

/** The questions in `text`, with the topic, result and notes already recorded for each. */
export function syncQuestions(text: string | null | undefined, log: AskedQuestion[] | null | undefined): AskedQuestion[] {
  const known = [...(log ?? [])];
  // Nothing changed in the text since the log was written: trust the log (a question may contain "; ").
  if (known.length && questionsText(known) === (text ?? "").trim()) return known;
  return splitQuestions(text).map((question) => {
    const i = known.findIndex((k) => k.question.toLowerCase() === question.toLowerCase());
    return i < 0 ? { question, topic: null, result: null, notes: null } : { ...known.splice(i, 1)[0], question };
  });
}
