// The raised icon on each badge, one per category: plain solid pictograms in the badge's own metal.
// Drawn as SVG paths in a 100×100 box and turned into bevelled relief, in local units (−1..1).
import { PROFILE, bounds, fill, loops, pillow, relief, stroke } from "./geo.js";

const U = 1 / 50;
const P = (x, y, z = 0) => [(x - 50) * U, (50 - y) * U, z];

/** One plate. d: filled paths (joined), st: [path, width] lines, sub: cut-outs that show the enamel. */
function part({ d = [], st = [], sub = [], subst = [], xf, wall = 0.1, h = 0.07, r = 0.07, prof = "round", cell = 0.011 }) {
  const fl = d.map((p) => loops(p, xf)), sl = st.map(([p, w]) => [loops(p, xf), w * U]);
  const f = [...fl.map(fill), ...sl.map(([l, w]) => stroke(l, w))];
  const holes = [...sub.map((p) => fill(loops(p, xf))), ...subst.map(([p, w]) => stroke(loops(p, xf), w * U))];
  const sd = (x, y) => { let v = -1e9; for (const q of f) v = Math.max(v, q(x, y)); for (const q of holes) v = Math.min(v, -q(x, y)); return v; };
  const box = bounds([...fl.flat(), ...sl.flatMap(([l, w]) => { const b = bounds(l, w / 2); return [[[b[0], b[1]], [b[2], b[3]]]]; })], 0.012);
  // A shallow shared dome lets the broad faces carry a gradient instead of one flat tone.
  return { geom: relief({ sd, box, cell, floor: 0, z: (dd, x, y) => wall + h * PROFILE[prof](dd, r) + 0.07 * (1 - x * x - y * y) }) };
}

const disc = (cx, cy, r) => `M${cx - r} ${cy}A${r} ${r} 0 1 1 ${cx + r} ${cy}A${r} ${r} 0 1 1 ${cx - r} ${cy}Z`;
const box = (x, y, w, h, r = 0) => r ? `M${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h - r}Q${x + w} ${y + h} ${x + w - r} ${y + h}H${x + r}Q${x} ${y + h} ${x} ${y + h - r}V${y + r}Q${x} ${y} ${x + r} ${y}Z` : `M${x} ${y}H${x + w}V${y + h}H${x}Z`;

export const EMBLEMS = {
  // Paper plane
  applications: () => [
    { geom: pillow([[P(97, 5, 0.2), P(3, 43, 0.14), P(35, 60, 0.27)]], { skirt: 0, bulge: 0.02 }) },
    { geom: pillow([[P(97, 5, 0.2), P(52, 70, 0.22), P(78, 93, 0.3)]], { skirt: 0, bulge: 0.02 }) },
    { geom: pillow([[P(97, 5, 0.18), P(35, 60, 0.2), P(39, 95, 0.05)], [P(97, 5, 0.18), P(39, 95, 0.05), P(52, 70, 0.12)]], { skirt: 0, bulge: 0.01 }) },
  ],
  // Office buildings
  companies: () => [
    part({ d: [box(12, 6, 46, 88, 5)], sub: [21, 38].flatMap((x) => [17, 34, 51].map((y) => box(x, y, 11, 10, 1.5))).concat(["M29 94V73H41V94Z"]), wall: 0.16 }),
    part({ d: [box(54, 38, 34, 56, 5)], sub: [50, 67].map((y) => box(67, y, 11, 10, 1.5)), wall: 0.08 }),
  ],
  // Lightning bolt
  best_day: () => [part({ d: ["M60 2L18 56H46L38 98L82 42H54Z"], h: 0.16, r: 0.2, prof: "round" })],
  // Rocket
  best_week: () => {
    const xf = { rot: 40, s: 0.94, cx: 50, cy: 50 };
    return [
      part({ d: ["M34 48C20 54 14 68 16 86L36 74Z", "M66 48C80 54 86 68 84 86L64 74Z", "M42 84H58L50 104Z"], xf, wall: 0.06 }),
      part({ d: ["M50 -2C66 12 70 30 70 48C70 60 68 70 64 78H36C32 70 30 60 30 48C30 30 34 12 50 -2Z"], sub: [disc(50, 40, 9)], xf, wall: 0.1, h: 0.16, r: 0.3 }),
    ];
  },
  // Flame
  apply_streak: () => [part({ d: ["M53 1C57 20 82 32 82 63C82 84 68 98 50 98C32 98 18 84 18 64C18 48 27 39 33 27C36 36 40 40 45 42C40 27 43 13 53 1Z"], sub: ["M51 52C55 62 65 67 65 77C65 86 58 91 50 91C42 91 35 86 35 77C35 68 46 63 51 52Z"], h: 0.12, r: 0.13 })],
  // Briefcase
  weekday_run: () => [
    part({ d: [box(5, 28, 90, 60, 9)], sub: ["M5 52H41V57H5Z", "M59 52H95V57H59Z"], st: [["M35 30V20Q35 13 42 13H58Q65 13 65 20V30", 8]] }),
    part({ d: [box(42, 48, 16, 15, 3)], wall: 0.15, h: 0.05, r: 0.05 }),
  ],
  // Calendar with a tick
  week_streak: () => [
    part({ d: [box(8, 14, 84, 80, 10)], sub: [box(17, 38, 66, 47, 4)] }),
    part({ st: [["M29 4V21", 8], ["M71 4V21", 8]], wall: 0.16 }),
    part({ st: [["M33 61L45 73L67 50", 8.5]], wall: 0.1, h: 0.06 }),
  ],
  // Sun
  active_days: () => [part({ d: [disc(50, 50, 22)], st: Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4, c = Math.cos(a), s = Math.sin(a); return [`M${50 + 33 * c} ${50 + 33 * s}L${50 + 45 * c} ${50 + 45 * s}`, 8.5]; }), h: 0.1, r: 0.12 })],
  // Phone with signal
  callbacks: () => [
    part({ d: ["M29 8C20 10 9 19 9 30C11 66 38 92 72 94C83 94 92 84 94 75C95 71 93 68 90 66L73 56C69 54 65 55 63 58L57 66C48 62 40 54 36 45L44 38C47 35 48 32 46 28L37 12C35 8 32 7 29 8Z"], h: 0.11, r: 0.12 }),
    part({ st: [["M58 8A34 34 0 0 1 92 42", 7.5], ["M58 25A17 17 0 0 1 75 42", 7.5]], wall: 0.08 }),
  ],
  // Eye
  viewed: () => [
    part({ d: ["M-1 50C20 15 80 15 101 50C80 85 20 85 -1 50Z"], sub: ["M13 50C30 26 70 26 87 50C70 74 30 74 13 50Z"] }),
    part({ d: [disc(50, 50, 15)], sub: [disc(55, 45, 4)], h: 0.1, r: 0.14 }),
  ],
  // Target
  response_rate: () => [
    part({ d: [disc(50, 50, 46)], sub: [disc(50, 50, 36)] }),
    part({ d: [disc(50, 50, 26)], sub: [disc(50, 50, 16.5)] }),
    part({ d: [disc(50, 50, 8)], h: 0.08, r: 0.1 }),
  ],
  // Clipboard with a tick
  assessments: () => [
    part({ d: [box(13, 11, 74, 86, 9)], sub: [box(22, 24, 56, 64, 3)] }),
    part({ d: [box(33, 2, 34, 20, 6)], wall: 0.17 }),
    part({ st: [["M34 57L46 69L67 44", 8.5]], wall: 0.1, h: 0.06 }),
  ],
  // Two speech bubbles
  interviews: () => [
    part({ d: ["M42 6H86Q97 6 97 17V44Q97 55 86 55H82V69L68 55H42Q31 55 31 44V17Q31 6 42 6Z"], sub: ["M14 26H64Q78 26 78 40V69Q78 83 64 83H38L16 101V83H14Q0 83 0 69V40Q0 26 14 26Z"], wall: 0.08 }),
    part({ d: ["M14 31H62Q73 31 73 42V68Q73 79 62 79H38L19 95V79H14Q3 79 3 68V42Q3 31 14 31Z"], sub: [22, 38, 54].map((x) => disc(x, 55, 5)), wall: 0.14 }),
  ],
  // Summit with a flag
  rounds_cleared: () => [
    part({ d: ["M46 30Q48 27 50 30L96 90Q98 94 93 94H7Q2 94 4 90Z"], sub: ["M48 43L61 60L54 57L48 64L42 57L35 60Z"], h: 0.1, r: 0.1 }),
    part({ d: ["M49 3L76 12L49 21Z"], st: [["M48 30V4", 5]], wall: 0.13, h: 0.05, r: 0.05 }),
  ],
  // Open book
  prep: () => [part({ d: ["M47 24C38 14 22 11 6 13Q3 13.5 3 17V78Q3 81 6 81C22 79 37 82 47 91Z", "M53 24C62 14 78 11 94 13Q97 13.5 97 17V78Q97 81 94 81C78 79 63 82 53 91Z"], subst: [["M14 33C22 32 30 34 37 39", 4.5], ["M14 48C22 47 30 49 37 54", 4.5], ["M86 33C78 32 70 34 63 39", 4.5], ["M86 48C78 47 70 49 63 54", 4.5]], h: 0.09, r: 0.1 })],
  // Trophy
  offers: () => [
    part({ st: [["M27 17H13C10 35 19 46 34 48", 7], ["M73 17H87C90 35 81 46 66 48", 7]], wall: 0.07 }),
    part({ d: ["M24 6H76V30C76 50 65 61 50 63C35 61 24 50 24 30Z", "M45 58H55V76H45Z", box(30, 75, 40, 9, 2), box(22, 84, 56, 12, 3)], h: 0.13, r: 0.16 }),
  ],
  // Envelope
  outreach: () => [part({ d: [box(3, 17, 94, 68, 9)], subst: [["M3 27L43 56Q50 61 57 56L97 27", 5.5]] })],
  // Crossed swords
  job_search_warrior: () => [45, -45].map((rot, i) => part({
    d: ["M45 8L50 -4L55 8V63H45Z", box(31, 62, 38, 8, 3.5), box(46, 69, 8, 20), disc(50, 92, 6.5)], xf: { rot, s: 1.2, cx: 50, cy: 50 }, wall: i ? 0.07 : 0.17, h: 0.09, r: 0.09,
  })),
  // Microphone
  interview_ready: () => [
    part({ d: [box(34, 0, 32, 58, 15.9)], sub: [20, 30].map((y) => box(34, y, 13, 4)), h: 0.13, r: 0.16, wall: 0.13 }),
    part({ st: [["M20 38V44A30 30 0 0 0 80 44V38", 7.5], ["M50 74V93", 7.5], ["M30 95H70", 8]], wall: 0.08 }),
  ],
  // People joined to one in the middle
  networking_champion: () => [
    part({ st: [["M50 52V12", 6], ["M50 52L87 78", 6], ["M50 52L13 78", 6]], wall: 0.05, h: 0.05 }),
    part({ d: [disc(50, 11, 13), disc(87, 78, 13), disc(13, 78, 13)], h: 0.11, r: 0.14, wall: 0.08 }),
    part({ d: [disc(50, 52, 18)], h: 0.13, r: 0.18, wall: 0.12 }),
  ],
  // A person, ticked off
  complete_candidate: () => [
    part({ d: [disc(42, 24, 19), "M4 92C4 66 20 50 42 50C64 50 80 66 80 92Z"], sub: [disc(77, 71, 26)], h: 0.11, r: 0.13 }),
    part({ d: [disc(77, 71, 21)], subst: [["M67 71L74.5 78.5L87 64", 6]], h: 0.08, r: 0.09, wall: 0.13 }),
  ],
  // Chess knight
  career_strategist: () => [
    part({ d: ["M29 82C29 66 45 60 47 45C40 50 34 54 27 55C19 56 13 49 17 41L34 20L32 4L47 12C68 15 82 34 82 60C82 69 80 76 78 82Z"], sub: [disc(43, 29, 4)], h: 0.13, r: 0.16 }),
    part({ d: [box(20, 86, 67, 12, 4)], wall: 0.15, h: 0.06 }),
  ],
  // Crown
  all_rounder: () => [
    part({ d: ["M7 28L30 50L50 12L70 50L93 28L84 76H16Z", disc(7, 25, 7.5), disc(50, 9, 7.5), disc(93, 25, 7.5)], h: 0.13, r: 0.15 }),
    part({ d: [box(15, 81, 70, 12, 4)], wall: 0.15, h: 0.06 }),
  ],
  // Compass
  portals: () => [
    part({ d: [disc(50, 50, 47)], sub: [disc(50, 50, 37.5)] }),
    { geom: pillow([[P(72, 28, 0.08), P(43, 43, 0.1), P(50, 50, 0.24)], [P(72, 28, 0.08), P(50, 50, 0.24), P(57, 57, 0.1)], [P(28, 72, 0.08), P(50, 50, 0.24), P(43, 43, 0.1)], [P(28, 72, 0.08), P(57, 57, 0.1), P(50, 50, 0.24)]], { skirt: 0, bulge: 0.006 }) },
  ],
};
