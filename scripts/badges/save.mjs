// Writes one rendered badge in every size the apps use.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

const root = join(import.meta.dirname, "../..");
const FILES = [
  ["public/badges/512", "webp", 512], // the large view
  ["public/badges/256", "webp", 256], // everywhere else, web and Android
  ["assets/badges", "png", 224], // the share image, which can't be relied on to read WebP
];

/** `name` is "applications-gold"; `data` is the 512 px render (a file, or pixels described by `raw`). */
export async function save(name, { data, raw }) {
  for (const [dir, ext, px] of FILES) {
    mkdirSync(join(root, dir), { recursive: true });
    const img = sharp(data, { raw }).resize(px, px);
    if (ext === "webp") img.webp({ quality: 86, alphaQuality: 90, effort: 6, smartSubsample: true });
    else img.png({ palette: true, quality: 92, effort: 10 });
    await img.toFile(join(root, dir, `${name}.${ext}`));
  }
}
