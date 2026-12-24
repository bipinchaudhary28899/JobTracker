// Run with: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { analyseInterviews, type IntelRound } from "../src/lib/interview-intel";
import { type AskedQuestion, questionsText, QuestionLogSchema, splitQuestions, syncQuestions } from "../src/lib/interview-questions";
import { canonicalTopic, detectTopics } from "../src/lib/interview-topics";

const q = (question: string, result: AskedQuestion["result"] = null, topic: string | null = null): AskedQuestion => ({ question, topic, result, notes: null });
let n = 0;
const round = (o: Partial<IntelRound> = {}): IntelRound => {
  const log = o.questionLog ?? [];
  return {
    id: `r${n++}`, applicationId: "a", company: "Acme", role: "SDE", roundType: "technical", title: null, at: null, outcome: "completed",
    difficulty: null, topics: [], questions: questionsText(log), questionLog: log, performanceNotes: null, feedback: null, nextSteps: null,
    interviewerName: null, interviewerRole: null, interviewerLinkedin: null, interviewerNotes: null, ...o,
  };
};
const topic = (rounds: IntelRound[], name: string) => analyseInterviews(rounds).topics.find((t) => t.topic === name);

test("splits questions from lines, bullets, inline numbers and semicolons", () => {
  assert.deepEqual(splitQuestions("What is a closure?\n\nExplain the event loop"), ["What is a closure?", "Explain the event loop"]);
  assert.deepEqual(splitQuestions("1. LRU cache\n   with O(1) get\n2) Two sum"), ["LRU cache with O(1) get", "Two sum"]);
  assert.deepEqual(splitQuestions("1. LRU cache 2. Two sum"), ["LRU cache", "Two sum"]);
  assert.deepEqual(splitQuestions("Number of islands; LRU cache"), ["Number of islands", "LRU cache"]);
  assert.deepEqual(splitQuestions("2 DSA problems in 90 min"), ["2 DSA problems in 90 min"]);
  assert.deepEqual(splitQuestions(null), []);
});

test("editing the plain text keeps the ratings of questions still there", () => {
  const log = [q("What is a closure?", "missed", "JavaScript"), q("Two sum", "solved")];
  const synced = syncQuestions("Two sum\nwhat is a closure?\nEvent loop", log);
  assert.deepEqual(synced.map((x) => x.result), ["solved", "missed", null]);
  assert.equal(synced[1].topic, "JavaScript");
  assert.deepEqual(syncQuestions(null, log), []);
});

test("a question containing a semicolon survives a round trip", () => {
  const log = [q("Explain for(;;) loops; then rewrite one", "solved")];
  assert.deepEqual(syncQuestions(questionsText(log), log), log);
});

test("blank rows are dropped and line breaks removed when saving", () => {
  const log = QuestionLogSchema.parse([{ question: "  " }, { question: "a\n b", topic: "", result: "" }]);
  assert.deepEqual(log, [q("a b")]);
  assert.throws(() => QuestionLogSchema.parse([{ question: "x", result: "great" }]));
});

test("topics: detection, spelling and no false hits on everyday words", () => {
  assert.equal(detectTopics("How does useEffect cleanup work?")[0], "React");
  assert.equal(detectTopics("Explain closures and the event loop")[0], "JavaScript");
  assert.equal(detectTopics("Design a URL shortener at 10k RPS")[0], "URL shortener");
  assert.equal(detectTopics("Design a notification service")[0], "System design");
  assert.equal(detectTopics("What is middleware in Express?")[0], "Node.js");
  assert.deepEqual(detectTopics("How would you react to a missed deadline?"), []);
  assert.deepEqual(detectTopics("Rest of the round was casual"), []);
  assert.equal(detectTopics("Objection handling role play", ["Role play"])[0], "Role play");
  assert.equal(canonicalTopic(" reactjs "), "React");
  assert.equal(canonicalTopic("Kubernetes operators"), "Kubernetes operators");
});

test("a topic missed at several companies is weak and comes first", () => {
  const rounds = [
    round({ company: "A", questionLog: [q("Explain closures", "missed"), q("useMemo vs useCallback", "solved")] }),
    round({ company: "B", questionLog: [q("Event loop order", "missed"), q("React keys", "solved")] }),
  ];
  const r = analyseInterviews(rounds);
  assert.equal(r.focus[0].topic, "JavaScript");
  assert.equal(r.focus[0].early, false);
  assert.deepEqual(r.focus[0].companies, ["A", "B"]);
  assert.equal(r.focus[0].practise.length, 2);
  assert.match(r.focus[0].why, /^Missed 2 of 2 rated questions\.$/);
  assert.equal(r.topics.find((t) => t.topic === "React")!.level, "strong");
  assert.match(r.headline, /JavaScript/);
});

test("one missed question is marked as an early sign", () => {
  const t = topic([round({ questionLog: [q("Explain closures", "missed")] })], "JavaScript")!;
  assert.equal(t.level, "weak");
  assert.equal(t.early, true);
});

test("a well-supported weak topic comes before an early sign", () => {
  const r = analyseInterviews([
    round({ questionLog: [q("Explain closures", "missed")] }),
    ...[1, 2, 3].map(() => round({ questionLog: [q("SQL joins", "missed")] })),
  ]);
  assert.deepEqual(r.focus.map((t) => t.topic), ["SQL", "JavaScript"]);
  assert.equal(r.headline, "Work on SQL first");
});

test("unrated questions count as asked but prove nothing", () => {
  const r = analyseInterviews([round({ questionLog: [q("Explain closures")] })]);
  assert.equal(r.topics[0].level, "unknown");
  assert.equal(r.topics[0].unrated, 1);
  assert.equal(r.focus.length, 0);
  assert.equal(r.headline, "Rate your questions to find weak topics");
});

test("one failed round with many topics doesn't make them all weak", () => {
  const r = analyseInterviews([round({ outcome: "failed", topics: ["Trees", "Heaps", "Graphs"] })]);
  assert.ok(r.topics.every((t) => t.level === "unknown"));
  const twice = [1, 2].map(() => round({ outcome: "failed", topics: ["Trees", "Heaps", "Graphs"] }));
  assert.equal(topic(twice, "Trees")!.level, "weak");
});

test("rated questions outweigh the result of the round", () => {
  const t = topic([round({ outcome: "failed", topics: ["React"], questionLog: [q("React keys", "solved", "React")] })], "React")!;
  assert.equal(t.level, "strong");
});

test("passing rounds alone doesn't make a topic strong", () => {
  const t = topic([1, 2, 3].map(() => round({ outcome: "passed", topics: ["Graphs"] })), "Graphs")!;
  assert.equal(t.level, "unknown");
  assert.match(t.why, /rounds you passed/);
});

test("criticism that names a topic counts, praise doesn't", () => {
  const t = topic([round({ company: "Groww", feedback: "Good on React. Needs deeper system design depth." })], "System design")!;
  assert.equal(t.level, "weak");
  assert.deepEqual(t.quotes, [{ companies: ["Groww"], text: "Needs deeper system design depth." }]);
  assert.equal(topic([round({ feedback: "Good on React. Needs deeper system design depth." })], "React"), undefined);
});

test("upcoming and cancelled rounds are left out; salary talk is never a weak area", () => {
  assert.equal(analyseInterviews([round({ outcome: "scheduled", questionLog: [q("Closures")] }), round({ outcome: "cancelled" })]).rounds, 0);
  const r = analyseInterviews([round({ questionLog: [q("Current CTC and notice period?", "missed")] })]);
  assert.deepEqual([r.topics.length, r.focus.length, r.asked, r.toRate], [0, 0, 1, 0]);
});

test("names the round type where the student gets stopped", () => {
  const r = analyseInterviews([1, 2].map(() => round({ outcome: "failed", roundType: "hld" })));
  assert.match(r.headline, /HLD \/ system design is where you get stopped/);
  assert.deepEqual(r.roundTypes.map((x) => [x.type, x.failed]), [["hld", 2]]);
});
