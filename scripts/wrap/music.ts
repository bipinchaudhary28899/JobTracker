// Composes the year wrap's music from scratch (no samples, so nothing to license) and saves it as
// public/wrap/music.m4a. Run it again only to change the tune:  npx tsx scripts/wrap/music.ts   (macOS: uses afconvert)
//
// 128 beats a minute, 16 bars, exactly 30 seconds, A minor (Am F C G). It follows the video's scenes
// (SCENES in src/lib/wrap.ts): bars 1-2 build up, 3-9 the first drop, 10 one hit per word of the quote,
// 11-12 build up again, 13-15 the big drop under the comparison, 16 the last hit rings out.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BAR, BEAT, LENGTH } from "../../src/lib/wrap";

const SR = 48_000;
const N = Math.round(LENGTH * SR);
const STEP = BEAT / 4; // a sixteenth
type Bus = [Float32Array, Float32Array];
const bus = (): Bus => [new Float32Array(N), new Float32Array(N)];
const drums = bus(), music = bus(), lead = bus(), fx = bus();
const duck = new Float32Array(N).fill(1); // the music dips under each kick

let seed = 7;
const noise = () => { seed = (seed * 1664525 + 1013904223) | 0; return seed / 2147483648; };
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

function add(b: Bus, at: number, len: number, pan: number, f: (t: number, i: number) => number) {
  const s = Math.round(at * SR), n = Math.round(len * SR);
  const l = Math.cos(((pan + 1) * Math.PI) / 4), r = Math.sin(((pan + 1) * Math.PI) / 4);
  for (let i = 0; i < n && s + i < N; i++) {
    const v = f(i / SR, i);
    b[0][s + i] += v * l; b[1][s + i] += v * r;
  }
}

// ---- drums
function kick(at: number, gain = 1) {
  let ph = 0;
  add(drums, at, 0.34, 0, (t) => {
    ph += (2 * Math.PI * (46 + 190 * Math.exp(-t * 38))) / SR;
    return gain * 1.25 * (Math.sin(ph) * Math.exp(-t * 9) + 0.25 * noise() * Math.exp(-t * 320));
  });
  const s = Math.round(at * SR);
  for (let i = 0; i < 0.3 * SR && s + i < N; i++) duck[s + i] = Math.min(duck[s + i], 1 - 0.78 * gain * (1 - i / (0.3 * SR)) ** 1.6);
}
function clap(at: number, gain = 1) {
  for (const pan of [-0.5, 0.5]) {
    let lp = 0, hp = 0;
    add(drums, at, 0.26, pan, (t) => {
      const x = noise();
      lp += 0.45 * (x - lp); hp += 0.12 * (lp - hp);
      const bursts = t < 0.03 ? Math.exp(-((t % 0.01) * 260)) : Math.exp(-(t - 0.03) * 19);
      return gain * 0.95 * (lp - hp) * bursts;
    });
  }
}
function hat(at: number, open: boolean, gain = 1, pan = 0.15) {
  let last = 0;
  add(drums, at, open ? 0.16 : 0.045, pan, (t) => {
    const x = noise(), y = x - last; last = x;
    return gain * 0.2 * y * Math.exp(-t * (open ? 17 : 85));
  });
}
function crash(at: number, gain = 1) {
  for (const pan of [-0.8, 0.8]) {
    let last = 0;
    add(fx, at, 1.7, pan, (t) => { const x = noise(), y = x - 0.75 * last; last = x; return gain * 0.24 * y * Math.exp(-t * 2.6); });
  }
}
function boom(at: number, gain = 1) {
  let ph = 0;
  add(fx, at, 1.1, 0, (t) => { ph += (2 * Math.PI * (34 + 75 * Math.exp(-t * 7))) / SR; return gain * 0.9 * Math.sin(ph) * Math.exp(-t * 3.4); });
}
/** Noise that opens up and gets louder until `at + len`. */
function riser(at: number, len: number, gain = 1) {
  for (const pan of [-0.6, 0.6]) {
    let lp = 0, ph = 0;
    add(fx, at, len, pan, (t) => {
      const p = t / len;
      lp += (0.03 + 0.8 * p * p) * (noise() - lp);
      ph += (2 * Math.PI * (220 * 4 ** p)) / SR;
      return gain * p * p * (0.42 * lp + 0.07 * Math.sin(ph));
    });
  }
}

// ---- notes
/** Two-pole low-pass: takes the edge off a saw. */
function lowpass() {
  let a = 0, b = 0;
  return (x: number, cutoff: number) => { const k = 1 - Math.exp((-2 * Math.PI * Math.min(cutoff, 18_000)) / SR); a += k * (x - a); b += k * (a - b); return b; };
}
function saws(b: Bus, midi: number, at: number, len: number, gain: number, cutoff: (t: number) => number, env: (t: number) => number) {
  const detune = [-0.17, -0.1, -0.04, 0, 0.05, 0.11, 0.16];
  detune.forEach((d, i) => {
    const inc = hz(midi + d) / SR;
    let ph = (i * 0.371 + midi * 0.13) % 1;
    const lp = lowpass();
    add(b, at, len, (i / (detune.length - 1)) * 1.6 - 0.8, (t) => { ph = (ph + inc) % 1; return gain * lp(2 * ph - 1, cutoff(t)) * env(t); });
  });
}
function bass(midi: number, at: number, len: number) {
  const inc = hz(midi) / SR, lp = lowpass();
  let ph = 0;
  add(music, at, len, 0, (t) => {
    ph = (ph + inc) % 1;
    const env = Math.min(1, t * 300) * Math.min(1, (len - t) * 90);
    return 0.62 * env * (lp(2 * ph - 1, 260 + 1500 * Math.exp(-t * 16)) + 0.7 * Math.sin(2 * Math.PI * ph));
  });
}
function pluck(midi: number, at: number, gain: number, pan: number) {
  const inc = hz(midi) / SR, lp = lowpass();
  let ph = 0, ph2 = 0;
  const one = (when: number, g: number, p: number) => {
    ph = 0; ph2 = 0.3;
    add(lead, when, 0.32, p, (t) => {
      ph = (ph + inc) % 1; ph2 = (ph2 + inc * 1.006) % 1;
      return g * lp((ph < 0.5 ? 1 : -1) * 0.6 + 2 * ph2 - 1, 700 + 6500 * Math.exp(-t * 20)) * Math.min(1, t * 500) * Math.exp(-t * 11);
    });
  };
  one(at, gain, pan);
  one(at + STEP * 3, gain * 0.38, -pan); // echoes
  one(at + STEP * 6, gain * 0.16, pan);
}

const CHORDS = [
  { root: 33, notes: [57, 60, 64, 69] }, // Am
  { root: 29, notes: [57, 60, 65, 69] }, // F
  { root: 36, notes: [55, 60, 64, 67] }, // C
  { root: 31, notes: [55, 59, 62, 67] }, // G
];
const chord = (bar: number) => CHORDS[bar % 4];
const STABS = [0, 3, 6, 8, 11, 14];
// The hook, one bar per chord (sixteenth step, note).
const HOOK: [number, number][][] = [
  [[0, 76], [3, 76], [6, 72], [8, 74], [11, 76], [14, 79]],
  [[0, 77], [3, 76], [6, 72], [8, 72], [11, 74], [14, 72]],
  [[0, 76], [3, 79], [6, 76], [8, 74], [11, 72], [14, 74]],
  [[0, 74], [3, 71], [6, 74], [8, 79], [11, 78], [14, 74]],
];

function dropBar(bar: number, big: boolean) {
  const at = bar * BAR, c = chord(bar);
  for (let b = 0; b < 4; b++) {
    kick(at + b * BEAT);
    if (b % 2) clap(at + b * BEAT);
    hat(at + (b + 0.5) * BEAT, true, 1.1);
  }
  for (let s = 0; s < 16; s++) if (s % 4 !== 2) hat(at + s * STEP, false, s % 2 ? 0.55 : 0.8, s % 2 ? -0.3 : 0.3);
  for (let s = 0; s < 16; s++) if (s % 4) bass(c.root + (s % 4 === 3 ? 12 : 0), at + s * STEP, STEP * 0.92);
  for (const s of STABS) {
    for (const n of big ? [...c.notes, c.notes[1] + 12] : c.notes) {
      saws(music, n, at + s * STEP, STEP * 2.3, big ? 0.05 : 0.046, (t) => (big ? 9500 : 6500) * Math.exp(-t * 3) + 500, (t) => Math.min(1, t * 400) * Math.exp(-t * 5));
    }
  }
  for (const [s, n] of HOOK[bar % 4]) {
    pluck(n, at + s * STEP, 0.3, 0.25);
    if (big) { pluck(n + 12, at + s * STEP, 0.17, -0.35); saws(lead, n, at + s * STEP, STEP * 2.6, 0.03, () => 7000, (t) => Math.min(1, t * 200) * Math.exp(-t * 4)); }
  }
}
function buildUp(bar: number, bars: number, kicks: boolean) {
  const at = bar * BAR, len = bars * BAR;
  for (let b = 0; b < bars; b++) {
    for (const n of chord(bar + b).notes) {
      for (let s = 0; s < 16; s += 2) {
        const p0 = (b + s / 16) / bars;
        saws(music, n, at + b * BAR + s * STEP, STEP * 1.8, 0.03 + 0.016 * p0, () => 500 + 6500 * p0 * p0, (t) => Math.min(1, t * 300) * Math.exp(-t * 4));
      }
    }
    if (kicks) for (let k = 0; k < 4; k++) kick(at + (b * 4 + k) * BEAT, 0.9);
  }
  // A roll that doubles up twice, then half a beat of air before the drop.
  const beats = bars * 4;
  for (let b = beats / 2; b < beats; b++) {
    const per = b < beats * 0.75 ? 2 : 4;
    for (let k = 0; k < per; k++) if (b + k / per < beats - 0.5) clap(at + (b + k / per) * BEAT, 0.35 + 0.5 * ((b + k / per) / beats));
  }
  riser(at, len - BEAT * 0.25, 1);
}

// ---- the arrangement
buildUp(0, 2, true);
for (let b = 0; b < 4; b++) boom(b * BEAT, 0.7); // the four digits of the year
for (let bar = 2; bar < 9; bar++) dropBar(bar, false);
for (const bar of [2, 5, 7]) { crash(bar * BAR); boom(bar * BAR, 0.8); }
for (let s = 0; s < 4; s++) clap(5 * BAR - (4 - s) * STEP, 0.5 + s * 0.12); // fills into new scenes
for (let s = 0; s < 6; s++) clap(9 * BAR - (6 - s) * STEP, 0.4 + s * 0.1);
for (let b = 0; b < 4; b++) { // one hit per word
  const at = 9 * BAR + b * BEAT;
  kick(at); clap(at, 0.9); boom(at, 0.9); if (b === 3) crash(at, 0.8);
  for (const n of chord([0, 1, 2, 3][b]).notes) saws(music, n, at, BEAT * 0.9, 0.06, (t) => 8000 * Math.exp(-t * 5) + 400, (t) => Math.min(1, t * 400) * Math.exp(-t * 4.5));
}
buildUp(10, 2, true);
for (let bar = 12; bar < 15; bar++) dropBar(bar, true);
crash(12 * BAR, 1.2); boom(12 * BAR, 1.2); crash(14 * BAR);
dropBar(15, true);
{ // the last bar plays two beats, then the final chord rings out
  const at = 15 * BAR + 2 * BEAT, s = Math.round(at * SR);
  for (const b of [drums, music, lead, fx]) for (const ch of b) for (let i = s; i < N; i++) ch[i] *= Math.max(0, 1 - (i - s) / (0.01 * SR));
  duck.fill(1, s);
  kick(at); clap(at); crash(at, 1.2); boom(at, 1.2);
  duck.fill(1, s);
  for (const n of [45, 57, 60, 64, 69, 72, 76]) saws(music, n, at, 2 * BEAT, 0.055, (t) => 9000 * Math.exp(-t * 3) + 500, (t) => Math.min(1, t * 400) * Math.exp(-t * 2.6));
}

// ---- mix: duck, a short room, glue, level
const out = bus();
for (let ch = 0; ch < 2; ch++) {
  const wet = new Float32Array(N);
  for (const [ms, g] of ch ? [[43, 0.72], [59, 0.68], [71, 0.65]] : [[41, 0.72], [61, 0.68], [73, 0.65]]) {
    const d = Math.round((ms / 1000) * SR), line = new Float32Array(N);
    let damp = 0;
    for (let i = 0; i < N; i++) {
      const back = i >= d ? line[i - d] : 0;
      damp += 0.35 * (back - damp);
      line[i] = music[ch][i] * 0.35 + lead[ch][i] * 0.8 + damp * g;
      wet[i] += back * 0.16;
    }
  }
  for (let i = 0; i < N; i++) {
    const dry = drums[ch][i] * 0.85 + (music[ch][i] * 1.05 + lead[ch][i] * 0.9 + wet[i]) * duck[i] + fx[ch][i] * 0.7;
    out[ch][i] = Math.tanh(dry * 1.15);
  }
}
let peak = 0;
for (const ch of out) for (const v of ch) peak = Math.max(peak, Math.abs(v));
const fade = 0.12 * SR;
const pcm = Buffer.alloc(N * 4);
for (let i = 0; i < N; i++) for (let ch = 0; ch < 2; ch++) {
  const v = (out[ch][i] / peak) * 0.89 * Math.min(1, (N - i) / fade);
  pcm.writeInt16LE(Math.round(v * 32767), i * 4 + ch * 2);
}
const head = Buffer.alloc(44);
head.write("RIFF", 0); head.writeUInt32LE(36 + pcm.length, 4); head.write("WAVEfmt ", 8);
head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(2, 22); head.writeUInt32LE(SR, 24);
head.writeUInt32LE(SR * 4, 28); head.writeUInt16LE(4, 32); head.writeUInt16LE(16, 34); head.write("data", 36); head.writeUInt32LE(pcm.length, 40);

const dir = mkdtempSync(join(tmpdir(), "wrap-"));
const wav = process.env.WRAP_WAV ?? join(dir, "music.wav");
writeFileSync(wav, Buffer.concat([head, pcm]));
execFileSync("afconvert", [wav, "public/wrap/music.m4a", "-f", "m4af", "-d", "aac", "-b", "160000"]);
rmSync(dir, { recursive: true });

// Loudness per bar, to see the shape of the track.
for (let bar = 0; bar < 16; bar++) {
  let sum = 0;
  const a = Math.round(bar * BAR * SR), b = Math.round((bar + 1) * BAR * SR);
  for (let i = a; i < b; i++) { const v = pcm.readInt16LE(i * 4) / 32768; sum += v * v; }
  const db = 10 * Math.log10(sum / (b - a));
  console.log(`bar ${String(bar + 1).padStart(2)}  ${db.toFixed(1)} dB  ${"#".repeat(Math.max(0, Math.round(40 + db * 1.6)))}`);
}
