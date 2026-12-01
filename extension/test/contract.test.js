// The popup's form values must be ones the JobTracker server accepts (src/lib/constants.ts).
// Skipped when the extension folder is used on its own, outside the web app repo.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const X = require("../lib/extract.js");

const CONSTANTS = path.join(__dirname, "..", "..", "src", "lib", "constants.ts");
const has = fs.existsSync(CONSTANTS);

const list = (src, name) => {
  const m = src.match(new RegExp("export const " + name + " = \\[([^\\]]*)\\]"));
  return m ? [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]) : null;
};

test("work modes and employment types match the server", { skip: !has && "web app source not found" }, () => {
  const src = fs.readFileSync(CONSTANTS, "utf8");
  assert.deepEqual([...X.WORK_MODES].sort(), list(src, "WORK_MODES").sort());
  assert.deepEqual([...X.EMPLOYMENT_TYPES].sort(), list(src, "EMPLOYMENT_TYPES").sort());
});

test("the popup's statuses exist on the server", { skip: !has && "web app source not found" }, () => {
  const src = fs.readFileSync(CONSTANTS, "utf8");
  const popup = fs.readFileSync(path.join(__dirname, "..", "popup.html"), "utf8");
  const statuses = [...popup.matchAll(/name="status" value="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(statuses, ["applied", "saved", "interested"]);
  for (const s of statuses) assert.match(src, new RegExp('key: "' + s + '"'));
  const modes = [...popup.matchAll(/<select id="f-workMode">([\s\S]*?)<\/select>/g)][0][1];
  for (const m of X.WORK_MODES) assert.ok(modes.includes("<option>" + m + "</option>"), m);
});
