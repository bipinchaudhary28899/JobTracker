// Geometry toolkit for the badge renderer. Units: the medal's core radius is 1, +x right, +y up,
// +z toward the viewer. Everything returns a BufferGeometry with position, normal, uv and color.
import * as THREE from "three";
import { SVGLoader } from "three/addons/loaders/SVGLoader.js";
import { mergeGeometries, toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const lerp = (a, b, t) => a + (b - a) * t;

// ------------------------------------------------------------------ raw meshes

export function finish(g, color) {
  const n = g.attributes.position.count;
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  if (!g.attributes.color) {
    const c = new Float32Array(n * 3).fill(1);
    if (color) for (let i = 0; i < n; i++) c.set(color, i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  }
  return g.index ? g.toNonIndexed() : g;
}

export function mesh(pos, idx, colors) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3));
  if (colors) g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(colors), 3));
  if (idx) g.setIndex(idx);
  return g;
}

export const merge = (list) => mergeGeometries(list.map((g) => finish(g)));

/** Flat polygons [[x,y,z],...] turned to face the viewer, each with a wall dropping to `skirt`. */
export function facets(polys, skirt = null) {
  const pos = [];
  const tri = (a, b, c) => pos.push(...a, ...b, ...c);
  for (const poly of polys) {
    let area = 0;
    for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; area += a[0] * b[1] - b[0] * a[1]; }
    const p = area < 0 ? [...poly].reverse() : poly;
    for (let i = 1; i < p.length - 1; i++) tri(p[0], p[i], p[i + 1]);
    if (skirt !== null) for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length], a0 = [a[0], a[1], skirt], b0 = [b[0], b[1], skirt];
      tri(b, a, a0); tri(b, a0, b0);
    }
  }
  return mesh(pos);
}

/** Like facets(), but every triangle is gently domed. */
export function pillow(polys, { bulge = 0.02, skirt = null, n = 14 } = {}) {
  const parts = [];
  for (const poly of polys) {
    let area = 0;
    for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; area += a[0] * b[1] - b[0] * a[1]; }
    const p = area < 0 ? [...poly].reverse() : poly;
    for (let i = 1; i < p.length - 1; i++) {
      const [A, B, C] = [p[0], p[i], p[i + 1]], pos = [], idx = [], at = new Map();
      for (let u = 0; u <= n; u++) for (let v = 0; v <= n - u; v++) {
        const a = u / n, b = v / n, c = 1 - a - b, w = 27 * a * b * c * bulge;
        at.set(`${u}_${v}`, pos.length / 3);
        pos.push(A[0] * a + B[0] * b + C[0] * c, A[1] * a + B[1] * b + C[1] * c, A[2] * a + B[2] * b + C[2] * c + w);
      }
      for (let u = 0; u < n; u++) for (let v = 0; v < n - u; v++) {
        idx.push(at.get(`${u}_${v}`), at.get(`${u + 1}_${v}`), at.get(`${u}_${v + 1}`));
        if (v < n - u - 1) idx.push(at.get(`${u + 1}_${v}`), at.get(`${u + 1}_${v + 1}`), at.get(`${u}_${v + 1}`));
      }
      const g = mesh(pos, idx), v0 = [0, 1, 2].map((k) => idx[k]), q = (k) => [pos[k * 3], pos[k * 3 + 1]];
      const [x, y, z] = v0.map(q);
      if ((y[0] - x[0]) * (z[1] - x[1]) - (y[1] - x[1]) * (z[0] - x[0]) < 0) { const f = g.index; for (let k = 0; k < f.count; k += 3) { const s = f.getX(k); f.setX(k, f.getX(k + 1)); f.setX(k + 1, s); } }
      g.computeVertexNormals();
      parts.push(g);
    }
    if (skirt !== null) { const pos = []; p.forEach((a, i) => { const b = p[(i + 1) % p.length], a0 = [a[0], a[1], skirt], b0 = [b[0], b[1], skirt]; pos.push(...b, ...a, ...a0, ...b, ...a0, ...b0); }); parts.push(mesh(pos)); }
  }
  return merge(parts);
}

// ------------------------------------------------------------------ outlines (counter-clockwise loops)

export const circle = (r, n = 240) => Array.from({ length: n }, (_, i) => [r * Math.cos((TAU * i) / n), r * Math.sin((TAU * i) / n)]);

export const ngon = (r, n, rot = 90) => Array.from({ length: n }, (_, i) => { const a = rot * DEG + (TAU * i) / n; return [r * Math.cos(a), r * Math.sin(a)]; });

export function shield(r) {
  const c = [];
  const bez = (p0, p1, p2, p3, n) => { for (let i = 0; i < n; i++) { const t = i / n, u = 1 - t; c.push([0, 1].map((k) => u * u * u * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t * t * t * p3[k])); } };
  // From the bottom point, counter-clockwise: right side, right shoulder, top peak, left side.
  bez([0, -1.1], [0.42, -0.86], [0.93, -0.42], [0.93, 0.28], 60);
  bez([0.93, 0.28], [0.93, 0.44], [0.92, 0.6], [0.9, 0.74], 12);
  bez([0.9, 0.74], [0.56, 0.7], [0.26, 0.8], [0, 0.98], 40);
  bez([0, 0.98], [-0.26, 0.8], [-0.56, 0.7], [-0.9, 0.74], 40);
  bez([-0.9, 0.74], [-0.92, 0.6], [-0.93, 0.44], [-0.93, 0.28], 12);
  bez([-0.93, 0.28], [-0.93, -0.42], [-0.42, -0.86], [0, -1.1], 60);
  return c.map(([x, y]) => [x * r, y * r]);
}

/** Moves a counter-clockwise loop inward by d (outward when negative), keeping corners sharp and the point count. */
export function offset(pts, d) {
  const n = pts.length;
  const nor = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [-dy / l, dx / l]; };
  const out = pts.map((p, i) => {
    const n1 = nor(pts[(i + n - 1) % n], p), n2 = nor(p, pts[(i + 1) % n]);
    const k = Math.max(0.35, 1 + n1[0] * n2[0] + n1[1] * n2[1]);
    return [p[0] + ((n1[0] + n2[0]) / k) * d, p[1] + ((n1[1] + n2[1]) / k) * d];
  });
  if (Math.abs(d) < 0.004) return out;
  // Points that ended up closer to some other edge have crossed over a corner: move them onto it.
  const near = ([x, y]) => { let m = 1e9; for (let i = 0; i < n; i++) { const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % n], ex = bx - ax, ey = by - ay, q = clamp(((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1)); m = Math.min(m, Math.hypot(x - ax - ex * q, y - ay - ey * q)); } return m; };
  const ok = out.map((q) => near(q) > Math.abs(d) * 0.985 - 0.0006);
  if (ok.every(Boolean) || !ok.some(Boolean)) return out;
  const s = ok.findIndex((v, i) => v && !ok[(i + 1) % n]);
  for (let k = 0; k < n; ) {
    const i = (s + k) % n;
    if (ok[i]) { k++; continue; }
    let len = 1; while (!ok[(i + len) % n]) len++;
    const a1 = out[(i + n - 1) % n], a0 = out[(i + n - 2) % n], b0 = out[(i + len) % n], b1 = out[(i + len + 1) % n];
    const r = [a1[0] - a0[0], a1[1] - a0[1]], q = [b0[0] - b1[0], b0[1] - b1[1]], det = r[0] * q[1] - r[1] * q[0];
    let hit = [(a1[0] + b0[0]) / 2, (a1[1] + b0[1]) / 2];
    if (Math.abs(det) > 1e-9) { const u = ((b0[0] - a1[0]) * q[1] - (b0[1] - a1[1]) * q[0]) / det, x = [a1[0] + r[0] * u, a1[1] + r[1] * u]; if (Math.hypot(x[0] - hit[0], x[1] - hit[1]) < 0.25) hit = x; }
    for (let j = 0; j < len; j++) out[(i + j) % n] = hit;
    k += len;
  }
  return out;
}

/** Sweeps a cross-section [[inset, z], ...] (outside to inside) around a loop: rims, rings, lips. */
export function sweep(outline, profile, crease = 32) {
  const rings = profile.map(([d, z]) => offset(outline, d).map(([x, y]) => [x, y, z]));
  const pos = [];
  const n = outline.length;
  for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, a = rings[k][i], b = rings[k][j], c = rings[k + 1][j], d = rings[k + 1][i];
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  return toCreasedNormals(mesh(pos), crease * DEG);
}

/** Points spaced evenly along a loop, with the direction of travel. */
export function along(loop, count, phase = 0) {
  const len = [0];
  for (let i = 0; i < loop.length; i++) { const a = loop[i], b = loop[(i + 1) % loop.length]; len.push(len[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const total = len[loop.length];
  return Array.from({ length: count }, (_, k) => {
    const s = (((k + phase) / count) * total) % total;
    let i = 0;
    while (len[i + 1] < s) i++;
    const a = loop[i], b = loop[(i + 1) % loop.length], t = (s - len[i]) / (len[i + 1] - len[i] || 1);
    return { x: lerp(a[0], b[0], t), y: lerp(a[1], b[1], t), a: Math.atan2(b[1] - a[1], b[0] - a[0]) };
  });
}

/** Distance from the centre to a star-shaped loop in direction (cos, sin). */
export function radiusOf(loop) {
  return (th) => {
    const c = Math.cos(th), s = Math.sin(th);
    let best = 0;
    for (let i = 0; i < loop.length; i++) {
      const [ax, ay] = loop[i], [bx, by] = loop[(i + 1) % loop.length];
      const ex = bx - ax, ey = by - ay, det = c * -ey + s * ex;
      if (Math.abs(det) < 1e-12) continue;
      const t = (ax * -ey + ay * ex) / det, u = (c * ay - s * ax) / det;
      if (t > 0 && u >= -1e-9 && u <= 1 + 1e-9 && t > best) best = t;
    }
    return best;
  };
}

/** The filled face inside a loop: a polar grid with relief z(x, y, r, th, t) and colour(x, y, t). */
export function face(loop, { z, color, nr = 130, na = 960 }) {
  const rho = radiusOf(loop);
  const rs = Array.from({ length: na }, (_, j) => rho((TAU * j) / na));
  const pos = [0, 0, z(0, 0, 0, 0, 0)], col = [...color(0, 0, 0)], idx = [];
  for (let i = 1; i <= nr; i++) for (let j = 0; j < na; j++) {
    const t = i / nr, th = (TAU * j) / na, r = rs[j] * t, x = r * Math.cos(th), y = r * Math.sin(th);
    pos.push(x, y, z(x, y, r, th, t)); col.push(...color(x, y, t));
  }
  const at = (i, j) => 1 + (i - 1) * na + (j % na);
  for (let j = 0; j < na; j++) idx.push(0, at(1, j), at(1, j + 1));
  for (let i = 1; i < nr; i++) for (let j = 0; j < na; j++) idx.push(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j), at(i + 1, j + 1), at(i, j + 1));
  const g = mesh(pos, idx, col);
  g.computeVertexNormals();
  return g;
}

// ------------------------------------------------------------------ relief from vector shapes

const svg = new SVGLoader();
/** SVG path data (100×100 box, y down) → loops in local units (−1..1, y up). `xf` is applied first. */
export function loops(d, xf = {}) {
  const { rot = 0, s = 1, sx = 1, tx = 0, ty = 0, cx = 50, cy = 50 } = xf;
  const c = Math.cos(rot * DEG), k = Math.sin(rot * DEG);
  const out = [];
  for (const p of svg.parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${d}"/></svg>`).paths) for (const sp of p.subPaths) {
    const pts = [];
    for (const q of sp.getPoints(20)) {
      const x = (q.x - cx) * s * sx, y = (q.y - cy) * s;
      const X = cx + tx + x * c - y * k, Y = cy + ty + x * k + y * c;
      const v = [(X - 50) / 50, (50 - Y) / 50], last = pts[pts.length - 1];
      if (!last || Math.hypot(v[0] - last[0], v[1] - last[1]) > 1e-5) pts.push(v);
    }
    out.push(pts);
  }
  return out;
}

function segments(ls, closed) {
  const s = [];
  for (const l of ls) for (let i = 0; i < l.length - (closed ? 0 : 1); i++) { const a = l[i], b = l[(i + 1) % l.length]; s.push(a[0], a[1], b[0], b[1]); }
  return new Float64Array(s);
}

/** Signed distance (inside > 0) to filled loops, even-odd. */
export function fill(ls) {
  const s = segments(ls, true);
  return (x, y) => {
    let m = 1e9, inside = false;
    for (let i = 0; i < s.length; i += 4) {
      const ax = s[i], ay = s[i + 1], bx = s[i + 2], by = s[i + 3], ex = bx - ax, ey = by - ay;
      const t = clamp(((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1e-12));
      const dx = x - ax - ex * t, dy = y - ay - ey * t, d = dx * dx + dy * dy;
      if (d < m) m = d;
      if (ay > y !== by > y && x < (ex * (y - ay)) / (by - ay) + ax) inside = !inside;
    }
    return inside ? Math.sqrt(m) : -Math.sqrt(m);
  };
}

/** Signed distance to a line of width w. */
export function stroke(ls, w) {
  const s = segments(ls, false);
  return (x, y) => {
    let m = 1e9;
    for (let i = 0; i < s.length; i += 4) {
      const ax = s[i], ay = s[i + 1], ex = s[i + 2] - ax, ey = s[i + 3] - ay;
      const t = clamp(((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1e-12));
      const dx = x - ax - ex * t, dy = y - ay - ey * t, d = dx * dx + dy * dy;
      if (d < m) m = d;
    }
    return w / 2 - Math.sqrt(m);
  };
}

export const bounds = (ls, pad = 0) => {
  let a = 1e9, b = 1e9, c = -1e9, d = -1e9;
  for (const l of ls) for (const [x, y] of l) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
  return [a - pad, b - pad, c + pad, d + pad];
};

/** Cross-sections: height (0..1) at a distance `d` inside the edge, with bevel width r. */
export const PROFILE = {
  flat: (d, r) => smooth(0, r, d),
  round: (d, r) => { const t = clamp(d / r); return Math.sqrt(1 - (1 - t) * (1 - t)); },
  chisel: (d, r) => clamp(d / r),
};

/**
 * Turns a signed-distance shape into a solid raised relief. The silhouette is cut exactly (marching
 * squares) so edges stay smooth, and a wall drops from the edge to `floor`.
 */
export function relief({ sd, box, cell = 0.011, z, floor, color }) {
  const [x0, y0, x1, y1] = box;
  const nx = Math.max(4, Math.ceil((x1 - x0) / cell)), ny = Math.max(4, Math.ceil((y1 - y0) / cell));
  const dx = (x1 - x0) / nx, dy = (y1 - y0) / ny, W = nx + 1;
  const D = new Float64Array(W * (ny + 1));
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const v = sd(x0 + i * dx, y0 + j * dy); D[j * W + i] = Math.abs(v) < 1e-7 ? 1e-7 : v; }
  const pos = [], col = [], idx = [], ids = new Map(), wall = [];
  const put = (key, x, y, d) => {
    let id = ids.get(key);
    if (id === undefined) { id = pos.length / 3; ids.set(key, id); pos.push(x, y, z(Math.max(d, 0), x, y)); if (color) col.push(...color(x, y, Math.max(d, 0))); }
    return id;
  };
  const corner = (i, j) => put(j * W + i, x0 + i * dx, y0 + j * dy, D[j * W + i]);
  const cut = (i, j, k, l) => {
    const a = D[j * W + i], b = D[l * W + k], t = a / (a - b);
    const key = `${Math.min(j * W + i, l * W + k)}_${Math.max(j * W + i, l * W + k)}`;
    return put(key, x0 + (i + (k - i) * t) * dx, y0 + (j + (l - j) * t) * dy, 0);
  };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
    const inn = c.map(([a, b]) => D[b * W + a] > 0);
    if (!inn.some(Boolean)) continue;
    if (inn.every(Boolean)) {
      const [a, b, e, f] = c.map(([p, q]) => corner(p, q));
      // Split along the diagonal that follows the crease.
      if (Math.abs(pos[a * 3 + 2] - pos[e * 3 + 2]) <= Math.abs(pos[b * 3 + 2] - pos[f * 3 + 2])) idx.push(a, b, e, a, e, f);
      else idx.push(a, b, f, b, e, f);
      continue;
    }
    const poly = [], edge = [];
    for (let k = 0; k < 4; k++) {
      const p = c[k], q = c[(k + 1) % 4];
      if (inn[k]) poly.push(corner(...p));
      if (inn[k] !== inn[(k + 1) % 4]) { const v = cut(...p, ...q); edge.push([v, inn[k]]); poly.push(v); }
    }
    for (let k = 1; k < poly.length - 1; k++) idx.push(poly[0], poly[k], poly[k + 1]);
    for (let k = 0; k < edge.length; k++) if (edge[k][1]) wall.push([edge[k][0], edge[(k + 1) % edge.length][0]]);
  }
  const top = mesh(pos, idx, color ? col : null);
  top.computeVertexNormals();
  if (floor === undefined || !wall.length) return finish(top);
  // Walls get their own vertices (a hard edge), with normals from the shape's gradient.
  const wp = [], wn = [], wc = [];
  const e = cell * 0.5;
  const nrm = (v) => { const x = pos[v * 3], y = pos[v * 3 + 1]; const gx = sd(x + e, y) - sd(x - e, y), gy = sd(x, y + e) - sd(x, y - e), l = Math.hypot(gx, gy) || 1; return [-gx / l, -gy / l, 0]; };
  for (const [a, b] of wall) {
    const A = pos.slice(a * 3, a * 3 + 3), B = pos.slice(b * 3, b * 3 + 3), A0 = [A[0], A[1], floor], B0 = [B[0], B[1], floor], na = nrm(a), nb = nrm(b);
    wp.push(...B, ...A, ...A0, ...B, ...A0, ...B0); wn.push(...nb, ...na, ...na, ...nb, ...na, ...nb);
    if (color) { const ca = col.slice(a * 3, a * 3 + 3), cb = col.slice(b * 3, b * 3 + 3); wc.push(...cb, ...ca, ...ca, ...cb, ...ca, ...cb); }
  }
  const w = mesh(wp, null, color ? wc : null);
  w.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(wn), 3));
  return merge([top, w]);
}
