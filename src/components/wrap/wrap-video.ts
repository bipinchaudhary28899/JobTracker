// Draws one frame of the year wrap on a 1080 x 1920 canvas. Everything is worked out from the time alone, so
// the player, the saved video and the summary picture are all the same drawing. Scenes, words and timing are in
// src/lib/wrap.ts; movement follows the music (one beat = BEAT seconds).

import { BAR, BEAT, compareFor, doorsFor, LENGTH, monthName, quotesFor, sceneAt, type SceneKey, TIMELINE, type WrapData } from "@/lib/wrap";

export const W = 1080;
export const H = 1920;

type Ctx = CanvasRenderingContext2D;
export type Assets = { font: string; logo: HTMLImageElement | null };
type Frame = { c: Ctx; d: WrapData; a: Assets; /** Seconds into the scene. */ t: number; /** Seconds into the video. */ now: number };

const INK = "#0A0A0A", PAPER = "#F7F6F2", GREEN = "#2BFF88", VIOLET = "#5A2BFF", YELLOW = "#FFDB3A", CORAL = "#FF5338", PINK = "#FF9BE0", BLUE = "#2F6BFF";
const M = 84; // side margin
const WIPE = 0.32; // seconds a scene takes to cover the one before

// ------------------------------------------------------------------ helpers

const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const mix = (a: number, b: number, p: number) => a + (b - a) * p;
/** 0 to 1 while `t` goes from `from` to `from + len`. */
const prog = (t: number, from: number, len: number) => clamp((t - from) / len);
const out = (p: number) => 1 - (1 - p) ** 3;
const slam = (p: number) => (p <= 0 ? 0 : p >= 1 ? 1 : 1 + 2.2 * (p - 1) ** 3 + 1.2 * (p - 1) ** 2);
/** 1 on every beat, falling to 0 before the next. */
const pulse = (now: number) => Math.exp(-((now / BEAT) % 1) * 4.5);
const num = (n: number) => n.toLocaleString("en-IN");
/** Always the same "random" number for the same input, so every frame agrees. */
const rand = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

const setFont = (f: Frame, size: number, weight = 900) => { f.c.font = `${weight} ${size}px ${f.a.font}`; f.c.letterSpacing = `${(-size * 0.035).toFixed(1)}px`; };
/** The largest size up to `max` at which `text` is no wider than `width`. */
function fit(f: Frame, text: string, max: number, width = W - M * 2, weight = 900) {
  setFont(f, max, weight);
  const w = f.c.measureText(text).width;
  return w > width ? (max * width) / w : max;
}
type TextOpts = { size: number; color: string; weight?: number; align?: CanvasTextAlign; scale?: number; rotate?: number; alpha?: number; outline?: number };
/** Text centred on `y` (by its capitals), scaled and turned about its own anchor. */
function text(f: Frame, s: string, x: number, y: number, o: TextOpts) {
  const { c } = f;
  if (o.alpha === 0 || o.scale === 0) return;
  c.save();
  c.translate(x, y);
  if (o.rotate) c.rotate(o.rotate);
  if (o.scale !== undefined) c.scale(o.scale, o.scale);
  if (o.alpha !== undefined) c.globalAlpha *= o.alpha;
  setFont(f, o.size, o.weight);
  c.textAlign = o.align ?? "left";
  c.textBaseline = "alphabetic";
  if (o.outline) { c.lineWidth = o.outline; c.lineJoin = "round"; c.strokeStyle = o.color; c.strokeText(s, 0, o.size * 0.36); }
  else { c.fillStyle = o.color; c.fillText(s, 0, o.size * 0.36); }
  c.restore();
}
/** Text that rises into place from behind an invisible edge. */
function rise(f: Frame, s: string, x: number, y: number, from: number, o: TextOpts) {
  const p = out(prog(f.t, from, 0.32));
  if (p <= 0) return;
  f.c.save();
  f.c.beginPath();
  f.c.rect(0, y - o.size * 0.62, W, o.size * 1.24);
  f.c.clip();
  text(f, s, x, y + (1 - p) * o.size * 1.25, o);
  f.c.restore();
}
function fill(f: Frame, color: string) { f.c.fillStyle = color; f.c.fillRect(0, 0, W, H); }
function box(f: Frame, x: number, y: number, w: number, h: number, r: number, color: string) {
  if (w <= 0 || h <= 0) return;
  f.c.fillStyle = color;
  f.c.beginPath();
  f.c.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
  f.c.fill();
}
/** Turning rays from a point. */
function rays(f: Frame, x: number, y: number, color: string, count = 14, speed = 0.35) {
  const { c } = f;
  c.save(); c.translate(x, y); c.rotate(f.now * speed); c.fillStyle = color; c.beginPath();
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2, half = Math.PI / count / 2;
    c.moveTo(0, 0); c.lineTo(Math.cos(a - half) * 2600, Math.sin(a - half) * 2600); c.lineTo(Math.cos(a + half) * 2600, Math.sin(a + half) * 2600);
  }
  c.fill(); c.restore();
}
function rings(f: Frame, x: number, y: number, color: string, gap: number, width: number) {
  const { c } = f;
  c.strokeStyle = color; c.lineWidth = width + pulse(f.now) * width * 0.6;
  for (let r = ((f.now / BEAT) % 1) * gap; r < 2000; r += gap) { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke(); }
}

// ------------------------------------------------------------------ scenes

/** One digit of the year per beat, then the title. */
function intro(f: Frame) {
  const { d, t, now } = f;
  fill(f, INK);
  const colors = [[GREEN, INK], [VIOLET, PAPER], [CORAL, INK], [YELLOW, INK]];
  String(d.year).split("").forEach((ch, i) => {
    const p = slam(prog(t, i * BEAT, 0.3));
    if (p <= 0) return;
    const x = (i % 2) * (W / 2), y = Math.floor(i / 2) * (H / 2);
    f.c.save();
    f.c.beginPath(); f.c.rect(x, y, W / 2, H / 2); f.c.clip();
    f.c.fillStyle = colors[i][0];
    const h = (H / 2) * Math.min(1, out(prog(t, i * BEAT, 0.16)));
    f.c.fillRect(x, i < 2 ? y : y + H / 2 - h, W / 2, h);
    text(f, ch, x + W / 4, y + H / 4, { size: 760, color: colors[i][1], align: "center", scale: p * (1 + pulse(now) * 0.05), rotate: (1 - Math.min(p, 1)) * (i % 2 ? 0.5 : -0.5) });
    f.c.restore();
  });
  const u = t - BAR;
  if (u < 0) return;
  // The title opens from the middle.
  const r = out(prog(u, 0, 0.35)) * 1200;
  f.c.save(); f.c.beginPath(); f.c.arc(W / 2, H / 2, r, 0, Math.PI * 2); f.c.clip();
  fill(f, GREEN);
  rays(f, W / 2, H / 2, "rgba(10,10,10,0.07)");
  const g = { ...f, t: u };
  const name = `${d.firstName}'s`;
  rise(g, name, M, 640, 0.12, { size: fit(f, name, 190), color: INK });
  rise(g, String(d.year), M, 900, 0.12 + BEAT / 2, { size: fit(f, String(d.year), 460), color: INK });
  rise(g, "job hunt", M, 1180, 0.12 + BEAT, { size: fit(f, "job hunt", 300), color: INK });
  const p = slam(prog(u, BEAT * 2, 0.3));
  if (p > 0) {
    f.c.save(); f.c.translate(W / 2, 1450); f.c.rotate(-0.05); f.c.scale(p, p);
    box(f, -(W - M * 2) / 2, -105, W - M * 2, 210, 40, INK);
    text(f, "wrapped up", 0, 0, { size: fit(f, "wrapped up", 150, W - M * 2 - 100), color: GREEN, align: "center" });
    f.c.restore();
  }
  f.c.restore();
}

/** Counting up, with the applications themselves flying past. */
function applications(f: Frame) {
  const { c, d, t, now } = f;
  const n = d.numbers.applications;
  fill(f, GREEN);
  const cards = Math.min(26, Math.max(6, n));
  for (let i = 0; i < cards; i++) {
    const speed = 420 + rand(i) * 620, x = rand(i + 40) * W, y = H + 260 - (((t + 1) * speed + rand(i + 80) * 2400) % 2500), s = 0.7 + rand(i + 9) * 0.7;
    c.save(); c.translate(x, y); c.rotate((rand(i + 20) - 0.5) * 0.7 + Math.sin(now * 2 + i) * 0.08); c.scale(s, s);
    box(f, -90, -118, 180, 236, 20, "#12D86B");
    box(f, -62, -86, 52, 52, 26, GREEN);
    for (let l = 0; l < 3; l++) box(f, -62, -10 + l * 34, l === 2 ? 76 : 124, 14, 7, GREEN);
    c.restore();
  }
  rise(f, "You sent", M, 480, 0.1, { size: 130, color: INK });
  const shown = num(Math.round(n * out(prog(t, 0.1, BEAT * 3))));
  const size = fit(f, num(n), 620);
  text(f, shown, W / 2, 850, { size, color: INK, align: "center", scale: slam(prog(t, 0.06, 0.3)) * (1 + pulse(now) * 0.045) });
  rise(f, n === 1 ? "application" : "applications", M, 1190, BEAT, { size: fit(f, "applications", 220), color: INK });
  const p = out(prog(t, BAR, 0.3));
  if (p > 0) {
    box(f, 0, H - 480 * p, W, 500, 0, INK);
    const k = d.numbers.companies, line = `to ${num(k)} ${k === 1 ? "company" : "companies"}`;
    text(f, line, M, H - 480 * p + 220, { size: fit(f, line, 150), color: GREEN, scale: 1 + pulse(now) * 0.015 });
  }
}

/** The first quote, stacked word by word. */
function quote(f: Frame) {
  const { d, t, now } = f;
  fill(f, VIOLET);
  rays(f, W * 0.8, H * 0.18, "rgba(255,255,255,0.08)", 18, 0.6);
  const words = quotesFor(d)[0].split(" ");
  const lines: string[] = [];
  for (const w of words) { // short words share a line
    const last = lines[lines.length - 1];
    if (last && last.length + w.length <= 7) lines[lines.length - 1] = `${last} ${w}`;
    else lines.push(w);
  }
  const sizes = lines.map((l) => fit(f, l, 330));
  const tall = sizes.reduce((s, x) => s + x * 0.92, 0);
  let y = H / 2 - tall / 2;
  lines.forEach((l, i) => {
    y += (sizes[i] * 0.92) / 2;
    const p = slam(prog(t, 0.1 + i * BEAT * 0.5, 0.24));
    text(f, l, M - (1 - Math.min(p, 1)) * 500, y, { size: sizes[i], color: i === lines.length - 1 ? GREEN : PAPER, alpha: clamp(p * 2), scale: 1 + pulse(now) * 0.02 });
    y += (sizes[i] * 0.92) / 2;
  });
}

/** Twelve bars; the best month wins. */
function months(f: Frame) {
  const { c, d, t, now } = f;
  fill(f, YELLOW);
  rings(f, W / 2, 1500, "rgba(10,10,10,0.05)", 190, 26);
  const most = Math.max(...d.months), top = d.months.indexOf(most), name = monthName(top);
  rise(f, "Your biggest month", M, 330, 0.1, { size: fit(f, "Your biggest month", 110), color: INK });
  text(f, name, M, 540, { size: fit(f, name, 300), color: CORAL, scale: slam(prog(t, BEAT, 0.3)) * (1 + pulse(now) * 0.02) });
  const gap = 14, bw = (W - M * 2 - gap * 11) / 12, base = 1430, tall = 540;
  d.months.forEach((n, i) => {
    const p = slam(prog(t, 0.2 + i * 0.06, 0.4)), x = M + i * (bw + gap), hit = i === top;
    const h = Math.max(14, (n / most) * tall) * p * (hit ? 1 + pulse(now) * 0.04 : 1);
    box(f, x, base - h, bw, h, 16, hit ? CORAL : INK);
    text(f, monthName(i)[0], x + bw / 2, base + 48, { size: 44, color: INK, align: "center", weight: 800 });
    if (hit) text(f, num(Math.round(n * out(prog(t, 0.3, 0.9)))), clamp(x + bw / 2, 150, W - 150), base - h - 62, { size: 104, color: INK, align: "center", alpha: clamp(p) });
  });
  const p = slam(prog(t, BAR, 0.3));
  if (p > 0) {
    c.save(); c.translate(W / 2, 1670); c.rotate(-0.03); c.scale(p, p);
    box(f, -(W - M) / 2, -95, W - M, 190, 95, INK);
    const line = `Best day: ${num(d.numbers.best_day)} on ${d.bestDayOn}`;
    text(f, line, 0, 0, { size: fit(f, line, 92, W - M * 2 - 90, 800), color: YELLOW, align: "center", weight: 800 });
    c.restore();
  }
}

/** Every day of the year as a tile; the active ones light up in order. */
function days(f: Frame) {
  const { c, d, t, now } = f;
  fill(f, INK);
  const cols = 14, gap = 10, cell = (W - 40 - gap * (cols - 1)) / cols, rows = Math.ceil(d.daysInYear / cols);
  const y0 = (H - rows * (cell + gap)) / 2;
  const on = new Set(d.activeOn), reach = out(prog(t, 0.05, BAR * 0.95)) * (d.daysInYear + 26); // 26 more, so the last days stop flashing too
  for (let i = 0; i < d.daysInYear; i++) {
    const x = 20 + (i % cols) * (cell + gap), y = y0 + Math.floor(i / cols) * (cell + gap), lit = on.has(i) && i <= reach;
    const flash = lit ? clamp(1 - (reach - i) / 26) : 0;
    box(f, x - flash * 6, y - flash * 6, cell + flash * 12, cell + flash * 12, 14, lit ? (flash > 0.5 ? PAPER : [GREEN, "#17C964", "#0E9F4E"][Math.floor(rand(i) * 3)]) : "#1B1C1E");
  }
  const p = out(prog(t, BAR * 0.5, 0.3)), n = d.numbers.active_days;
  if (p > 0) {
    c.save(); c.translate(0, (1 - p) * 900);
    box(f, 60, 560, W - 120, t > BAR ? 800 : 520, 56, PAPER);
    text(f, num(Math.round(n * out(prog(t, BAR * 0.5, 0.8)))), W / 2, 740, { size: fit(f, num(n), 330, W - 280), color: INK, align: "center", scale: 1 + pulse(now) * 0.04 });
    const line = n === 1 ? "day you showed up" : "days you showed up";
    text(f, line, W / 2, 970, { size: fit(f, line, 96, W - 240, 800), color: INK, align: "center", weight: 800 });
    c.restore();
  }
  const q = slam(prog(t, BAR, 0.3)), s = d.numbers.streak;
  if (q > 0) {
    c.save(); c.translate(W / 2, 1200); c.scale(q, q);
    box(f, -(W - 220) / 2, -100, W - 220, 200, 44, CORAL);
    const line = s > 1 ? `${num(s)} days in a row` : "One day at a time";
    text(f, line, 0, 0, { size: fit(f, line, 110, W - 320), color: INK, align: "center" });
    c.restore();
  }
}

/** The second quote: one word a beat, the whole screen each, then all together. */
function words(f: Frame) {
  const { d, t, now } = f;
  const list = quotesFor(d)[1].split(" "), beat = Math.min(3, Math.floor(t / BEAT));
  const looks = [[CORAL, INK], [PAPER, INK], [VIOLET, PAPER], [INK, GREEN]];
  fill(f, looks[beat][0]);
  const u = t - beat * BEAT, color = looks[beat][1];
  if (beat < list.length) {
    const w = list[beat], size = fit(f, w, 620);
    for (let k = -3; k <= 3; k++) if (k) text(f, w, W / 2, H / 2 + k * size * 0.86 * out(prog(u, 0.04, 0.25)), { size, color, align: "center", outline: 5, alpha: 0.55 - Math.abs(k) * 0.12 });
    text(f, w, W / 2, H / 2, { size, color, align: "center", scale: mix(1.7, 1, out(prog(u, 0, 0.16))) });
  } else {
    list.forEach((w, i) => text(f, w, W / 2, H / 2 + (i - (list.length - 1) / 2) * 270, { size: fit(f, w, 290), color: i === list.length - 1 ? GREEN : PAPER, align: "center", scale: slam(prog(u, i * 0.04, 0.2)) * (1 + pulse(now) * 0.03) }));
  }
}

/** Results, one band per two beats. */
function doors(f: Frame) {
  const { c, d, t, now } = f;
  fill(f, PINK);
  rings(f, W, 0, "rgba(10,10,10,0.05)", 170, 30);
  const { title, list } = doorsFor(d), top = 520, tall = (H - top) / list.length;
  rise(f, title[0], M, 220, 0.08, { size: 150, color: INK });
  rise(f, title[1], M, 380, 0.08 + BEAT / 2, { size: 190, color: INK });
  const looks = [[BLUE, PAPER], [INK, GREEN], [YELLOW, INK]];
  list.forEach((x, i) => {
    const at = BEAT * (1 + i * 1.5), p = out(prog(t, at, 0.28));
    if (p <= 0) return;
    const y = top + i * tall, from = i % 2 ? 1 : -1;
    c.save(); c.translate((1 - p) * W * from, 0);
    box(f, 0, y, W, tall + 2, 0, looks[i][0]);
    const big = num(Math.round(x.value * out(prog(t, at, 0.6)))), size = Math.min(tall * 0.62, fit(f, num(x.value), 380, W * 0.5));
    text(f, big, M, y + tall * 0.4, { size, color: looks[i][1], scale: 1 + pulse(now) * 0.03 });
    text(f, x.label, M, y + tall * 0.83, { size: fit(f, x.label, 100, W - M * 2, 800), color: looks[i][1], weight: 800 });
    c.restore();
  });
}

function confetti(f: Frame, from: number) {
  const { c, t } = f, u = t - from;
  if (u < 0) return;
  const colors = [GREEN, YELLOW, CORAL, PINK, PAPER, BLUE];
  for (let i = 0; i < 130; i++) {
    const a = -Math.PI / 2 + (rand(i) - 0.5) * 2.6, v = 900 + rand(i + 200) * 1700, slow = (1 - Math.exp(-u * 1.7)) / 1.7;
    const x = W / 2 + Math.cos(a) * v * slow, y = 760 + Math.sin(a) * v * slow + 420 * u * u;
    c.save(); c.translate(x, y); c.rotate(u * (rand(i + 50) - 0.5) * 14); c.scale(1, Math.cos(u * 9 + i));
    c.fillStyle = colors[i % colors.length]; c.fillRect(-16, -9, 32, 18 + rand(i + 70) * 16); c.restore();
  }
}

/** The big one: where they stand among everyone on JobTracker, or their own pace when that can't be said. */
function compare(f: Frame) {
  const { d, t, now } = f;
  const x = compareFor(d);
  fill(f, INK);
  rays(f, W / 2, 760, x.kind === "pace" || x.kind === "shots" ? "rgba(255,219,58,0.14)" : "rgba(43,255,136,0.14)", 16, 0.5);
  const beatUp = 1 + pulse(now) * 0.05;
  if (x.kind === "pace" || x.kind === "shots") {
    const pace = x.kind === "pace", v = num(pace ? x.perWeek : x.n);
    const [head, one, two] = pace ? ["Your pace", x.perWeek === 1 ? "application" : "applications", "a week on average"] : ["You took", x.n === 1 ? "shot" : "shots", "at your next job"];
    rise(f, head, M, 420, 0.05, { size: 150, color: PAPER });
    text(f, v, W / 2, 800, { size: fit(f, v, 620), color: YELLOW, align: "center", scale: slam(prog(t, 0.05, 0.3)) * beatUp });
    rise(f, one, M, 1150, BEAT, { size: fit(f, one, 260), color: PAPER });
    rise(f, two, M, 1380, BEAT * 2, { size: fit(f, two, 170), color: YELLOW });
    confetti(f, 0.05);
    return;
  }
  const { s } = x, share = x.kind === "top" ? s.top : s.ahead;
  text(f, x.kind === "top" ? "Top" : "Ahead of", W / 2, 390, { size: x.kind === "top" ? 300 : 210, color: PAPER, align: "center", scale: slam(prog(t, 0, 0.25)) });
  text(f, `${share}%`, W / 2, 790, { size: fit(f, `${share}%`, 640), color: GREEN, align: "center", scale: slam(prog(t, 0.04, 0.32)) * beatUp, rotate: Math.sin(now * 3) * 0.012 });
  rise(f, "of JobTracker users worldwide", W / 2, 1110, BEAT, { size: fit(f, "of JobTracker users worldwide", 90, W - M * 2, 800), color: PAPER, align: "center", weight: 800 });
  rise(f, s.phrase, W / 2, 1220, BEAT * 1.5, { size: fit(f, s.phrase, 90, W - M * 2, 800), color: GREEN, align: "center", weight: 800 });
  // A hundred people: lit ones are the share the line above talks about.
  const gap = 42, x0 = W / 2 - gap * 9.5, y0 = 1350;
  for (let i = 0; i < 100; i++) {
    const p = slam(prog(t, BEAT * 2 + i * 0.006, 0.25)), lit = i < share;
    if (p <= 0) continue;
    f.c.fillStyle = lit ? GREEN : "#36383C";
    f.c.beginPath(); f.c.arc(x0 + (i % 20) * gap, y0 + Math.floor(i / 20) * gap, Math.max(0, (lit ? 15 + pulse(now) * 4 : 13) * p), 0, Math.PI * 2); f.c.fill();
  }
  const q = slam(prog(t, BAR, 0.3));
  if (q > 0) {
    const line = `No. ${num(s.place)} of ${num(s.people)}`;
    f.c.save(); f.c.translate(W / 2, 1690); f.c.rotate(-0.03); f.c.scale(q, q);
    box(f, -(W - M * 2) / 2, -95, W - M * 2, 190, 95, GREEN);
    text(f, line, 0, 0, { size: fit(f, line, 120, W - M * 2 - 120), color: INK, align: "center" });
    f.c.restore();
  }
  if (x.kind === "top") confetti(f, 0.05);
}

/** The card people keep. It holds still at the end. */
function summary(f: Frame) {
  const { c, d, a, t } = f;
  fill(f, GREEN);
  rays(f, W / 2, H / 2, "rgba(10,10,10,0.07)");
  const p = slam(prog(t, 0, 0.35));
  c.save(); c.translate(W / 2, H / 2); c.scale(p, p); c.translate(-W / 2, -H / 2);
  box(f, 60, 150, W - 120, H - 300, 64, INK);
  const title = `${d.firstName}'s ${d.year}`;
  text(f, title, 130, 290, { size: fit(f, title, 140, W - 260), color: PAPER });
  const x = compareFor(d);
  const line = x.kind === "pace" ? `${num(x.perWeek)} applications a week` : x.kind === "shots" ? `${num(x.n)} ${x.n === 1 ? "shot" : "shots"} at your next job` : x.kind === "top" ? `Top ${x.s.top}% ${x.s.phrase}` : `Ahead of ${x.s.ahead}% ${x.s.phrase}`;
  box(f, 130, 395, W - 260, 116, 58, GREEN);
  text(f, line, W / 2, 453, { size: fit(f, line, 62, W - 340, 800), color: INK, align: "center", weight: 800 });
  const best = Math.max(...d.months), all: [string, string][] = [
    [num(d.numbers.applications), d.numbers.applications === 1 ? "application" : "applications"],
    [num(d.numbers.companies), d.numbers.companies === 1 ? "company" : "companies"],
    [num(d.numbers.active_days), d.numbers.active_days === 1 ? "active day" : "active days"],
    [num(d.numbers.streak), "day streak"],
    d.numbers.interviews ? [num(d.numbers.interviews), d.numbers.interviews === 1 ? "interview" : "interviews"] : [num(d.numbers.best_day), "in one day"],
    d.offers ? [num(d.offers), d.offers === 1 ? "offer" : "offers"] : [num(best), `in ${monthName(d.months.indexOf(best))}`],
  ];
  const colors = [GREEN, YELLOW, PINK, CORAL, "#8FB2FF", PAPER];
  all.forEach(([v, label], i) => {
    const q = out(prog(t, 0.2 + i * BEAT * 0.5, 0.3)), cx = 130 + (i % 2) * 420, cy = 690 + Math.floor(i / 2) * 300;
    text(f, v, cx, cy + (1 - q) * 60, { size: fit(f, v, 190, 380), color: colors[i], alpha: q });
    text(f, label, cx, cy + 122 + (1 - q) * 60, { size: fit(f, label, 56, 380, 700), color: PAPER, alpha: q, weight: 700 });
  });
  const q = out(prog(t, BAR, 0.3)), last = quotesFor(d)[2];
  text(f, last, 130, 1560 + (1 - q) * 50, { size: fit(f, last, 116, W - 260), color: GREEN, alpha: q });
  if (a.logo) { c.globalAlpha = q; c.drawImage(a.logo, 130, 1655, 64 * (676 / 126), 64); }
  c.restore();
}

const DRAW: Record<SceneKey, (f: Frame) => void> = { intro, applications, quote, months, days, words, doors, compare, summary };

/** How each scene covers the one before it: the shape of the uncovered part, `p` from 0 to 1. */
function wipe(c: Ctx, i: number, p: number) {
  c.beginPath();
  if (i % 4 === 1) c.arc(W / 2, H / 2, p * 1120, 0, Math.PI * 2);
  else if (i % 4 === 2) for (let k = 0; k < 6; k++) { const h = H * clamp(p * 1.6 - k * 0.12); c.rect((k * W) / 6, k % 2 ? 0 : H - h, W / 6 + 1, h); }
  else if (i % 4 === 3) { const x = p * (W + 700); c.moveTo(-10, 0); c.lineTo(x, 0); c.lineTo(x - 700, H); c.lineTo(-10, H); c.closePath(); }
  else for (let k = 0; k < 8; k++) { const w = W * clamp(p * 1.6 - k * 0.08); c.rect(k % 2 ? 0 : W - w, (k * H) / 8, w, H / 8 + 1); }
}

export function drawWrap(c: Ctx, now: number, d: WrapData, a: Assets) {
  const time = clamp(now, 0, LENGTH - 0.001), i = sceneAt(time), s = TIMELINE[i], t = time - s.start;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalAlpha = 1;
  if (i > 0 && t < WIPE) {
    const before = TIMELINE[i - 1];
    c.save(); DRAW[before.key]({ c, d, a, t: before.length + t, now: time }); c.restore();
    c.save(); wipe(c, i, out(t / WIPE)); c.clip(); DRAW[s.key]({ c, d, a, t, now: time }); c.restore();
  } else {
    c.save(); DRAW[s.key]({ c, d, a, t, now: time }); c.restore();
  }
}
