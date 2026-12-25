// Reads the text out of a LaTeX resume and edits single lines of it. Client-safe and pure.
//
// The source is never rebuilt: every line remembers where it sits in the file, and an edit replaces
// only those characters, so the layout, comments and everything else stay as they were.

export type LineKind = "summary" | "skills" | "bullet";
export type ResumeLine = {
  kind: LineKind;
  section: string;
  /** The job, project or degree the line belongs to; null for the summary and skills. */
  entry: string | null;
  /** The name of a skills row, such as "Backend". */
  label: string | null;
  text: string;
  /** Where the line's own text starts and ends in the source. */
  start: number;
  end: number;
  /** The whole item with its command and the comments above it, for moving it. */
  from: number;
  to: number;
};
/** A job, project or degree heading with everything written in it, e.g. a project's list of tools. */
export type ResumeEntry = { section: string; entry: string; text: string };
export type ParsedResume = { lines: ResumeLine[]; sections: string[]; entries: ResumeEntry[] };

/** Blanks comments with spaces, so every offset still points at the same place in the original. */
function blankComments(tex: string) {
  return tex.replace(/(^|[^\\])((?:\\\\)*)%[^\n]*/g, (m, a: string, b: string) => a + b + " ".repeat(m.length - a.length - b.length));
}

/** Index just past the brace group that opens at `open`, or -1. */
function closeOf(src: string, open: number) {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === "\\") { i++; continue; }
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return i + 1;
  }
  return -1;
}

/** The next `count` brace groups after `at`, as content ranges. */
function groupsAfter(src: string, at: number, count: number) {
  const out: { start: number; end: number }[] = [];
  let i = at;
  while (out.length < count) {
    while (/\s/.test(src[i] ?? "")) i++;
    if (src[i] !== "{") break;
    const end = closeOf(src, i);
    if (end < 0) break;
    out.push({ start: i + 1, end: end - 1 });
    i = end;
  }
  return { groups: out, end: i };
}

/** Where the text from `from` leaves the group it is in, or `to`. */
function leavesGroup(src: string, from: number, to: number) {
  for (let i = from, depth = 0; i < to; i++) {
    if (src[i] === "\\") i++;
    else if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth < 0) return i;
  }
  return to;
}

/** Where a row of text ends: at a line break, a new item or environment, or the end of its group. */
function endOfRow(src: string, from: number, to: number) {
  const stop = /\\\\|\n\s*\n|\\(?:begin|end|item)|\}/y;
  for (let i = from; i < to; i++) {
    stop.lastIndex = i;
    if (stop.test(src)) return i;
    if (src[i] === "\\") i++;
    else if (src[i] === "{") {
      const close = closeOf(src, i);
      if (close < 0 || close > to) return i;
      i = close - 1;
    }
  }
  return to;
}

/** True when taking this piece out leaves the rest of the file with matching braces and environments. */
function isWhole(raw: string) {
  const envs = (raw.match(/\\begin\s*\{/g) ?? []).length - (raw.match(/\\end\s*\{/g) ?? []).length;
  return envs === 0 && leavesGroup(raw, 0, raw.length) === raw.length && leavesGroup(raw + "}", 0, raw.length + 1) === raw.length;
}

const SYMBOLS: [RegExp, string][] = [
  [/\\rightarrow|\\to\b/g, "→"], [/\\times/g, "×"], [/\\sim/g, "~"], [/\\approx/g, "≈"], [/\\geq?\b/g, "≥"], [/\\leq?\b/g, "≤"],
  [/\\bullet|\\cdot/g, "·"], [/\\textbar(\{\})?/g, "|"], [/\\textasciitilde(\{\})?/g, "~"], [/\\ldots|\\dots/g, "…"],
];

/** LaTeX to the words a reader sees. */
export function plain(tex: string): string {
  let s = blankComments(tex).replace(/\\\\(\[[^\]]*\])?/g, " ");
  // Keep escaped characters out of the way of the brace handling below.
  s = s.replace(/\\([%&_#$])/g, (_, c: string) => String.fromCharCode(0xe000 + c.charCodeAt(0))).replace(/\\[{}]/g, "");
  for (const [re, to] of SYMBOLS) s = s.replace(re, to);
  s = s.replace(/\\(?:vspace|hspace|vskip|hskip|input|includegraphics|color|setlength|fontsize)\*?\s*(\{[^{}]*\})+/g, " ");
  s = s.replace(/\\(?:begin|end)\s*\{[^{}]*\}(\[[^\]]*\]|\{[^{}]*\})*/g, " ");
  s = s.replace(/\\href\s*\{[^{}]*\}/g, "").replace(/\\[a-zA-Z]+\*?\s*/g, "").replace(/\\[,;:! ]/g, " ");
  s = s.replace(/[{}$]/g, "").replace(/---/g, "—").replace(/--/g, "–").replace(/~(?!\d)/g, " ").replace(/``|''/g, '"');
  return s.replace(/[\ue000-\ue0ff]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xe000)).replace(/\s+/g, " ").trim();
}

/** Plain text to LaTeX. **Two stars** make bold text; everything else is escaped, so it can't run commands. */
export function toLatex(text: string): string {
  const esc = (s: string) => s
    .replace(/\\/g, "").replace(/([%&_#${}])/g, "\\$1").replace(/~/g, "$\\sim$").replace(/×/g, "$\\times$").replace(/→/g, "$\\rightarrow$")
    .replace(/≈/g, "$\\approx$").replace(/≥/g, "$\\ge$").replace(/≤/g, "$\\le$").replace(/—/g, "---").replace(/–/g, "--")
    .replace(/\|/g, "$|$").replace(/\^/g, "\\^{}").replace(/</g, "$<$").replace(/>/g, "$>$").replace(/…/g, "\\ldots{}").replace(/[\u0000-\u001f]/g, " ");
  return text.split(/(\*\*[^*]+\*\*)/).map((p) => (/^\*\*[^*]+\*\*$/.test(p) ? `\\textbf{${esc(p.slice(2, -2))}}` : esc(p))).join("");
}
export const withoutBold = (text: string) => text.replace(/\*\*/g, "");

const SKILLS = /skill|technolog|competenc|proficienc|areas? of expertise|\btech(?:nical)? stack\b|^\s*tools\s*$/i;
/** Environments whose name is followed by settings, not text, and how many. */
const SETTINGS: Record<string, number> = { tabular: 1, longtable: 1, multicols: 1, minipage: 1, tabularx: 2, "tabular*": 2 };
const FONT = /^\\(?:tiny|scriptsize|footnotesize|small|normalsize|large|noindent|centering|raggedright|sloppy|normalfont)\b\s*/;

type Range = { start: number; end: number };

/**
 * Skills written without bold labels: "React, Redis", "Backend: Node.js", or "Backend & Node.js" in a table.
 * Each range has balanced braces, so replacing one can't break the file.
 */
function plainRows(src: string, from: number, to: number): (Range & { label: string | null })[] {
  // Where one row stops and the next starts.
  const cuts: Range[] = [];
  const re = /\\\\(?:\[[^\]]*\])?|\n\s*\n|\\(?:item|par|newline|hline|toprule|midrule|bottomrule)\b(?:\[[^\]]*\])?|\\(begin|end)\s*\{([^{}]*)\}(?:\[[^\]]*\])?/g;
  re.lastIndex = from;
  for (let m = re.exec(src); m && m.index < to; m = re.exec(src)) {
    let end = m.index + m[0].length;
    if (m[1] === "begin" && SETTINGS[m[2]]) end = groupsAfter(src, end, SETTINGS[m[2]]).end;
    cuts.push({ start: m.index, end });
    re.lastIndex = end;
  }
  const open: number[] = [];
  for (let i = from; i < to; i++) {
    if (src[i] === "\\") i++;
    else if (src[i] === "{") open.push(i);
    else if (src[i] === "}" && open.pop() === undefined) cuts.push({ start: i, end: i + 1 });
  }
  // A brace is also a cut when its partner is in another row.
  const inside = (r: Range, i: number) => i >= r.start && i < r.end;
  const breaks = [...cuts];
  for (const i of open) breaks.push({ start: i, end: i + 1 });
  for (let i = from; i < to; i++) {
    if (src[i] === "\\") { i++; continue; }
    if (src[i] !== "{" || cuts.some((c) => inside(c, i))) continue;
    const end = closeOf(src, i);
    if (end > 0 && end <= to && cuts.some((c) => c.start > i && c.start < end)) breaks.push({ start: i, end: i + 1 }, { start: end - 1, end });
  }
  breaks.sort((a, b) => a.start - b.start);

  const rows: (Range & { label: string | null })[] = [];
  const add = (start: number, end: number, label: string | null) => {
    for (let m = FONT.exec(src.slice(start, end).trimStart()); m; m = FONT.exec(src.slice(start, end).trimStart())) start = end - src.slice(start, end).trimStart().length + m[0].length;
    if (/\p{L}/u.test(plain(src.slice(start, end)))) rows.push({ start, end, label });
  };
  const row = (start: number, end: number) => {
    const cells: Range[] = [];
    let at = start;
    for (let i = start; i < end; i++) {
      if (src[i] === "\\") i++;
      else if (src[i] === "{") i = Math.max(i, closeOf(src, i) - 1);
      else if (src[i] === "&") { cells.push({ start: at, end: i }); at = i + 1; }
    }
    cells.push({ start: at, end });
    const text = (c: Range) => plain(src.slice(c.start, c.end));
    if (cells.length === 2 && (/:$/.test(text(cells[0])) || text(cells[1]).includes(","))) {
      return add(cells[1].start, end, text(cells[0]).replace(/:$/, "").trim() || null);
    }
    if (cells.length > 1) return cells.forEach((c) => add(c.start, c.end, null));
    // "Backend: Node.js", with the label in italics or not. The colon in a link doesn't count.
    const m = src.slice(start, end).match(/^([^,:]{1,80}):(?=[\s}])[\s}]*/);
    const label = m ? plain(m[1]) : "";
    if (m && label && label.length <= 40) add(start + m[0].length, end, label);
    else add(start, end, null);
  };
  let at = from;
  for (const b of [...breaks, { start: to, end: to }]) {
    if (b.start > at) row(at, b.start);
    at = Math.max(at, b.end);
  }
  return rows;
}

/** Commands with these names aren't lines of the resume. */
const HEADINGS = /subheading|projectheading|cventry|entry$/i;

export function parseResume(tex: string): ParsedResume {
  const src = blankComments(tex);
  const begin = src.indexOf("\\begin{document}");
  const body = begin < 0 ? 0 : begin + "\\begin{document}".length;
  const stop = src.indexOf("\\end{document}") < 0 ? src.length : src.indexOf("\\end{document}");
  const lines: ResumeLine[] = [];
  const sections: string[] = [];
  const entries: ResumeEntry[] = [];

  const marks = [...src.slice(body, stop).matchAll(/\\section\*?\s*(?=\{)/g)].map((m) => {
    const g = groupsAfter(src, body + m.index + m[0].length, 1);
    return { at: body + m.index, name: g.groups[0] ? plain(src.slice(g.groups[0].start, g.groups[0].end)) : "", from: g.end };
  });

  marks.forEach((mark, n) => {
    const end = marks[n + 1]?.at ?? stop;
    sections.push(mark.name);
    const add = (l: Pick<ResumeLine, "kind" | "entry" | "label" | "start" | "end"> & { from?: number; to?: number }) => {
      let { start, end: e } = l;
      e = leavesGroup(src, start, e);
      for (;;) {
        while (start < e && /\s/.test(src[start])) start++;
        while (e > start && /\s/.test(src[e - 1])) e--;
        // \item{React} and \item\small{React}: the braces and the size stay when the words change.
        const open = src.slice(start, e).match(/^(?:\\(?:tiny|scriptsize|footnotesize|small|normalsize|large)\s*)?\{/)?.[0].length;
        if (!open || closeOf(src, start + open - 1) !== e) break;
        start += open;
        e--;
      }
      const text = plain(src.slice(start, e));
      if (text) lines.push({ section: mark.name, from: start, to: e, ...l, start, end: e, text });
    };

    const skills = SKILLS.test(mark.name);
    const plainSkills = (from: number, to: number) => {
      for (const r of plainRows(src, from, to)) add({ kind: "skills", entry: null, label: r.label, start: r.start, end: r.end });
    };
    if (skills) {
      // \textbf{Backend}{: Node.js, ...} or \textbf{Backend}: Node.js, ... \\ or \cvitem{Backend}{Node.js, ...}
      const rows = [...src.slice(mark.from, end).matchAll(/\\(textbf|cvitem|cvline|cvskill)\s*(?=\{)/g)].filter((m) => {
        if (m[1] !== "textbf") return true;
        // One bold word in a list, as in "React, \textbf{Node.js}, Redis", isn't a label.
        const before = src.slice(mark.from, mark.from + m.index);
        const after = src.slice(groupsAfter(src, mark.from + m.index + m[0].length, 1).end, end);
        return !/^\s*,/.test(after) && !/,\s*$/.test(before) && (/\\[a-zA-Z]+\*?[ \t]*$/.test(before) || !/[\p{L}\d)][ \t]*$/u.test(before));
      });
      const first = lines.length;
      let read = mark.from;
      rows.forEach((m, i) => {
        const from = mark.from + m.index;
        if (from < read) return; // bold text inside the row above
        const g = groupsAfter(src, from + m[0].length, 2);
        if (!g.groups[0]) return;
        const label = plain(src.slice(g.groups[0].start, g.groups[0].end)).replace(/:$/, "").trim();
        let range = g.groups[1];
        if (!range) {
          const rowEnd = rows[i + 1] ? mark.from + rows[i + 1].index : end;
          range = { start: g.end, end: endOfRow(src, g.end, rowEnd) };
        }
        const colon = src.slice(range.start, range.end).match(/^\s*[:&]?\s*/)![0].length;
        add({ kind: "skills", entry: null, label, start: range.start + colon, end: range.end });
        plainSkills(read, from);
        read = Math.max(g.end, range.end);
      });
      if (rows.length) {
        plainSkills(read, end);
        lines.push(...lines.splice(first).sort((a, b) => a.start - b.start));
        return;
      }
    }

    let entry: string | null = null;
    let last = mark.from;
    let found = 0;
    const re = /\\([a-zA-Z]+)\*?/g;
    re.lastIndex = mark.from;
    for (let m = re.exec(src); m && m.index < end; m = re.exec(src)) {
      const name = m[1];
      const after = m.index + m[0].length;
      if (HEADINGS.test(name) && !/list/i.test(name)) {
        const g = groupsAfter(src, after, 6);
        if (g.groups.length) {
          const first = plain(src.slice(g.groups[0].start, g.groups[0].end));
          entry = first.split("|")[0].trim() || first;
          entries.push({ section: mark.name, entry, text: g.groups.map((x) => plain(src.slice(x.start, x.end))).join(" · ") });
          last = re.lastIndex = g.end;
        }
      } else if (/^(resumeItem|resumeSubItem|cvitem|achievement)$/i.test(name) || name === "item") {
        const bare = name === "item";
        let range: { start: number; end: number } | undefined;
        let to = after;
        if (bare) {
          const next = src.slice(after, end).search(/\\item\b|\\end\s*\{|\\begin\s*\{/);
          to = leavesGroup(src, after, next < 0 ? end : after + next);
          range = { start: after, end: to };
        } else {
          const g = groupsAfter(src, after, 1);
          range = g.groups[0];
          to = g.end;
        }
        if (!range) continue;
        // Comments directly above an item belong to it.
        const gap = tex.slice(last, m.index);
        const lead = gap.match(/(?:^|\n)((?:[ \t]*%[^\n]*\n\s*)+)$/);
        const from = lead ? m.index - lead[1].trimStart().length : m.index;
        if (/^\s*$/.test(src.slice(range.start, range.end)) === false) {
          add({ kind: "bullet", entry, label: null, start: range.start, end: range.end, from, to });
          found++;
        }
        last = re.lastIndex = to;
      }
    }
    if (!found && skills) plainSkills(mark.from, end);
    else if (!found && /summary|objective|profile|about/i.test(mark.name)) {
      // The text sits in \small{...}, or straight in the section.
      const m = src.slice(mark.from, end).match(/\\small\s*(?=\{)/);
      const g = m ? groupsAfter(src, mark.from + m.index! + m[0].length, 1).groups[0] : null;
      add({ kind: "summary", entry: null, label: null, start: g?.start ?? mark.from, end: g?.end ?? end });
    }
  });
  return { lines, sections, entries };
}

export const sameText = (a: string, b: string) => fold(a) === fold(b);
/** Text without case, spacing and dash differences, for finding a quoted line again. */
export const fold = (s: string) => withoutBold(s).toLowerCase().replace(/[–—−]/g, "-").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim();

export type Edit =
  | { type: "replace"; before: string; after: string }
  /** Puts a line first within its own job or project. */
  | { type: "first"; before: string };

/** Applies one edit. Throws when the line isn't in the text any more. */
export function applyEdit(tex: string, edit: Edit): string {
  const { lines } = parseResume(tex);
  const line = lines.find((l) => sameText(l.text, edit.before));
  if (!line) throw new Error("That line isn't in this resume any more. Check the job again.");
  if (edit.type === "first") {
    const group = lines.filter((l) => l.kind === "bullet" && l.section === line.section && l.entry === line.entry);
    const i = group.indexOf(line);
    if (i <= 0) return tex;
    const moved = [group[i], ...group.slice(0, i)];
    // The items swap places; whatever sits between them stays.
    let out = tex.slice(0, group[0].from);
    for (let k = 0; k <= i; k++) out += tex.slice(moved[k].from, moved[k].to) + (k < i ? tex.slice(group[k].to, group[k + 1].from) : "");
    return out + tex.slice(group[i].to);
  }
  const after = edit.after.trim();
  if (!after) throw new Error("The new text is empty.");
  const raw = tex.slice(line.start, line.end);
  if (!isWhole(raw)) throw new Error("This line can't be changed here without breaking the resume's layout. Change it in the resume file instead.");
  let latex = toLatex(after);
  // A link keeps its address when its words are still there.
  for (const m of raw.matchAll(/\\href\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g)) {
    const words = toLatex(plain(m[2]));
    if (words && latex.includes(words)) latex = latex.replace(words, () => m[0]);
  }
  // "\item\small React": the new text mustn't join the command before it.
  const gap = /\\[a-zA-Z]+$/.test(tex.slice(0, line.start)) && /^[a-zA-Z]/.test(latex) ? " " : "";
  return tex.slice(0, line.start) + gap + latex + tex.slice(line.end);
}

/** Splits a skills row on commas, leaving "AWS (S3, Lambda)" whole. */
export function splitSkills(text: string): string[] {
  const out: string[] = [];
  let depth = 0, cur = "";
  for (const c of text) {
    if (c === "(") depth++;
    if (c === ")") depth--;
    if (c === "," && depth <= 0) { out.push(cur.trim()); cur = ""; } else cur += c;
  }
  out.push(cur.trim());
  return out.filter(Boolean);
}
