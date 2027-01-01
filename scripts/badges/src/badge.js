// Puts a badge together: a clean struck medallion with a metal rim, an enamel face, one raised icon
// and the level's number. The category sets the shape and enamel colour, the tier sets the metal.
import * as THREE from "three";
import { TTFLoader } from "three/addons/loaders/TTFLoader.js";
import { Font } from "three/addons/loaders/FontLoader.js";
import { PROFILE, TAU, along, bounds, circle, face, facets, fill, finish, lerp, merge, ngon, offset, relief, shield, smooth, sweep } from "./geo.js";
import { EMBLEMS } from "./emblems.js";

const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };

// ------------------------------------------------------------------ categories

/** Deep, quiet enamel colours: `top` where the light falls, `low` toward the bottom edge. */
const GROUPS = {
  applications: { shape: "hex", top: "#2255bd", low: "#071645" },
  consistency: { shape: "round", top: "#b0410d", low: "#360b02" },
  responses: { shape: "shield", top: "#0b7350", low: "#02241a" },
  interviews: { shape: "shield", top: "#5939b0", low: "#170838" },
  offers: { shape: "shield", top: "#a91d39", low: "#37030d" },
  networking: { shape: "round", top: "#0e6b80", low: "#02232d" },
  combo: { shape: "crest", top: "#2a2e3b", low: "#05060a" },
};

/** Rounds every corner by averaging along the outline. */
function soften(pts, radius, n = 480) {
  const p = along(pts, n), step = p.reduce((s, a, i) => { const b = p[(i + 1) % n]; return s + Math.hypot(b.x - a.x, b.y - a.y); }, 0) / n;
  const w = Math.max(1, Math.round(radius / step));
  let cur = p.map(({ x, y }) => [x, y]);
  for (let pass = 0; pass < 2; pass++) cur = cur.map((_, i) => { let x = 0, y = 0; for (let k = -w; k <= w; k++) { const q = cur[(i + k + n) % n]; x += q[0]; y += q[1]; } return [x / (2 * w + 1), y / (2 * w + 1)]; });
  return cur;
}

const OUTLINE = {
  hex: () => soften(ngon(1.1, 6, 90), 0.16),
  round: () => circle(0.98, 360),
  // A scalloped medal, for the combinations.
  crest: () => circle(1, 720).map(([x, y]) => { const r = 1 + 0.034 * Math.cos(14 * Math.atan2(x, y)); return [x * r, y * r]; }),
  shield: () => soften(shield(1.06).map(([x, y]) => [x, y + 0.06]), 0.09),
};

// ------------------------------------------------------------------ materials

const METAL = {
  bronze: { rim: [0.72, 0.33, 0.14], icon: [0.93, 0.52, 0.27], rough: 0.26 },
  silver: { rim: [0.66, 0.68, 0.71], icon: [0.92, 0.93, 0.95], rough: 0.22 },
  gold: { rim: [0.98, 0.54, 0.11], icon: [1.0, 0.63, 0.18], rough: 0.19 },
  platinum: { rim: [0.4, 0.52, 0.78], icon: [0.8, 0.89, 1.0], rough: 0.14 },
  diamond: { rim: [0.52, 0.87, 1.0], icon: [0.86, 0.98, 1.0], rough: 0.1 },
};

function materials(tier) {
  const m = METAL[tier];
  const M = (o) => new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, vertexColors: true, ...o });
  const c = (a) => new THREE.Color(...a);
  return {
    rim: M({ color: c(m.rim), metalness: 1, roughness: m.rough }),
    icon: M({ color: c(m.icon), metalness: 1, roughness: m.rough + 0.03 }),
    stone: M({ color: c([0.56, 0.88, 1.0]), metalness: 0.9, roughness: 0.03 }),
    enamel: M({ color: c([1, 1, 1]), metalness: 0.3, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.04 }),
  };
}

// ------------------------------------------------------------------ text

let font = null;
export async function loadFont(url) { font = new Font(new TTFLoader().parse(await (await fetch(url)).arrayBuffer())); }

/** Text centred on (0, 0): its signed distance and bounds. Overlapping outlines inside a digit are joined. */
function text(str, size, spacing) {
  const shapes = [];
  let x = 0;
  for (const ch of str) {
    const glyph = font.data.glyphs[ch] ?? font.data.glyphs["?"];
    const loop = (pts) => pts.map((p) => [p.x + x, p.y]).filter((p, i, l) => { const q = l[(i + 1) % l.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6; });
    for (const s of font.generateShapes(ch, size)) shapes.push([loop(s.getPoints(10)), ...s.holes.map((h) => loop(h.getPoints(10)))]);
    x += (glyph.ha * size) / font.data.resolution + spacing;
  }
  const b = bounds(shapes.flat()), cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
  const f = shapes.map((s) => fill(s.map((l) => l.map(([p, q]) => [p - cx, q - cy]))));
  return { sd: (u, v) => { let m = -1e9; for (const q of f) m = Math.max(m, q(u, v)); return m; }, box: [b[0] - cx, b[1] - cy, b[2] - cx, b[3] - cy] };
}

// ------------------------------------------------------------------ the badge

const perimeter = (l) => l.reduce((s, p, i) => { const q = l[(i + 1) % l.length]; return s + Math.hypot(p[0] - q[0], p[1] - q[1]); }, 0);

/** Machined rim: outer bevel, a gently crowned top, inner bevel down to the enamel. [inset, height] */
const RIM = [[0, -0.24], [0, 0.0], [0.006, 0.03], [0.02, 0.066], [0.042, 0.1], [0.06, 0.116], [0.085, 0.126], [0.112, 0.128], [0.134, 0.122], [0.15, 0.108], [0.163, 0.082], [0.17, 0.05], [0.176, -0.02]];
const INNER = 0.172;

/** Diamond's rim is cut like a stone: flat facets instead of a smooth bevel. */
function cutRim(outline) {
  const n = Math.round(perimeter(outline) / 0.26);
  const row = (d, z, phase) => along(offset(outline, d), n, phase).map(({ x, y }) => [x, y, z]);
  const o = row(0, 0.0, 0), r1 = row(0.05, 0.118, 0.5), r2 = row(0.112, 0.142, 0), i = row(0.176, 0.07, 0.5), f = [];
  for (let k = 0; k < n; k++) { const j = (k + 1) % n; f.push([o[k], o[j], r1[k]], [r1[k], o[j], r1[j]], [r1[k], r1[j], r2[j]], [r2[k], r1[k], r2[j]], [r2[k], r2[j], i[k]], [i[k], r2[j], i[j]]); }
  return merge([facets(f), sweep(outline, [[0, -0.24], [0, 0.004]])]);
}

/** Thin raised line inside the rim. Higher levels carry more of them. */
const line = (outline, d, w = 0.022) => sweep(outline, [[d, 0.0], [d, 0.066], [d + w * 0.14, 0.078], [d + w * 0.36, 0.085], [d + w * 0.64, 0.085], [d + w * 0.86, 0.078], [d + w, 0.066], [d + w, 0.0]]);
const LINES = { bronze: [], silver: [], gold: [0.205], platinum: [0.2, 0.238], diamond: [0.212] };

/** Geometry and materials for one badge: { series: "applications", group: "applications", tier: "gold", label: "250" }. No label: no number. */
export function buildBadge({ series, group, tier, label }) {
  const g = GROUPS[group], mats = materials(tier), bins = new Map();
  const add = (mat, geom) => { if (!bins.has(mat)) bins.set(mat, []); bins.get(mat).push(finish(geom)); };
  const outline = OUTLINE[g.shape]();

  if (tier === "diamond") add("stone", cutRim(outline)); else add("rim", sweep(outline, RIM));
  for (const d of LINES[tier]) add("rim", line(outline, d));

  const inner = offset(outline, INNER - 0.03), top = lin(g.top), low = lin(g.low);
  const cy = g.shape === "shield" ? 0.06 : 0;
  add("enamel", face(inner, {
    nr: 90, na: 720,
    z: (x, y) => 0.032 + 0.07 * (1 - Math.pow(Math.min(1, Math.hypot(x / 0.9, (y - cy) / 0.95)), 2.4)),
    color: (x, y) => { const k = smooth(-0.8, 0.75, y - 0.25 * x); return top.map((c, i) => lerp(low[i], c, k)); },
  }));

  // A combination has no number, so its icon fills the middle.
  const S = label ? 0.42 : 0.52, ey = { hex: 0.17, round: 0.15, shield: 0.21, crest: 0 }[g.shape];
  for (const { geom } of EMBLEMS[series]()) add("icon", finish(geom).scale(S, S, S * 1.05).translate(0, ey, 0.07));

  if (label) addNumber(label, g.shape, add);

  const root = new THREE.Group();
  for (const [mat, list] of bins) root.add(new THREE.Mesh(merge(list), mats[mat]));
  root.updateMatrixWorld(true);
  return { root, half: 1.14 };
}

function addNumber(label, shape, add) {
  // The level's number, a little smaller the longer it is so it stays inside the inner line.
  const chars = label.length + (label.endsWith("%") ? 1.3 : 0), y = { hex: -0.46, round: -0.5, shield: -0.42 }[shape];
  const size = { hex: [0.28, 0.255, 0.225], round: [0.29, 0.27, 0.24], shield: [0.28, 0.25, 0.22] }[shape][chars <= 2 ? 0 : chars <= 3 ? 1 : 2];
  const t = text(label, size, size * 0.035);
  add("icon", relief({ sd: (x, yy) => t.sd(x, yy - y), box: [t.box[0] - 0.01, t.box[1] + y - 0.01, t.box[2] + 0.01, t.box[3] + y + 0.01], cell: 0.0042, floor: 0.03, z: (d) => 0.115 + 0.018 * PROFILE.round(d, 0.018) }));
}

// ------------------------------------------------------------------ studio light

/** Soft boxes on a dark set, as an HDR environment map. */
export function studio() {
  const w = 1024, h = 512, data = new Float32Array(w * h * 4);
  const V = (x, y, z) => new THREE.Vector3(x, y, z).normalize();
  const boxes = [
    { d: V(-0.66, 0.62, 0.6), w: 0.4, h: 0.26, k: 15, c: [1, 0.98, 0.95], s: 0.16 }, // key, upper left
    { d: V(0.2, 0.96, 0.34), w: 1.0, h: 0.1, k: 9, c: [1, 0.98, 0.95], s: 0.04 }, // long strip overhead
    { d: V(0.9, 0.18, 0.42), w: 0.09, h: 0.8, k: 7.5, c: [0.8, 0.9, 1], s: 0.04 }, // cool strip, right
    { d: V(-0.97, -0.12, 0.24), w: 0.08, h: 0.8, k: 5, c: [0.78, 0.88, 1], s: 0.04 }, // rim, left
    { d: V(0.2, -0.85, 0.5), w: 0.6, h: 0.1, k: 1.3, c: [1, 0.84, 0.68], s: 0.4 }, // warm bounce below
    { d: V(0.42, 0.34, 0.84), w: 0.13, h: 0.1, k: 3.2, c: [1, 1, 1], s: 0.05 }, // small window for sparkle
    { d: V(-0.3, 0.42, 0.86), w: 0.2, h: 0.07, k: 3.0, c: [1, 1, 1], s: 0.05 },
  ].map((b) => { const r = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), b.d).normalize(); return { ...b, r, u: new THREE.Vector3().crossVectors(b.d, r) }; });
  const dir = new THREE.Vector3(), card = V(-0.34, 0.42, 0.84);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const phi = ((i + 0.5) / w - 0.5) * TAU, th = ((j + 0.5) / h - 0.5) * Math.PI;
    dir.set(Math.cos(th) * Math.cos(phi), Math.sin(th), Math.cos(th) * Math.sin(phi));
    // A dark room with one large soft card above and left of the camera, so flat metal shows a gradient.
    const g = 0.035 + 1.0 * Math.pow(Math.max(0, dir.dot(card)), 6) + 0.08 * Math.max(0, dir.y);
    const c = [g * 0.98, g, g * 1.04];
    for (const b of boxes) {
      const f = dir.dot(b.d);
      if (f <= 0.05) continue;
      const x = Math.abs(dir.dot(b.r) / f), y = Math.abs(dir.dot(b.u) / f);
      const k = b.k * (1 - smooth(b.w, b.w + b.s, x)) * (1 - smooth(b.h, b.h + b.s, y));
      for (let q = 0; q < 3; q++) c[q] += k * b.c[q];
    }
    data.set([c[0], c[1], c[2], 1], (j * w + i) * 4);
  }
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.FloatType);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}
