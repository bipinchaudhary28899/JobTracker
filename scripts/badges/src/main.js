import * as THREE from "three";
import { WebGLPathTracer } from "three-gpu-pathtracer";
import { buildBadge, loadFont, studio } from "./badge.js";

const env = studio();
let renderer = null, tracer = null;

function start() {
  renderer?.dispose();
  renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true });
  renderer.setPixelRatio(1);
  tracer = new WebGLPathTracer(renderer);
  Object.assign(tracer, { renderDelay: 0, fadeDuration: 0, minSamples: 0, rasterizeScene: false, renderToCanvas: false, filterGlossyFactor: 0.4 });
}

/** On a cold start the first tracer loses the clear coat (black enamel), so test one and replace it if needed. */
async function warmUp() {
  for (let i = 0; i < 5; i++) {
    start();
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(20, 1, 0.1, 50);
    scene.environment = env; cam.position.z = 6;
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.MeshPhysicalMaterial({ color: 0x3b7bff, clearcoat: 1, clearcoatRoughness: 0.03 })));
    renderer.setSize(32, 32, false); tracer.tiles.set(1, 1); tracer.setScene(scene, cam);
    for (let g = 0; tracer.samples < 3 && g < 400; g++) { tracer.renderSample(); await new Promise((r) => setTimeout(r)); }
    const px = new Float32Array(4); renderer.readRenderTargetPixels(tracer.target, 16, 16, 1, 1, px);
    if (px[2] > 0) return i;
  }
  throw new Error("Clear coat stays black");
}

/** Filmic curve (ACES fit). Part of it works on brightness alone, so bright gold stays gold instead of going white. */
const aces = (x) => { const v = Math.max(0, x); return Math.min(1, (v * (2.51 * v + 0.03)) / (v * (2.43 * v + 0.59) + 0.14)); };
const srgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
const tone = (r, g, b, out) => {
  const m = Math.max(r, g, b, 1e-6), k = aces(m) / m, h = 0.62;
  out[0] = srgb(Math.min(1, aces(r) * (1 - h) + r * k * h)); out[1] = srgb(Math.min(1, aces(g) * (1 - h) + g * k * h)); out[2] = srgb(Math.min(1, aces(b) * (1 - h) + b * k * h));
};

window.ready = loadFont("/InterTight_800ExtraBold.ttf").then(warmUp);
/** The graphics chip doing the work (a software renderer would take hours). */
window.gpu = () => { const gl = renderer.getContext(), e = gl.getExtension("WEBGL_debug_renderer_info"); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : "?"; };

/** Renders one badge at size×size (traced at `ss` times that) and returns straight-alpha RGBA, base64. */
window.renderBadge = async ({ spec, size, ss, spp, bounces }) => {
  const { root, half } = buildBadge(spec);
  const scene = new THREE.Scene();
  scene.background = null;
  scene.environment = env;
  scene.add(root);
  const fov = 16, cam = new THREE.PerspectiveCamera(fov, 1, 0.1, 100);
  cam.position.z = half / Math.tan((fov / 2) * (Math.PI / 180));
  const px = size * ss;
  renderer.setSize(px, px, false);
  tracer.bounces = bounces;
  tracer.tiles.set(2, 2);
  tracer.setScene(scene, cam);
  const one = new Float32Array(4);
  let guard = 0;
  while (tracer.samples < spp && guard++ < spp * 40) {
    tracer.renderSample();
    if (guard % 8 === 0) { renderer.readRenderTargetPixels(tracer.target, 0, 0, 1, 1, one); await new Promise((r) => setTimeout(r)); }
  }
  const buf = new Float32Array(px * px * 4);
  renderer.readRenderTargetPixels(tracer.target, 0, 0, px, px, buf);
  const out = new Uint8ClampedArray(size * size * 4), px3 = [0, 0, 0];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) {
      const k = (((size - 1 - y) * ss + j) * px + x * ss + i) * 4, al = Math.min(1, buf[k + 3]);
      // Tone-map before averaging, so bright glints don't alias.
      tone(buf[k], buf[k + 1], buf[k + 2], px3);
      r += px3[0] * al; g += px3[1] * al; b += px3[2] * al; a += al;
    }
    const o = (y * size + x) * 4;
    if (a > 0) { out[o] = (r / a) * 255; out[o + 1] = (g / a) * 255; out[o + 2] = (b / a) * 255; }
    out[o + 3] = (a / (ss * ss)) * 255;
  }
  root.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  let s = "";
  for (let i = 0; i < out.length; i += 32768) s += String.fromCharCode(...out.subarray(i, i + 32768));
  return btoa(s);
};
