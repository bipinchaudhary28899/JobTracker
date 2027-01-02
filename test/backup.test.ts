// Run with: npm test
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import type { z } from "zod";
import * as phone from "../mobile/src/backup";
import { pdfParts, sendBackup, sendPdfs } from "../src/lib/backup-client";
import { BackupSchema, backupIssues, backupSummary, LINKS, ROWS, sameRows, type Section } from "../src/lib/backup-schema";
import { CandidateProfileSchema, EMPTY_PROFILE } from "../src/lib/candidate-profile";
import { WATCH_COMPANIES } from "../src/lib/watch-companies";
import { DEFAULT_REMINDER_SETTINGS, reminderColumns } from "../src/lib/reminder-settings";

const snake = (name: string) => name.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

// ---------------------------------------------------------------- nothing is left out by accident

/** Every table and its columns, read from the migrations. */
function database() {
  const tables = new Map<string, string[]>();
  for (const f of readdirSync("db/migrations").sort()) {
    const sql = readFileSync(`db/migrations/${f}`, "utf8").replace(/--.*/g, "");
    assert.doesNotMatch(sql, /\b(drop (table|column)|rename (to|column))\b/i, `${f}: teach this test to read it`);
    for (const [, table, body] of sql.matchAll(/create table (\w+) \(\n([\s\S]*?)\n\);/g)) {
      tables.set(table, [...body.matchAll(/^ {2}(\w+) /gm)].map((m) => m[1]).filter((c) => !/^(primary|unique|check|constraint|foreign)$/.test(c)));
    }
    for (const [, table, change] of sql.matchAll(/alter table (\w+)([^;]*);/g)) {
      for (const [, column] of change.matchAll(/add column (\w+)/g)) tables.get(table)!.push(column);
    }
  }
  return tables;
}

/** Tables a backup doesn't have, and why. */
const NOT_SAVED: Record<string, string> = {
  access_log: "security record: must not be editable through a file", agent_events: "record of what AI agents did", agent_keys: "keys",
  oauth_clients: "sign-ins of AI agents", oauth_codes: "sign-ins of AI agents", privacy_requests: "messages to JobTracker", upgrade_requests: "messages to JobTracker",
  refer_pages: "a public link: the screen says so", referral_offers: "come in through that link", share_links: "a public link: the screen says so",
  admin_log: "not a student's", admin_logins: "sign-in to the admin panel", app_settings: "not a student's", wrap_totals: "worked out from the other tables", wrap_refreshes: "not a student's", rate_limits: "not a student's",
};
/** Columns a backup doesn't have, and why. user_id is always the account that restores. */
const NOT_SAVED_COLUMNS: Record<string, Record<string, string>> = {
  portals: { password_ciphertext: "a password", credentials_updated_at: "belongs to the password", login_origin: "belongs to the password: the extension fills it in there", check_error: "the next check fills it in again" },
  resume_versions: { pdf_size: "worked out from the PDF", has_tex: "worked out from the text" },
  resume_revisions: { tex_source: "in resumeTexts", text_hash: "is `text`" },
  openings: { facts: "read from the description again", closed_at: "the next check fills it in again" },
  interview_rounds: { updated_at: "set by the database" }, contacts: { updated_at: "set by the database" }, referrals: { updated_at: "set by the database" },
  daily_tasks: { updated_at: "set by the database" }, daily_task_logs: { updated_at: "set by the database" },
  notification_states: { updated_at: "not shown" }, visibility_counts: { updated_at: "not shown" }, candidate_profiles: { updated_at: "not shown" },
  linkedin_drafts: { updated_at: "set by the database", image: "pictures would make the file many times bigger: the screen says so", image_type: "belongs to the picture" },
  experiment_applications: { assigned_at: "not shown" },
  status_events: { id: "nothing points at it" }, activities: { id: "nothing points at it" },
  salary_talks: { id: "nothing points at it" }, salary_benchmarks: { id: "nothing points at it" },
  users: Object.fromEntries([
    "id", "email", "name", "password_hash", "google_sub", "avatar_url", "created_at", "sessions_valid_after", "role", "plan", "plan_updated_at", "premium_welcomed_at", "badges_celebrated",
    "privacy_notice_version", "privacy_consent_at", "nominee_name", "nominee_email",
  ].map((c) => [c, "who the student is and what they agreed to: a file must not change it"])),
};

test("everything a student saves is in the backup, or left out on purpose", () => {
  const s = BackupSchema.shape;
  const saved = new Map(Object.entries(ROWS).map(([section, row]) => [snake(section), Object.keys(row.shape).map(snake)]));
  saved.set("users", [...Object.keys(s.settings.shape), ...Object.keys(reminderColumns(DEFAULT_REMINDER_SETTINGS))].map(snake));
  saved.set("candidate_profiles", Object.keys(CandidateProfileSchema.shape).map(snake));
  // These have code of their own. Their columns are listed, so that a new one fails here.
  saved.set("resume_files", ["resume_version_id", "pdf", "tex_source", "pdf_revision", "updated_at"]);
  saved.set("experiments", ["id", ...Object.keys(s.experiments.unwrap().element.shape).map(snake)]);
  saved.set("experiment_arms", ["id", "experiment_id", "label", "details", "position"]);
  saved.set("experiment_applications", ["application_id", "arm_id"]);
  const lpa = (c: string) => (/^(ctc|fixed|joining|low|typical|high)$/.test(c) ? `${c}_lpa` : c);
  saved.set("salary_talks", Object.keys(s.salaryTalks.unwrap().element.shape).map(snake).map(lpa));
  saved.set("salary_benchmarks", Object.keys(s.salaryBenchmarks.unwrap().element.shape).map(snake).map(lpa));

  const missing: string[] = [];
  const tables = database();
  assert.ok(tables.size > 30 && tables.get("applications")!.includes("resume_revision_id"), "the migrations were read");
  for (const [table, columns] of tables) {
    if (NOT_SAVED[table]) continue;
    const here = saved.get(table);
    if (!here) { missing.push(table); continue; }
    for (const c of columns) if (c !== "user_id" && !here.includes(c) && !NOT_SAVED_COLUMNS[table]?.[c]) missing.push(`${table}.${c}`);
  }
  assert.deepEqual(missing, [], "add these to ROWS in src/lib/backup-schema.ts, or say here why they're left out");
});

test("no password or key is ever in a backup", () => {
  for (const [section, row] of Object.entries(ROWS)) {
    for (const field of Object.keys(row.shape)) assert.doesNotMatch(field, /passw|cipher|secret|token|hash(?!tags)|^key_/i, `${section}.${field}`);
  }
});

test("every field that names another row is known, so its id is checked and carried over", () => {
  const links = LINKS as Record<string, Record<string, Section>>;
  for (const [section, row] of Object.entries(ROWS)) {
    for (const field of Object.keys(row.shape)) if (/Id$/.test(field)) assert.ok(links[section]?.[field], `${section}.${field}`);
  }
});

// ---------------------------------------------------------------- files

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const at = "2026-12-01T10:00:00.000Z";
const settings = {
  timezone: "Asia/Kolkata", track: "software", weeklyActivityGoal: 25, monthlyActivityGoal: 100, weeklyApplicationGoal: 20, weeklyPortalGoal: 5,
  weeklyRecruiterGoal: 5, weeklyAssessmentGoal: 2, weeklyPrepGoal: 3, countedActivityTypes: ["applied"],
};
const resume = (n: number, o: object = {}) => ({ id: uuid(n), name: `resume_${n}`, focus: null, createdAt: at, ...o });
const portal = {
  id: uuid(1), name: "Acme", url: "https://acme.example", category: "Company Careers", firstExplored: null, lastVisited: null, visits: 0, jobsDiscovered: 0,
  isFavorite: false, isPreset: false, notes: null, loginEmail: null, loginUsername: null, signInMethod: null, createdAt: at,
};
/** As the first versions of JobTracker wrote it. */
const older = {
  app: "jobtracker", version: 1, exportedAt: at, account: { email: "a@b.example", name: "A" }, settings, portals: [portal],
  resumeVersions: [resume(2)], applications: [], interviewRounds: [], statusEvents: [], activities: [], notificationStates: [],
};
const text = "a".repeat(32), pdf = "b".repeat(64), pdf2 = "c".repeat(64);
const opening = {
  id: uuid(3), portalId: uuid(1), applicationId: null, company: "Acme", title: "Engineer", location: null, url: "https://acme.example/1", postedAt: null,
  firstSeenAt: at, status: "new", description: null, detailsCheckedAt: null, dismissReason: null,
};
const full = {
  ...older, resumeVersions: [resume(2, { text, pdf, pdfRevision: 1 })], candidateProfile: EMPTY_PROFILE, salaryTalks: [], salaryBenchmarks: [], experiments: [],
  visibilityCounts: [], contacts: [], referrals: [], openings: [opening], dailyTasks: [], dailyTaskLogs: [], resumeRevisions: [], resumeSuggestions: [],
  linkedinPosts: [], linkedinDrafts: [], linkedinReports: [],
  resumeTexts: { [text]: "\\documentclass{article}" }, resumePdfs: { [pdf]: "JVBERi0=" },
};
const problems = (file: unknown) => { const r = BackupSchema.safeParse(file); return r.success ? [] : backupIssues(r.error); };

const me = "A@b.example", someoneElse = "c@d.example";

test("older files still open, and the screen says what they don't have", () => {
  assert.deepEqual(problems(older), []);
  assert.deepEqual(problems(full), []);
  const kept = ["profile", "salary notes", "experiments", "LinkedIn and Naukri numbers", "resume files", "contacts", "referrals", "job openings", "daily tasks", "LinkedIn posts"];
  assert.deepEqual(backupSummary(BackupSchema.parse(older), me).kept, kept);
  // Another account's file replaces the applications, and with them what's noted on them.
  assert.deepEqual(backupSummary(BackupSchema.parse(older), someoneElse).kept, kept.filter((k) => k !== "salary notes" && k !== "experiments"));
  assert.deepEqual(backupSummary(BackupSchema.parse(full), me).kept, []);
});

test("the screen knows whether a file is from this account", () => {
  const own = (file: unknown, email: string) => backupSummary(BackupSchema.parse(file), email).own;
  assert.deepEqual([own(older, me), own(older, someoneElse), own({ ...older, account: undefined }, me)], [true, false, false]);
});

test("the app shows the same summary as the website", () => {
  for (const file of [older, full, { ...older, account: undefined }]) for (const email of [me, someoneElse]) {
    assert.deepEqual(phone.backupSummary(JSON.parse(JSON.stringify(file)), email), backupSummary(BackupSchema.parse(file), email));
  }
  for (const other of [null, 5, [], {}, { ...older, app: "x" }, { app: "jobtracker" }]) assert.equal(phone.backupSummary(other, me), null);
});

test("a file whose parts don't fit together is refused", () => {
  assert.match(problems({ ...full, openings: [{ ...opening, portalId: uuid(9) }] })[0], /^openings\.0\.portalId: It points at something/);
  assert.match(problems({ ...full, resumeTexts: {} })[0], /^resumeVersions\.0\.text: The resume's text isn't in the file/);
  assert.match(problems({ ...full, portals: [portal, { ...portal, name: "Other" }] })[0], /^portals: The file repeats an id/);
  assert.match(problems({ ...full, resumeVersions: [resume(2), resume(4, { name: "resume_2" })] })[0], /Duplicate name/);
});

test("a file is never refused for a long text: the database has the last word on lengths", () => {
  const long = "a".repeat(100_000), edit = { before: long, after: long, reason: long, evidence: [{ source: long, quote: long }] };
  for (const [section, row] of Object.entries(ROWS)) {
    for (const [field, type] of Object.entries(row.shape) as [string, z.ZodType][]) {
      for (const value of [long, [long], [{ question: long, topic: long, notes: long }], [edit]]) {
        const issues = type.safeParse(value).error?.issues ?? [];
        const other = new Set(issues.filter((i) => i.code === "invalid_type").map((i) => String(i.path)));
        assert.ok(!issues.some((i) => i.code === "too_big" && !other.has(String(i.path))), `${section}.${field}`);
      }
    }
  }
});

test("an id in capitals is the same id", () => {
  const id = "65efe230-de76-4418-9d67-9299dad6fb7e";
  const b = BackupSchema.parse({ ...full, portals: [{ ...portal, id: id.toUpperCase() }], openings: [{ ...opening, portalId: id }] });
  assert.equal(b.portals[0].id, id);
  assert.match(problems({ ...older, portals: [{ ...portal, id }, { ...portal, id: id.toUpperCase(), name: "Other" }] })[0], /^portals: The file repeats an id/);
});

test("a link that runs something or opens another app is dropped, everything else stays as it was typed", () => {
  const url = (v: string) => BackupSchema.parse({ ...older, portals: [{ ...portal, url: v }] }).portals[0].url;
  for (const bad of ["javascript:alert(1)", " java\nscript:alert(1)", "\u0001javascript:alert(1)", "data:text/html,x", "upi://pay?pa=x", "upi:pay", "intent://x#Intent;end", "tel:123"]) {
    assert.equal(url(bad), null, bad);
  }
  for (const fine of ["https://acme.example/jobs", "HTTP://acme.example", "www.acme.example/jobs", "REF:ABC-123", "ABC123", "localhost:3000/jobs"]) assert.equal(url(fine), fine);
  // An opening is nothing without its link.
  const b = BackupSchema.parse({ ...full, openings: [opening, { ...opening, id: uuid(5), url: "javascript:alert(1)" }] });
  assert.deepEqual(b.openings!.map((o) => o.id), [opening.id]);
});

test("the server is only sent to job boards by name, and a file can't choose where a password is filled in", () => {
  const read = (o: object) => BackupSchema.parse({ ...older, portals: [{ ...portal, ...o }] }).portals[0];
  for (const { ats, slug } of WATCH_COMPANIES) if (ats) assert.equal(read({ ats, atsSlug: slug }).atsSlug, slug, "if a job board's address names a site, add that site to SITES, or restoring drops it");
  for (const slug of ["acme", "Acme-1", "acme|wd5|External_Careers", "acme.eightfold.ai|acme.example", "explore.jobs.netflix.net|netflix.com"]) {
    assert.equal(read({ ats: "workday", atsSlug: slug }).atsSlug, slug);
  }
  for (const slug of ["acme.example|x", "localhost|x", "eightfold.ai.acme.example|x", "acme.example/x|y", "169.254.169.254|x", "[::1]|x", "acme.example:8080|x", "a@acme.example|x", "acme|../x", "acme?x|y", "acme#|x", "acme\n|x", ""]) {
    assert.equal(read({ ats: "workday", atsSlug: slug }).atsSlug, null, slug);
  }
  assert.ok(!("loginOrigin" in read({ loginOrigin: "https://evil.example" })));
});

test("a row that's here under another id is recognised, and never taken for two", () => {
  type R = { id: string; name: string; day?: string };
  const match = (file: R[], here: R[], ...keys: ((r: R) => unknown)[]) => [...sameRows(file, here, keys)];
  const name = (r: R) => r.name, both = (r: R) => [r.name, r.day];
  assert.deepEqual(match([{ id: "1", name: "A" }, { id: "2", name: "B" }, { id: "3", name: "C" }], [{ id: "2", name: "A" }, { id: "9", name: "C" }, { id: "8", name: "Z" }], name), [["2", "2"], ["3", "9"]]);
  // The closest one first, whatever the order; twins one by one.
  assert.deepEqual(match([{ id: "1", name: "A", day: "x" }, { id: "2", name: "A", day: "y" }], [{ id: "7", name: "A", day: "y" }, { id: "8", name: "A", day: "z" }], both, name), [["2", "7"], ["1", "8"]]);
  assert.deepEqual(match([{ id: "1", name: "A" }, { id: "2", name: "A" }, { id: "3", name: "A" }], [{ id: "7", name: "A" }, { id: "8", name: "A" }], name), [["1", "7"], ["2", "8"]]);
  // Two rows that both say nothing aren't the same.
  assert.deepEqual(match([{ id: "1", name: "A" }, { id: "2", name: "" }], [{ id: "7", name: "B" }, { id: "8", name: "" }], (r) => r.day, name, () => null), []);
});

// ---------------------------------------------------------------- PDFs

test("the data goes first and says which PDFs will follow, so that no PDF is deleted for one that never comes", async () => {
  const real = globalThis.fetch;
  let sent: Record<string, unknown> = {};
  globalThis.fetch = (async (_url: string, init: { body: Blob }) => {
    sent = await new Response(init.body.stream().pipeThrough(new DecompressionStream("gzip"))).json();
    return Response.json({ ok: true, missingPdfs: [] });
  }) as unknown as typeof fetch;
  try {
    assert.equal((await sendBackup(full)).ok, true);
    assert.deepEqual([sent.pdfNames, sent.resumePdfs, sent.resumeTexts], [[pdf], undefined, full.resumeTexts]);
    assert.deepEqual(problems(sent), []);
    await sendBackup(older);
    assert.deepEqual(sent.pdfNames, []);
  } finally {
    globalThis.fetch = real;
  }
});

const missing = [{ id: "1", pdf }, { id: "2", pdf: pdf2 }, { id: "3", pdf }, { id: "4", pdf: "gone" }];
const pdfs = { [pdf]: "x".repeat(60), [pdf2]: "y".repeat(60) };

test("PDFs are split over requests, each sent once however many resumes share it", () => {
  for (const split of [pdfParts, phone.pdfParts]) {
    assert.deepEqual(split(missing, pdfs, 100).map((part) => part.map((p) => p.ids)), [[["1", "3"]], [["2"]]]);
    assert.deepEqual(split(missing, pdfs, 200).map((part) => part.map((p) => p.ids)), [[["1", "3"], ["2"]]]);
    assert.deepEqual(split(missing, pdfs, 10).length, 2); // bigger than a request should be: still sent, on its own
    assert.deepEqual(split([], pdfs), []);
  }
});

test("a PDF that didn't arrive is reported, to send again", async () => {
  const big = { [pdf]: "x".repeat(2_000_000), [pdf2]: "y".repeat(2_000_000) };
  for (const send of [sendPdfs, phone.sendPdfs]) {
    const run = async (put: (part: { ids: string[] }[]) => Promise<{ ok?: boolean; missing?: string[] }>) => {
      const progress: number[] = [];
      return { left: (await send(missing, big, (n) => progress.push(n), put)).map((m) => m.id), progress };
    };
    assert.deepEqual(await run(async () => ({ ok: true, missing: [] })), { left: ["4"], progress: [2, 3] });
    // No connection: it stops there instead of trying every parcel. What arrived stays.
    const offlineAt = (id: string) => async (part: { ids: string[] }[]) => { if (part[0].ids[0] === id) throw new Error("offline"); return { ok: true, missing: [] }; };
    assert.deepEqual(await run(offlineAt("2")), { left: ["2", "4"], progress: [2] });
    assert.deepEqual(await run(offlineAt("1")), { left: ["1", "2", "3", "4"], progress: [] });
    assert.deepEqual(await run(async (part) => ({ ok: true, missing: part[0].ids.slice(1) })), { left: ["3", "4"], progress: [1, 2] });
    assert.deepEqual(await run(async () => ({ ok: false })), { left: ["1", "2", "3", "4"], progress: [] });
  }
});
