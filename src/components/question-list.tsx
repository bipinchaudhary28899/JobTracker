import { QUESTION_RESULTS, type AskedQuestion } from "@/lib/interview-questions";

/** A round's questions with topic and result, read-only. */
export function QuestionList({ questions }: { questions: AskedQuestion[] }) {
  if (!questions.length) return null;
  return (
    <div className="mt-2 text-xs">
      <p className="text-muted-foreground">Questions:</p>
      <ul className="mt-1 space-y-1">
        {questions.map((q, i) => {
          const r = QUESTION_RESULTS.find((x) => x.key === q.result);
          return (
            <li key={i} className="flex gap-2">
              <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-muted-foreground/40" style={r && { background: r.color }} aria-hidden />
              <span className="min-w-0 break-words">
                {q.question}
                {(r || q.topic) && <span className="text-muted-foreground"> · {[r?.label, q.topic].filter(Boolean).join(" · ")}</span>}
                {q.notes && <span className="block whitespace-pre-wrap text-muted-foreground">{q.notes}</span>}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
