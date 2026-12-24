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
      while (start < e && /\s/.test(src[start])) start++;
      while (e > start && /\s/.test(src[e - 1])) e--;
      const text = plain(src.slice(start, e));
      if (text) lines.push({ section: mark.name, from: start, to: e, ...l, start, end: e, text });
    };

    if (/skill|technolog|competenc/i.test(mark.name)) {
      // \textbf{Backend}{: Node.js, ...} or \textbf{Backend}: Node.js, ... \\
      const rows = [...src.slice(mark.from, end).matchAll(/\\textbf\s*(?=\{)/g)];
      rows.forEach((m, i) => {
        const at = mark.from + m.index + m[0].length;
        const g = groupsAfter(src, at, 2);
        if (!g.groups[0]) return;
        const label = plain(src.slice(g.groups[0].start, g.groups[0].end)).replace(/:$/, "").trim();
        let range = g.groups[1];
        if (!range) {
          const rowEnd = rows[i + 1] ? mark.from + rows[i + 1].index : end;
          const br = src.slice(g.end, rowEnd).search(/\\\\|\n\s*\n|\\end|\\item|\}/);
          range = { start: g.end, end: br < 0 ? rowEnd : g.end + br };
        }
        const colon = src.slice(range.start, range.end).match(/^\s*:?\s*/)![0].length;
        add({ kind: "skills", entry: null, label, start: range.start + colon, end: range.end });
      });
      if (rows.length) return;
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
          to = next < 0 ? end : after + next;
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
    if (!found && /summary|objective|profile|about/i.test(mark.name)) {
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
  let latex = toLatex(after);
  // A link keeps its address when its words are still there.
  for (const m of raw.matchAll(/\\href\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g)) {
    const words = toLatex(plain(m[2]));
    if (words && latex.includes(words)) latex = latex.replace(words, () => m[0]);
  }
  return tex.slice(0, line.start) + latex + tex.slice(line.end);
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
