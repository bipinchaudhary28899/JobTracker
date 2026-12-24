// What changed between two resume texts, line by line, and why. Client-safe and pure.
import { numbersIn, unsupported, type Evidence } from "@/lib/resume-grounding";
import { skillsIn } from "@/lib/resume-skills";
import { fold, parseResume, splitSkills, type ResumeLine } from "@/lib/resume-text";

/** The recorded reason for one edited line, kept with the version that made it. */
export type ChangeNote = { before: string; after: string; reason: string; evidence: Evidence[]; by?: string | null };
export type Word = { text: string; op: "same" | "added" | "removed" };
export type DiffRow = {
  op: "same" | "added" | "removed" | "changed" | "moved";
  label: string | null;
  before: string | null;
  after: string | null;
  words: Word[];
  /** What is different, worked out from the two texts. */
  what: string;
  /** Reasons that were recorded when the change was made. */
  why: ChangeNote[];
  /** Facts in the new text that neither the profile, the base resume nor the old line contains. */
  unbacked: string[];
};
export type DiffGroup = { section: string; entry: string | null; rows: DiffRow[] };
export type ResumeDiff = {
  groups: DiffGroup[];
  counts: { added: number; removed: number; changed: number; moved: number };
  same: number;
  /** The files differ, but not in any words: spacing, comments or formatting. */
  layoutOnly: boolean;
};

export function wordDiff(a: string, b: string): Word[] {
  const x = a.split(" ").filter(Boolean), y = b.split(" ").filter(Boolean);
  const w = y.length + 1;
  const t = new Uint16Array((x.length + 1) * w);
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--)
    t[i * w + j] = x[i] === y[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
  const out: Word[] = [];
  const push = (text: string, op: Word["op"]) => {
    const last = out[out.length - 1];
    if (last?.op === op) last.text += ` ${text}`; else out.push({ text, op });
  };
  let i = 0, j = 0;
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) { push(x[i], "same"); i++; j++; }
    else if (j >= y.length || (i < x.length && t[(i + 1) * w + j] >= t[i * w + j + 1])) push(x[i++], "removed");
    else push(y[j++], "added");
  }
  return out;
}

const bag = (s: string) => new Set(fold(s).match(/[a-z0-9+#.]+/g) ?? []);
function likeness(a: string, b: string) {
  const x = bag(a), y = bag(b);
  let n = 0;
  for (const w of x) if (y.has(w)) n++;
  return x.size + y.size ? (2 * n) / (x.size + y.size) : 0;
}

/**
 * Indexes that are out of order, i.e. not in the longest rising run. When two lines swapped, either
 * could be called moved: >= settles it on the one that went up, which is the one somebody chose.
 */
function outOfOrder(seq: number[]): Set<number> {
  const best = seq.map(() => 1), prev = seq.map(() => -1);
  let end = -1;
  seq.forEach((v, i) => {
    for (let k = 0; k < i; k++) if (seq[k] < v && best[k] + 1 >= best[i]) { best[i] = best[k] + 1; prev[i] = k; }
    if (end < 0 || best[i] >= best[end]) end = i;
  });
  const keep = new Set<number>();
  for (let i = end; i >= 0; i = prev[i]) keep.add(i);
  return new Set(seq.map((_, i) => i).filter((i) => !keep.has(i)));
}

function describe(kind: ResumeLine["kind"], a: string, b: string): string {
  const parts: string[] = [];
  if (kind === "skills") {
    const x = splitSkills(a), y = splitSkills(b);
    const has = (l: string[], s: string) => l.some((o) => fold(o) === fold(s));
    const plus = y.filter((s) => !has(x, s)), minus = x.filter((s) => !has(y, s));
    if (plus.length) parts.push(`Adds ${plus.join(", ")}`);
    if (minus.length) parts.push(`Drops ${minus.join(", ")}`);
    if (outOfOrder(y.filter((s) => has(x, s)).map((s) => x.findIndex((o) => fold(o) === fold(s)))).size) parts.push("Reordered");
  } else {
    const minusOf = (p: string[], q: string[]) => p.filter((s) => !q.includes(s));
    const [sa, sb] = [skillsIn(a).map((s) => s.name), skillsIn(b).map((s) => s.name)];
    const [na, nb] = [numbersIn(a), numbersIn(b)];
    const plus = [...minusOf(sb, sa), ...minusOf(nb, na)], minus = [...minusOf(sa, sb), ...minusOf(na, nb)];
    if (plus.length) parts.push(`Now mentions ${plus.join(", ")}`);
    if (minus.length) parts.push(`No longer mentions ${minus.join(", ")}`);
  }
  return parts.join(". ") || "Reworded";
}

/** `facts` is the text of the profile and base resume; leave it out to skip that check. */
export function diffResumes(before: string, after: string, notes: ChangeNote[] = [], facts?: string): ResumeDiff {
  const a = parseResume(before).lines, b = parseResume(after).lines;
  const pair = new Map<ResumeLine, ResumeLine>();
  const used = new Set<ResumeLine>();
  const link = (y: ResumeLine, x: ResumeLine | undefined) => { if (x) { pair.set(y, x); used.add(x); } };
  const sameKind = (x: ResumeLine, y: ResumeLine) => !used.has(x) && x.kind === y.kind && x.section === y.section;
  // The same words first, then the closest line of the same job, best fit first.
  for (const y of b) link(y, a.find((x) => sameKind(x, y) && x.entry === y.entry && x.label === y.label && fold(x.text) === fold(y.text)));
  const close = b.filter((y) => !pair.has(y)).flatMap((y) => a.filter((x) => sameKind(x, y) && x.entry === y.entry)
    .map((x) => ({ x, y, s: y.kind === "summary" ? 1 : likeness(x.text, y.text) + (x.label && x.label === y.label ? 0.5 : 0) })))
    .filter((c) => c.s >= 0.4).sort((p, q) => q.s - p.s);
  for (const c of close) if (!used.has(c.x) && !pair.has(c.y)) link(c.y, c.x);

  const key = (l: ResumeLine) => `${l.section}\n${l.entry ?? ""}`;
  const keys = [...new Set([...b.map(key), ...a.map(key)])];
  const counts = { added: 0, removed: 0, changed: 0, moved: 0 };
  let same = 0;
  const why = (x: string | null, y: string | null) => notes.filter((n) => (y !== null && fold(n.after) === fold(y)) || (x !== null && fold(n.before) === fold(x)));
  const check = (y: string, x: string) => (facts === undefined ? [] : unsupported(y, `${facts}\n${x}`));

  const groups = keys.map((k): DiffGroup => {
    const mine = b.filter((l) => key(l) === k), old = a.filter((l) => key(l) === k);
    const paired = mine.filter((y) => pair.has(y));
    const shifted = outOfOrder(paired.map((y) => old.indexOf(pair.get(y)!)));
    const rows: DiffRow[] = mine.map((y) => {
      const x = pair.get(y);
      if (!x) {
        counts.added++;
        return { op: "added", label: y.label, before: null, after: y.text, words: [{ text: y.text, op: "added" }], what: "New line", why: why(null, y.text), unbacked: check(y.text, "") };
      }
      const moved = shifted.has(paired.indexOf(y));
      const relabelled = x.label !== y.label ? `Row renamed from “${x.label}”` : "";
      if (fold(x.text) === fold(y.text) && !relabelled) {
        if (!moved) { same++; return { op: "same", label: y.label, before: x.text, after: y.text, words: [], what: "", why: [], unbacked: [] }; }
        counts.moved++;
        return { op: "moved", label: y.label, before: x.text, after: y.text, words: [{ text: y.text, op: "same" }], what: "Same words, new position", why: why(x.text, y.text), unbacked: [] };
      }
      counts.changed++;
      const what = [fold(x.text) === fold(y.text) ? "" : describe(y.kind, x.text, y.text), relabelled, moved ? "Moved" : ""].filter(Boolean).join(". ");
      return { op: "changed", label: y.label, before: x.text, after: y.text, words: wordDiff(x.text, y.text), what, why: why(x.text, y.text), unbacked: check(y.text, x.text) };
    });
    for (const x of old) if (!used.has(x)) {
      counts.removed++;
      rows.push({ op: "removed", label: x.label, before: x.text, after: null, words: [{ text: x.text, op: "removed" }], what: "Line removed", why: why(x.text, null), unbacked: [] });
    }
    return { section: (mine[0] ?? old[0]).section, entry: (mine[0] ?? old[0]).entry, rows };
  });
  const changes = counts.added + counts.removed + counts.changed + counts.moved;
  return { groups, counts, same, layoutOnly: changes === 0 && before !== after };
}
