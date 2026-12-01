// Checks manifest.json: valid JSON, minimal permissions, and every referenced file exists.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

test("manifest basics", () => {
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.name, "JobTracker");
  assert.equal(manifest.version, "1.0.0");
  assert.equal(manifest.background.service_worker, "background.js");
  assert.equal(manifest.action.default_popup, "popup.html");
  assert.equal(manifest.options_ui.page, "options.html");
});

test("permissions are minimal", () => {
  assert.deepEqual([...manifest.permissions].sort(), ["activeTab", "scripting", "storage"]);
  assert.deepEqual(manifest.optional_permissions, ["tabs"]);
  assert.deepEqual(manifest.host_permissions, ["http://localhost:3100/*"]);
  assert.deepEqual([...manifest.optional_host_permissions].sort(), ["http://*/*", "https://*/*"]);
  assert.ok(!("content_scripts" in manifest), "no always-on content scripts");
  assert.ok(!JSON.stringify(manifest).includes("<all_urls>"));
});

test("every file the manifest references exists", () => {
  const files = [
    ...Object.values(manifest.icons),
    ...Object.values(manifest.action.default_icon),
    manifest.action.default_popup,
    manifest.options_ui.page,
    manifest.background.service_worker,
  ];
  for (const f of files) assert.ok(exists(f), "missing " + f);
});

test("icons have the sizes they claim", () => {
  for (const [size, rel] of Object.entries(manifest.icons)) {
    const buf = fs.readFileSync(path.join(ROOT, rel));
    assert.equal(buf.toString("ascii", 1, 4), "PNG", rel + " is a PNG");
    assert.equal(buf.readUInt32BE(16), Number(size), rel + " width");
    assert.equal(buf.readUInt32BE(20), Number(size), rel + " height");
  }
});

test("every script, stylesheet, image and font the pages load exists, and nothing is remote", () => {
  const refs = [];
  for (const page of ["popup.html", "options.html"]) {
    const html = fs.readFileSync(path.join(ROOT, page), "utf8");
    for (const m of html.matchAll(/(?:src|href)="([^"#]+)"/g)) refs.push(m[1]);
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>\s*\S/, page + " has no inline scripts (MV3 CSP)");
    assert.doesNotMatch(html, /\son[a-z]+="/i, page + " has no inline event handlers");
  }
  for (const css of fs.readdirSync(path.join(ROOT, "styles"))) {
    const text = fs.readFileSync(path.join(ROOT, "styles", css), "utf8");
    for (const m of text.matchAll(/url\("?([^")]+)"?\)/g)) refs.push(path.join("styles", m[1]));
  }
  const bg = fs.readFileSync(path.join(ROOT, "background.js"), "utf8");
  for (const m of bg.matchAll(/importScripts\(([^)]*)\)/g)) for (const s of m[1].matchAll(/"([^"]+)"/g)) refs.push(s[1]);
  const popup = fs.readFileSync(path.join(ROOT, "popup.js"), "utf8");
  for (const m of popup.matchAll(/files:\s*\[([^\]]*)\]/g)) for (const s of m[1].matchAll(/"([^"]+)"/g)) refs.push(s[1]);

  assert.ok(refs.length > 10);
  for (const r of refs) {
    assert.doesNotMatch(r, /^(https?:)?\/\//, "remote resource " + r);
    assert.ok(exists(path.normalize(r)), "missing " + r);
  }
});

test("all JavaScript parses", () => {
  const vm = require("node:vm");
  const walk = (dir) =>
    fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((d) =>
      d.isDirectory() ? (["node_modules", "test"].includes(d.name) ? [] : walk(path.join(dir, d.name))) : [path.join(dir, d.name)],
    );
  const js = walk(".").filter((f) => f.endsWith(".js"));
  assert.ok(js.length >= 6, "found " + js.join(", "));
  for (const f of js) new vm.Script(fs.readFileSync(path.join(ROOT, f), "utf8"), { filename: f });
});
