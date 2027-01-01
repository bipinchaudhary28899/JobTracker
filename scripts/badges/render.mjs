// Renders the achievement badges on this computer's graphics chip, through Chrome, and saves them
// where the apps read them. See README.md. Usage: npm run badges [-- applications offers-gold ...]
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { COMBOS, SERIES } from "../../src/lib/achievements.ts";
import { save } from "./save.mjs";

const QUALITY = { size: 512, ss: 2, spp: 64, bounces: 4 };
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const only = process.argv.slice(2);
const jobs = SERIES.flatMap((s) => s.rungs.map((r) => ({ name: `${s.key}-${r.tier}`, series: s.key, group: s.group, tier: r.tier, label: s.percent ? `${r.at}%` : String(r.at) })))
  .concat(COMBOS.map((c) => ({ name: `${c.key}-${c.tier}`, series: c.key, group: "combo", tier: c.tier, label: "" })))
  .filter((j) => !only.length || only.includes(j.name) || only.includes(j.series));
if (!jobs.length) throw new Error(`No badge matches ${only.join(", ")}`);

const TYPES = { ".js": "text/javascript", ".html": "text/html", ".ttf": "font/ttf" };
const server = createServer((req, res) => {
  const path = normalize(new URL(req.url, "http://x").pathname);
  try {
    const file = join(import.meta.dirname, path === "/" ? "index.html" : path);
    const body = readFileSync(file);
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));

const profile = mkdtempSync(join(tmpdir(), "badges-"));
const chrome = spawn(CHROME, [
  "--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--enable-gpu", "--ignore-gpu-blocklist",
  ...(process.platform === "darwin" ? ["--use-angle=metal"] : []), "--no-first-run", "--no-default-browser-check", "--disable-extensions", "about:blank",
], { stdio: ["ignore", "ignore", "pipe"] });

try {
  const wsUrl = await new Promise((ok, no) => {
    let out = "";
    chrome.on("error", no);
    chrome.stderr.on("data", (d) => { out += d; const m = out.match(/ws:\/\/\S+/); if (m) ok(m[0]); });
    setTimeout(() => no(new Error(`Chrome didn't start: ${out}`)), 20_000).unref();
  });
  const tabs = await (await fetch(wsUrl.replace("ws://", "http://").replace(/\/devtools.*/, "/json"))).json();
  const ws = new WebSocket(tabs.find((t) => t.type === "page").webSocketDebuggerUrl);
  await new Promise((ok) => (ws.onopen = ok));
  const waiting = new Map();
  let id = 0;
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id); }
    else if (m.method === "Runtime.exceptionThrown") console.error("Page error:", m.params.exceptionDetails.exception?.description);
  };
  const send = (method, params = {}) => new Promise((ok) => { waiting.set(++id, ok); ws.send(JSON.stringify({ id, method, params })); });
  const run = async (expression) => {
    const { result } = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? "The page failed");
    return result.result.value;
  };
  await send("Runtime.enable");
  await send("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/` });
  for (let i = 0; i < 100 && !(await run("!!window.ready").catch(() => false)); i++) await new Promise((ok) => setTimeout(ok, 200));
  await run("window.ready.then(() => true)");
  console.log(`${jobs.length} badges on ${await run("window.gpu()")}`);
  for (const [i, { name, ...spec }] of jobs.entries()) {
    const b64 = await run(`window.renderBadge(${JSON.stringify({ spec, ...QUALITY })})`);
    const raw = { width: QUALITY.size, height: QUALITY.size, channels: 4 };
    await save(name, { data: Buffer.from(b64, "base64"), raw });
    console.log(`${i + 1}/${jobs.length} ${name}`);
  }
} finally {
  const gone = new Promise((ok) => chrome.once("exit", ok));
  chrome.kill();
  server.close();
  await gone;
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.exit(0);
