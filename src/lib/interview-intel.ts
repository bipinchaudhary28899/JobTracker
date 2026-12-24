import { type AskedQuestion, type QuestionResult, syncQuestions } from "@/lib/interview-questions";
import { canonicalTopic, detectTopics, NOT_A_SKILL } from "@/lib/interview-topics";
import { ROUND_KEYS, roundMeta } from "@/lib/tracks";

// Interview intelligence: what gets asked, how it goes, and which topics are weak across all interviews.
// Pure and client-safe: src/lib/interviews.ts loads the rounds. The server words the findings, so the
// website, the API and the AI connector all say the same thing.

export type IntelRound = {
  id: string; applicationId: string; company: string; role: string;
  roundType: string; title: string | null; at: string | null; outcome: string; difficulty: number | null; topics: string[];
  questions: string | null; questionLog: AskedQuestion[]; performanceNotes: string | null; feedback: string | null; nextSteps: string | null;
  interviewerName: string | null; interviewerRole: string | null; interviewerLinkedin: string | null; interviewerNotes: string | null;
};

export type BankQuestion = AskedQuestion & {
  roundId: string; index: number; company: string; round: string; at: string | null;
  /** The topic was worked out from the wording, not chosen by the student. */
  guessed: boolean;
  /** Something to practise. False for salary and notice period talk, which is never rated or ranked. */
  skill: boolean;
};

export type Level = "weak" | "mixed" | "strong" | "unknown";
export type TopicReport = {
  topic: string; level: Level;
  /** Rests on very little so far. */
  early: boolean;
  rounds: number; questions: number; companies: string[];
  solved: number; partial: number; missed: number; unrated: number;
  /** One sentence on why it has this level. */
  why: string;
  quotes: { companies: string[]; text: string }[];
  /** Questions missed or partly answered, to practise again. */
  practise: { question: string; company: string }[];
};
export type RoundTypeReport = { type: string; label: string; total: number; passed: number; failed: number; waiting: number; avgDifficulty: number | null };
export type InterviewReport = {
  rounds: number; companies: number; decided: number; passed: number;
  /** `asked` counts every question; `rated` and `toRate` only those that test a skill. */
  asked: number; rated: number; toRate: number;
  headline: string; detail: string;
  focus: TopicReport[]; topics: TopicReport[]; roundTypes: RoundTypeReport[]; questions: BankQuestion[];
};

const VALUE: Record<QuestionResult, number> = { solved: 1, partial: 0.5, missed: 0 };
// Words that make a sentence of feedback or self-review a criticism. Shown with the quote, so the student can judge.
const CRITICAL = /\b(?:needs?|needed|lack(?:s|ed|ing)?|weak(?:er|ness)?|improve(?:ment)?|struggl\w*|stuck|deeper|couldn['’]?t|could not|didn['’]?t know|unable|poor|shaky|brush up|work on|failed to|not (?:clear|confident|strong|sure|deep|able)|missed|forgot|wrong)\b/i;

export const roundName = (r: { title: string | null; roundType: string }) => r.title?.trim() || roundMeta(r.roundType).label;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const listOf = (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);

type Tally = {
  weight: number; score: number; rounds: Set<string>; companies: Set<string>; questions: number;
  solved: number; partial: number; missed: number; failedRounds: number; passedRounds: number;
  quotes: TopicReport["quotes"]; practise: TopicReport["practise"];
};

export function analyseInterviews(all: IntelRound[], trackTopics: readonly string[] = []): InterviewReport {
  // Upcoming rounds hold preparation notes, not results.
  const rounds = all.filter((r) => ["completed", "passed", "failed"].includes(r.outcome));
  const names = [...new Set([...trackTopics, ...all.flatMap((r) => [...r.topics, ...r.questionLog.flatMap((q) => q.topic ?? [])])])];
  const tallies = new Map<string, Tally>();
  const tally = (topic: string, r: IntelRound) => {
    let t = tallies.get(topic);
    if (!t) {
      t = { weight: 0, score: 0, rounds: new Set(), companies: new Set(), questions: 0, solved: 0, partial: 0, missed: 0, failedRounds: 0, passedRounds: 0, quotes: [], practise: [] };
      tallies.set(topic, t);
    }
    t.rounds.add(r.id);
    t.companies.add(r.company);
    return t;
  };

  const questions: BankQuestion[] = [];
  for (const r of rounds) {
    const tagged = [...new Set(r.topics.map(canonicalTopic))].filter((t) => !NOT_A_SKILL.has(t));
    const ratedHere = new Set<string>();
    syncQuestions(r.questions, r.questionLog).forEach((q, index) => {
      const topic = q.topic ? canonicalTopic(q.topic) : detectTopics(q.question, names)[0] ?? (tagged.length === 1 ? tagged[0] : null);
      questions.push({ ...q, topic, guessed: !q.topic && !!topic, skill: !topic || !NOT_A_SKILL.has(topic), roundId: r.id, index, company: r.company, round: roundName(r), at: r.at });
      if (!topic || NOT_A_SKILL.has(topic)) return;
      const t = tally(topic, r);
      t.questions++;
      if (!q.result) return;
      ratedHere.add(topic);
      t[q.result]++;
      t.weight += 1;
      t.score += VALUE[q.result];
      if (q.result !== "solved") t.practise.push({ question: q.question, company: r.company });
    });

    // A round's result says a little about each topic it tested, and less the more topics there were.
    // Rated questions say more, so they replace it.
    for (const topic of tagged) {
      const t = tally(topic, r);
      if (ratedHere.has(topic) || (r.outcome !== "passed" && r.outcome !== "failed")) continue;
      const w = Math.min(0.5, 1 / tagged.length);
      t.weight += w;
      if (r.outcome === "passed") { t.score += w; t.passedRounds++; } else t.failedRounds++;
    }

    // Criticism that names a topic, from the interviewer or in the student's own notes.
    for (const text of [r.feedback, r.performanceNotes]) {
      for (const sentence of (text ?? "").split(/(?<=[.!?;])\s+|\r?\n|,? but /).map((s) => s.trim()).filter(Boolean)) {
        if (!CRITICAL.test(sentence)) continue;
        for (const topic of detectTopics(sentence, names).filter((t) => !NOT_A_SKILL.has(t))) {
          const t = tally(topic, r);
          t.weight += 1;
          const quote = sentence.length > 220 ? `${sentence.slice(0, 217)}…` : sentence;
          const same = t.quotes.find((q) => q.text === quote);
          if (!same) t.quotes.push({ companies: [r.company], text: quote });
          else if (!same.companies.includes(r.company)) same.companies.push(r.company);
        }
      }
    }
  }

  const topics = [...tallies].map(([topic, t]): TopicReport & { urgency: number } => {
    // Pulled halfway towards "mixed" by one imaginary question, so a single answer can't look certain.
    const score = (t.score + 0.5) / (t.weight + 1);
    // Passing a round alone doesn't prove a topic it touched: "strong" needs a question answered well.
    const passedOnly = score >= 0.65 && !t.solved;
    const level: Level = t.weight < 0.5 || passedOnly ? "unknown" : score < 0.42 ? "weak" : score < 0.65 ? "mixed" : "strong";
    const rated = t.solved + t.partial + t.missed;
    const reasons = [
      rated && (t.missed || t.partial
        ? `${[t.missed && `missed ${t.missed}`, t.partial && `partly answered ${t.partial}`].filter(Boolean).join(" and ")} of ${plural(rated, "rated question")}`
        : `answered ${rated === 1 ? "the one rated question" : `all ${rated} rated questions`}`),
      t.quotes.length && `named as a gap in notes from ${listOf([...new Set(t.quotes.flatMap((q) => q.companies))])}`,
      t.failedRounds && `tested in ${plural(t.failedRounds, "round")} you didn't clear`,
      level !== "weak" && t.passedRounds && `tested in ${plural(t.passedRounds, "round")} you passed`,
    ].filter(Boolean) as string[];
    const why = passedOnly ? "Tested in rounds you passed. Rate the questions to be sure."
      : level === "unknown" ? "Not enough results yet. Rate the questions to find out." : listOf(reasons);
    return {
      topic, level, early: level !== "unknown" && t.weight < 2, rounds: t.rounds.size, questions: t.questions, companies: [...t.companies],
      solved: t.solved, partial: t.partial, missed: t.missed, unrated: t.questions - rated,
      why: why.charAt(0).toUpperCase() + why.slice(1) + (why.endsWith(".") ? "" : "."),
      quotes: t.quotes.slice(0, 3), practise: t.practise.slice(0, 5), urgency: (1 - score) * Math.log2(1 + t.rounds.size) * Math.min(1, t.weight),
    };
  }).sort((a, b) => b.rounds - a.rounds || b.questions - a.questions || a.topic.localeCompare(b.topic));

  const strip = (t: (typeof topics)[number]): TopicReport => {
    const { urgency, ...report } = t;
    void urgency;
    return report;
  };
  const focus = topics.filter((t) => t.level === "weak" || (t.level === "mixed" && t.missed + t.partial + t.quotes.length > 0))
    .sort((a, b) => Number(b.level === "weak") - Number(a.level === "weak") || Number(a.early) - Number(b.early) || b.urgency - a.urgency).map(strip);

  const roundTypes = ROUND_KEYS.flatMap((type): RoundTypeReport[] => {
    const of = rounds.filter((r) => r.roundType === type);
    if (!of.length) return [];
    const hard = of.flatMap((r) => r.difficulty ?? []);
    return [{
      type, label: roundMeta(type).label, total: of.length,
      passed: of.filter((r) => r.outcome === "passed").length, failed: of.filter((r) => r.outcome === "failed").length,
      waiting: of.filter((r) => r.outcome === "completed").length,
      avgDifficulty: hard.length ? Math.round((hard.reduce((s, n) => s + n, 0) / hard.length) * 10) / 10 : null,
    }];
  });

  const skills = questions.filter((q) => q.skill);
  const rated = skills.filter((q) => q.result).length;
  const allWeak = focus.filter((t) => t.level === "weak");
  // The headline names well-supported topics when there are any, else the early signs.
  const weak = allWeak.some((t) => !t.early) ? allWeak.filter((t) => !t.early) : allWeak;
  const blocker = [...roundTypes].filter((r) => r.failed >= 2 && r.failed > r.passed).sort((a, b) => b.failed - a.failed)[0];
  const headline = !rounds.length ? "No finished interviews yet"
    : weak.length ? `Work on ${listOf(weak.slice(0, 3).map((t) => t.topic))} first`
    : blocker ? `${blocker.label} is where you get stopped`
    : focus.length ? `${listOf(focus.slice(0, 2).map((t) => t.topic))} could be stronger`
    : rated || topics.some((t) => t.level === "strong") ? "No weak topic stands out" : "Rate your questions to find weak topics";
  const detail = !rounds.length ? "Add a round after your next interview, with the questions you were asked."
    : [
      `Based on ${plural(rounds.length, "finished round")} at ${plural(new Set(rounds.map((r) => r.company)).size, "company", "companies")}`,
      skills.length ? `, with ${rated} of ${plural(skills.length, "question")} rated.` : ". No questions recorded yet.",
      blocker && weak.length ? ` You most often get stopped at: ${blocker.label}, not cleared ${blocker.failed} of ${plural(blocker.passed + blocker.failed, "time")}.` : "",
    ].join("");

  return {
    rounds: rounds.length, companies: new Set(rounds.map((r) => r.company)).size,
    decided: rounds.filter((r) => r.outcome !== "completed").length, passed: rounds.filter((r) => r.outcome === "passed").length,
    asked: questions.length, rated, toRate: skills.length - rated, headline, detail, focus, topics: topics.map(strip), roundTypes, questions,
  };
}
