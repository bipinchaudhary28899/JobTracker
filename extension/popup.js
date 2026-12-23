/*
 * JobTracker popup.
 * Reads the current tab only, and only now (activeTab is granted because you clicked the icon).
 * Nothing is sent anywhere until you press "Save" or "Log a visit". On a sign-in or create-account
 * page it also asks your JobTracker server whether you have a saved login for this site (the page's
 * origin and path only). Saved passwords never reach the popup: the background worker fills them.
 */
"use strict";

const JT = globalThis.JobTracker;
const X = globalThis.JobTrackerExtract;
const P = globalThis.JobTrackerPortals;

const $ = (id) => document.getElementById(id);

const SOURCE_LABELS = {
  "json-ld": "Read from job data",
  microdata: "Read from job data",
  linkedin: "Read from LinkedIn",
  naukri: "Read from Naukri",
  instahyre: "Read from Instahyre",
  indeed: "Read from Indeed",
  wellfound: "Read from Wellfound",
  greenhouse: "Read from Greenhouse",
  lever: "Read from Lever",
  ashby: "Read from Ashby",
  workday: "Read from Workday",
  smartrecruiters: "Read from SmartRecruiters",
  page: "Read from page",
};

// Same labels as the web app (src/lib/constants.ts).
const STATUS_LABELS = {
  interested: "Interested",
  saved: "Saved",
  applied: "Applied",
  resume_viewed: "Resume Viewed",
  recruiter_contacted: "Recruiter Contacted",
  online_assessment: "Online Assessment",
  interview_scheduled: "Interview Scheduled",
  interview_completed: "Interview Completed",
  offer: "Offer Received",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
  no_response: "No Response",
};

const state = {
  session: null,
  tab: null,
  job: null,
  description: "",
  portals: [],
  matchedPortal: null,
  apps: null, // null until GET /applications answers
  appsPromise: null,
  badgesBefore: null, // GET /achievements before this save, to spot a badge that levels up
  duplicate: null,
  duplicateShown: false,
  signingOut: false,
  loginForm: null, // { kind, origin, url } from lib/login-form.js detect()
  loginInfo: null, // POST /portals/autofill { check: true }: no password
};

// ---------------------------------------------------------------- helpers

function show(view) {
  for (const v of ["loading", "signin", "main", "saved"]) $("view-" + v).hidden = v !== view;
  $("top-actions").hidden = !(view === "main" || view === "saved");
}

function setBusy(btn, busy, label) {
  if (busy) {
    btn.dataset.label = btn.dataset.label || btn.textContent;
    btn.disabled = true;
    btn.textContent = "";
    const s = document.createElement("span");
    s.className = "spinner";
    btn.append(s, document.createTextNode(" " + (label || btn.dataset.label)));
  } else {
    btn.disabled = false;
    btn.textContent = label || btn.dataset.label || btn.textContent;
    delete btn.dataset.label;
  }
}

function notice(el, message, kind) {
  el.textContent = "";
  if (!message) {
    el.hidden = true;
    return;
  }
  el.className = "notice" + (kind ? " " + kind : "");
  if (message instanceof Node) el.append(message);
  else el.textContent = message;
  el.hidden = false;
}

function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))]);
}

function openTab(url) {
  chrome.tabs.create({ url });
  window.close();
}

function appUrl(path) {
  return (state.session ? state.session.server : JT.DEFAULT_SERVER) + (path || "/");
}

function clean(s) {
  return String(s || "").replace(/\s+/g, " ").trim();
}

function formatDate(iso) {
  if (!iso) return "";
  const d = new Date(String(iso).length === 10 ? iso + "T00:00:00" : iso);
  return isNaN(d) ? "" : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function isHttpUrl(s) {
  try {
    const u = new URL(s);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

/** A 401 means the token expired or was revoked: back to sign-in. Other errors show inline. */
function handleApiError(err, where) {
  if (err && err.status === 401) {
    if (!state.signingOut) {
      state.signingOut = true;
      JT.signOutLocal().finally(() => showSignIn("Your session ended. Sign in again.", "warn"));
    }
    return true;
  }
  if (where) notice(where, (err && err.message) || "Something went wrong.", "error");
  return false;
}

// ---------------------------------------------------------------- sign in

async function showSignIn(message, kind) {
  state.signingOut = false;
  const s = await JT.getSession();
  state.session = s;
  $("si-server").value = s.server || JT.DEFAULT_SERVER;
  notice($("signin-flash"), message || "", kind);
  notice($("signin-error"), "");
  show("signin");
  ($("si-email").value ? $("si-password") : $("si-email")).focus();
}

function onSignIn(e) {
  e.preventDefault();
  const btn = $("signin-submit");
  const email = $("si-email").value.trim();
  const password = $("si-password").value;
  notice($("signin-error"), "");
  let server;
  try {
    server = JT.normalizeServer($("si-server").value);
  } catch (err) {
    notice($("signin-error"), err.message, "error");
    return;
  }
  if (!email || !password) {
    notice($("signin-error"), "Enter your email and password.", "error");
    return;
  }
  $("si-server").value = server;

  // A self-hosted server needs its own host permission. Ask now, while this click still
  // counts as a user gesture. The API also allows CORS, so sign-in works even if you decline.
  let permission = Promise.resolve(true);
  if (!JT.isDefaultServer(server)) {
    chrome.storage.local.set({ server }); // kept if Chrome closes the popup to show its prompt
    permission = chrome.permissions.request({ origins: [JT.originPattern(server)] }).catch(() => false);
  }

  setBusy(btn, true, "Signing in…");
  permission
    .then(() => JT.signIn(server, email, password))
    .then(() => {
      $("si-password").value = "";
      return showMain({ justSignedIn: true });
    })
    .catch((err) => {
      const msg = err && err.status === 401 ? err.message || "Wrong email or password." : (err && err.message) || "Sign-in failed.";
      notice($("signin-error"), msg, "error");
    })
    .finally(() => setBusy(btn, false));
}

// ---------------------------------------------------------------- signed in

function renderUser(user) {
  const name = (user && user.name) || "Signed in";
  $("who-name").textContent = name;
  $("who-email").textContent = (user && user.email) || (state.session ? state.session.server.replace(/^https?:\/\//, "") : "");
  $("avatar").textContent = (name.trim()[0] || "J").toUpperCase();
}

async function showMain(opts = {}) {
  const s = await JT.getSession();
  state.session = s;
  if (!s.token) return showSignIn();
  renderUser(s.user);
  notice($("main-flash"), "");
  show("main");

  // Everything below runs in parallel; the form appears as soon as the tab has been read.
  const tabRead = readCurrentTab();
  if (!opts.justSignedIn) {
    // Refreshes the name and checks the token is still valid.
    JT.loadMe()
      .then((r) => renderUser(r.user))
      .catch((err) => handleApiError(err, $("main-flash")));
  }
  const portals = JT.loadPortals({ force: true }).catch(async (err) => {
    if (!handleApiError(err, $("main-flash"))) return JT.cachedPortals();
    return [];
  });
  state.appsPromise = JT.api("/applications")
    .then((r) => (state.apps = r.applications || []))
    .catch((err) => {
      handleApiError(err);
      return null;
    })
    .then((apps) => {
      checkDuplicate();
      return apps;
    });

  // Achievement badges before any save (optional: never blocks the form).
  JT.api("/achievements").then((r) => (state.badgesBefore = r)).catch(() => {});

  const [read, list] = await Promise.all([tabRead, portals]);
  state.tab = read.tab;
  state.job = read.job;
  state.portals = list || [];
  fillForm(read);
  renderPortalCard();
  renderLoginCard().catch(() => {});
}

/** Injects lib/extract.js into the current tab and runs it there. */
async function readCurrentTab() {
  let tab = null;
  try {
    [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  } catch {
    tab = null;
  }
  if (!tab) return { tab: null, job: null, note: "There's no tab to read. Fill in the details below." };
  if (!/^https?:\/\//i.test(tab.url || "")) {
    return { tab, job: null, note: "JobTracker can only read regular web pages. Fill in the details below." };
  }
  try {
    const job = await withTimeout(
      (async () => {
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["lib/extract.js"] });
        const [res] = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: () => globalThis.JobTrackerExtract.extractJob(document, location.href),
        });
        return res && res.result;
      })(),
      5000,
    );
    return { tab, job: job || null };
  } catch {
    return { tab, job: null, note: "Chrome didn't let JobTracker read this page. Fill in the details below." };
  }
}

function fillForm(read) {
  const job = read.job;
  const tab = read.tab;
  const tabUrl = tab && /^https?:/i.test(tab.url || "") ? tab.url : "";

  // Source portal list, alphabetical, with the portal for this tab preselected.
  const select = $("f-portal");
  select.length = 1;
  [...state.portals]
    .sort((a, b) => a.name.localeCompare(b.name))
    .forEach((p) => select.add(new Option(p.name, p.id)));
  state.matchedPortal = tabUrl ? P.findPortal(state.portals, tabUrl) : null;
  select.value = state.matchedPortal ? state.matchedPortal.id : "";

  let company = (job && job.company) || "";
  if (state.matchedPortal && company.toLowerCase() === state.matchedPortal.name.toLowerCase()) company = "";
  $("f-company").value = company;
  $("f-title").value = (job && job.title) || "";
  $("f-location").value = (job && job.location) || "";
  $("f-workMode").value = job && X.WORK_MODES.includes(job.workMode) ? job.workMode : "";
  $("f-employmentType").value = job && X.EMPLOYMENT_TYPES.includes(job.employmentType) ? job.employmentType : "";
  $("f-salary").value = (job && job.salary) || "";
  $("f-url").value = (job && job.url) || (tabUrl ? X.canonicalJobUrl(tabUrl) || tabUrl : "");

  state.description = (job && job.description) || "";
  $("desc-row").hidden = !state.description;
  if (state.description) {
    $("desc-len").textContent = "(" + state.description.length.toLocaleString() + " characters)";
    $("desc-text").textContent = state.description;
  }

  const chip = $("source-chip");
  chip.hidden = !(job && job.found && job.source);
  if (!chip.hidden) chip.textContent = SOURCE_LABELS[job.source] || "Read from page";

  if (read.note) notice($("read-note"), read.note);
  else if (job && !job.found && (job.title || job.company)) {
    notice($("read-note"), "This page has no job data, so these details come from its title. Check them before saving.");
  } else if (!job || !job.found) notice($("read-note"), "No job details found on this page. Fill them in below.");
  else notice($("read-note"), "");

  checkDuplicate();
  // Focus the first empty required field (or Save), without scrolling the form out of view.
  const first = !$("f-company").value ? $("f-company") : !$("f-title").value ? $("f-title") : $("save-btn");
  first.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- portal visit

async function renderPortalCard() {
  const p = state.matchedPortal;
  $("portal-card").hidden = !p;
  if (!p) return;
  $("portal-name").textContent = p.name;
  const btn = $("log-visit");
  btn.textContent = "Log a visit to " + p.name;
  btn.title = "Log a visit to " + p.name;
  btn.classList.remove("done");
  btn.disabled = false;
  const already = await JT.visitedToday(p.id);
  $("portal-status").textContent = already
    ? "Visit already logged today."
    : "Adds an “Explored portal” activity to today.";
}

async function onLogVisit() {
  const p = state.matchedPortal;
  if (!p) return;
  const btn = $("log-visit");
  setBusy(btn, true, "Logging…");
  try {
    await JT.logVisit(p.id);
    setBusy(btn, false, "Visit logged");
    btn.disabled = true;
    btn.classList.add("done");
    $("portal-status").textContent = "Logged for today.";
  } catch (err) {
    setBusy(btn, false);
    if (!handleApiError(err)) $("portal-status").textContent = err.message || "Couldn't log the visit.";
  }
}

// ---------------------------------------------------------------- saved login

/** What kind of sign-in form the tab shows (never reads what's typed in it). */
async function detectLoginForm(tab) {
  if (!tab || !/^https?:\/\//i.test(tab.url || "")) return null;
  try {
    return await withTimeout(
      (async () => {
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["lib/login-form.js"] });
        const [res] = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: () => globalThis.JobTrackerLogin.detect(document),
        });
        return res && res.result;
      })(),
      3000,
    );
  } catch {
    return null;
  }
}

function loginStatus(message, kind) {
  notice($("login-status"), message || "", kind);
}

async function renderLoginCard() {
  const card = $("login-card");
  card.hidden = true;
  const form = await detectLoginForm(state.tab);
  state.loginForm = form;
  if (!form || !form.kind) return;
  let info;
  try {
    info = await JT.api("/portals/autofill", { method: "POST", body: { url: form.url, check: true } });
  } catch (err) {
    handleApiError(err);
    return; // e.g. a plain-http page: nothing to offer
  }
  state.loginInfo = info;
  loginStatus("");
  $("login-fill-row").hidden = true;
  $("login-gen-row").hidden = true;

  if (form.kind === "signup") {
    $("login-eyebrow").textContent = "Create an account";
    $("login-title").textContent = info.found ? info.portal.name : new URL(form.origin).host;
    $("login-text").textContent =
      "Type your email first. JobTracker makes a strong password, fills it in the password boxes and saves it, encrypted, to this portal.";
    $("gen-name-field").hidden = !!info.found;
    $("gen-name").value = info.found ? "" : info.suggestedName || "";
    const btn = $("gen-password");
    btn.disabled = false;
    btn.textContent = info.found && info.hasPassword ? "Generate and replace saved password" : "Generate and save password";
    if (info.found && info.hasPassword) loginStatus(info.portal.name + " already has a saved password. Generating a new one replaces it.", "warn");
    $("login-gen-row").hidden = false;
  } else {
    $("login-eyebrow").textContent = "Saved login";
    if (!info.found) {
      $("login-title").textContent = "No saved login for this site";
      $("login-text").textContent = "Add one in JobTracker under Portals, Saved login. The extension can then fill it here.";
    } else {
      const who = info.loginEmail || info.loginUsername;
      $("login-title").textContent = info.portal.name;
      $("login-text").textContent = info.hasPassword
        ? (who ? who + ". " : "") + "Fills this sign-in form; you press Sign in."
        : (who || "Username") + " only: no password saved.";
      const box = $("autofill-site");
      box.checked = (await JT.autofillOn(form.origin)) && (await chrome.permissions.contains({ origins: [form.origin + "/*"] }).catch(() => false));
      $("login-fill-row").hidden = false;
      const fill = $("fill-login");
      fill.disabled = false;
      fill.classList.remove("done");
      fill.textContent = "Fill saved login";
    }
  }
  card.hidden = false;
}

/** Sends a request to the background worker, which talks to the server and the tab. */
function askWorker(msg) {
  return chrome.runtime.sendMessage(msg).catch((err) => ({ ok: false, error: (err && err.message) || "JobTracker didn't answer." }));
}

async function onFillLogin() {
  const btn = $("fill-login");
  loginStatus("");
  setBusy(btn, true, "Filling…");
  const r = (await askWorker({ type: "jt:fill-login", tabId: state.tab.id, url: state.tab.url })) || {};
  setBusy(btn, false);
  if (r.status === 401) return handleApiError(r);
  if (!r.ok) return loginStatus(r.error || "Couldn't fill the form.", "error");
  const what = [r.username && "username", r.password && "password"].filter(Boolean).join(" and ");
  btn.textContent = "Filled";
  btn.classList.add("done");
  loginStatus("Filled your " + what + ". Check the page, then press Sign in.", "ok");
}

async function onAutofillToggle(e) {
  const box = e.target;
  const origin = state.loginForm && state.loginForm.origin;
  if (!origin) return;
  if (box.checked) {
    // Saved first: Chrome may close the popup to show its permission prompt.
    await JT.setAutofill(origin, true);
    const granted = await chrome.permissions.request({ origins: [origin + "/*"] }).catch(() => false);
    if (!granted) {
      await JT.setAutofill(origin, false);
      box.checked = false;
      return loginStatus("Chrome didn't give JobTracker access to this site, so auto-fill stays off.", "warn");
    }
    loginStatus("JobTracker will fill your saved login when this site shows its sign-in form. It never presses Sign in.", "ok");
  } else {
    await JT.setAutofill(origin, false);
    if (origin + "/*" !== JT.originPattern(state.session.server)) chrome.permissions.remove({ origins: [origin + "/*"] }).catch(() => {});
    loginStatus("Auto-fill is off for this site.");
  }
}

async function onGeneratePassword() {
  const info = state.loginInfo || {};
  const btn = $("gen-password");
  loginStatus("");
  const replace = !!(info.found && info.hasPassword);
  setBusy(btn, true, "Saving…");
  const r =
    (await askWorker({
      type: "jt:generate-password",
      tabId: state.tab.id,
      url: state.tab.url,
      name: info.found ? undefined : clean($("gen-name").value) || undefined,
      portalId: info.found ? info.portal.id : undefined,
      replace,
    })) || {};
  setBusy(btn, false);
  if (r.status === 401) return handleApiError(r);
  if (r.code === "has_password") {
    // Saved meanwhile (another tab or the web app): ask again before replacing.
    state.loginInfo = Object.assign({}, info, { hasPassword: true });
    btn.textContent = "Generate and replace saved password";
    return loginStatus((r.error || "This portal already has a saved password.") + " Press again to replace it.", "warn");
  }
  if (!r.ok) return loginStatus(r.error || "Couldn't save a password.", "error");
  btn.disabled = true;
  btn.textContent = "Saved";
  state.loginInfo = { found: true, portal: r.portal, hasPassword: true };
  const boxes = r.count === 1 ? "the password box" : "both password boxes";
  loginStatus(
    "Filled " + boxes + " and saved the password to " + r.portal.name + (r.created ? " (a new portal)" : "") + ". " +
      (r.usernameSaved ? "" : "Your email wasn't typed yet, so add it in JobTracker. ") +
      "Finish the form and create the account.",
    "ok",
  );
}

// ---------------------------------------------------------------- duplicates

function checkDuplicate() {
  const url = $("f-url").value.trim();
  const dup = url && state.apps ? state.apps.find((a) => a.jobUrl && X.sameJobUrl(a.jobUrl, url)) : null;
  state.duplicate = dup || null;
  const box = $("dup-warning");
  const btn = $("save-btn");
  if (!dup) {
    state.duplicateShown = false;
    notice(box, "");
    btn.textContent = "Save to JobTracker";
    btn.classList.remove("warn");
    btn.classList.add("primary");
    return;
  }
  const body = document.createElement("div");
  body.className = "notice-body";
  const strong = document.createElement("b");
  strong.textContent = (dup.title || "This job") + (dup.company ? " at " + dup.company : "");
  const when = formatDate(dup.dateApplied || dup.createdAt);
  const status = dup.status ? STATUS_LABELS[dup.status] || dup.status.replace(/_/g, " ") : "";
  body.append(
    document.createTextNode("You already track this job: "),
    strong,
    document.createTextNode((status ? " (" + status + (when ? ", " + when : "") + ")" : "") + ". Saving again adds a second entry. "),
  );
  const link = document.createElement("a");
  link.href = "#";
  link.textContent = "Open applications";
  link.addEventListener("click", (e) => {
    e.preventDefault();
    openTab(appUrl("/applications"));
  });
  body.append(link);
  notice(box, body, "warn");
  state.duplicateShown = true;
  btn.textContent = "Save anyway";
  btn.classList.remove("primary");
  btn.classList.add("warn");
}

// ---------------------------------------------------------------- save

const FIELD_INPUTS = {
  company: "f-company",
  title: "f-title",
  location: "f-location",
  jobUrl: "f-url",
  notes: "f-notes",
  salaryMinLpa: "f-salary",
  salaryMaxLpa: "f-salary",
};

function clearFieldErrors() {
  document.querySelectorAll(".field-error").forEach((el) => {
    el.hidden = true;
    el.textContent = "";
  });
  document.querySelectorAll("[aria-invalid]").forEach((el) => el.removeAttribute("aria-invalid"));
}

function fieldError(field, message) {
  const el = document.querySelector('.field-error[data-for="' + field + '"]');
  if (el) {
    el.textContent = message;
    el.hidden = false;
  }
  const input = FIELD_INPUTS[field] && $(FIELD_INPUTS[field]);
  if (input) input.setAttribute("aria-invalid", "true");
  return !!el;
}

/** The POST /api/v1/applications body (same field names as the web app's form). */
function buildBody() {
  const status = (document.querySelector('input[name="status"]:checked') || {}).value || "applied";
  const body = { company: clean($("f-company").value), title: clean($("f-title").value), status };
  const opt = (key, value) => {
    const v = clean(value);
    if (v) body[key] = v;
  };
  opt("location", $("f-location").value);
  opt("workMode", $("f-workMode").value);
  opt("employmentType", $("f-employmentType").value);
  opt("portalId", $("f-portal").value);
  opt("jobUrl", $("f-url").value);

  let notes = $("f-notes").value.trim();
  const salary = clean($("f-salary").value);
  if (salary) {
    const lpa = X.parseSalaryLpa(salary);
    if (lpa && (lpa.min != null || lpa.max != null)) {
      if (lpa.min != null) body.salaryMinLpa = lpa.min;
      if (lpa.max != null) body.salaryMaxLpa = lpa.max;
    } else {
      // Not in rupees / LPA: keep the original text so nothing is lost.
      notes = [notes, "Salary: " + salary].filter(Boolean).join("\n");
    }
  }
  if (notes) body.notes = notes.slice(0, 5000);
  if ($("f-include-desc").checked && state.description) body.description = state.description.slice(0, 5000);
  if (state.job && state.job.companyWebsite && isHttpUrl(state.job.companyWebsite)) body.companyWebsite = state.job.companyWebsite;
  return body;
}

async function onSave(e) {
  e.preventDefault();
  const btn = $("save-btn");
  clearFieldErrors();
  notice($("save-error"), "");
  const body = buildBody();

  const problems = [];
  if (!body.company) problems.push(["company", "Company is required."]);
  if (!body.title) problems.push(["title", "Job title is required."]);
  if (body.jobUrl && !isHttpUrl(body.jobUrl)) problems.push(["jobUrl", "Enter a full link (https://…)."]);
  if (problems.length) {
    problems.forEach(([field, msg]) => fieldError(field, msg));
    $(FIELD_INPUTS[problems[0][0]]).focus();
    return;
  }

  // Make sure the duplicate check has run before the first save.
  if (state.apps === null && state.appsPromise) {
    setBusy(btn, true, "Checking…");
    await withTimeout(state.appsPromise, 4000).catch(() => null);
    setBusy(btn, false);
    const wasShown = state.duplicateShown;
    checkDuplicate();
    if (state.duplicate && !wasShown) return; // let the student see the warning first
  }

  setBusy(btn, true, "Saving…");
  try {
    const res = await JT.api("/applications", { method: "POST", body });
    if (state.apps) state.apps.unshift({ id: res.id, jobUrl: body.jobUrl || null, title: body.title, company: body.company, status: body.status });
    showSaved(body);
  } catch (err) {
    if (handleApiError(err)) return;
    let mapped = false;
    for (const [field, msgs] of Object.entries(err.fieldErrors || {})) {
      if (msgs && msgs[0]) mapped = fieldError(field, msgs[0]) || mapped;
    }
    notice($("save-error"), err.message || (mapped ? "Please fix the highlighted fields." : "Couldn't save."), "error");
  } finally {
    setBusy(btn, false);
    checkDuplicate();
  }
}

function showSaved(body) {
  $("saved-summary").textContent = body.title + " at " + body.company;
  const portal = state.portals.find((p) => p.id === body.portalId);
  $("saved-detail").textContent = [STATUS_LABELS[body.status], portal && "via " + portal.name].filter(Boolean).join(" · ");
  show("saved");
  $("saved-open").focus();
  renderSavedBadges().catch(() => {});
}

// ---------------------------------------------------------------- achievements

const TIER_LABELS = { bronze: "Bronze", silver: "Silver", gold: "Gold", platinum: "Platinum", diamond: "Diamond" };

/** A badge's picture, served by the web app. One that isn't reached yet is greyed out. */
function badgeImage(series, badge) {
  const img = document.createElement("img");
  img.className = badge.earned ? "badge-img" : "badge-img off";
  img.src = appUrl("/badges/256/" + series.key + "-" + badge.tier + ".webp");
  img.alt = "";
  return img;
}

/** After a save: a badge that just levelled up, else progress to the next application level, else the Premium note. */
async function renderSavedBadges() {
  const box = $("saved-badges");
  box.replaceChildren();
  box.hidden = true;
  const now = await JT.api("/achievements");
  if (now.locked) {
    const p = document.createElement("p");
    p.className = "small muted";
    p.append("Earn achievement badges for applications, interviews and streaks with ");
    const a = document.createElement("a");
    a.href = "#";
    a.textContent = "Premium";
    a.addEventListener("click", (e) => {
      e.preventDefault();
      openTab(appUrl("/achievements"));
    });
    p.append(a, ".");
    box.append(p);
    box.hidden = false;
    return;
  }
  const levelOf = (s) => s.badges.filter((b) => b.earned).pop();
  const old = state.badgesBefore && !state.badgesBefore.locked ? state.badgesBefore.series : null;
  const before = new Map((old || []).map((s) => [s.key, levelOf(s)?.id]));
  const up = old ? now.series.filter((s) => levelOf(s) && levelOf(s).id !== before.get(s.key)) : [];
  state.badgesBefore = now;

  if (up.length) {
    const head = document.createElement("div");
    head.className = "badge-head";
    head.textContent = up.length === 1 ? "Badge levelled up" : up.length + " badges levelled up";
    const row = document.createElement("div");
    row.className = "badge-row";
    for (const s of up.slice(0, 4)) row.append(badgeImage(s, levelOf(s)));
    const names = document.createElement("p");
    names.className = "small";
    names.textContent = up.map((s) => s.name + " is now " + TIER_LABELS[levelOf(s).tier]).join(", ");
    box.append(head, row, names);
  } else {
    const apps = now.series.find((s) => s.key === "applications");
    if (!apps || !apps.next) return;
    const nextBadge = apps.badges.find((b) => b.threshold === apps.next.threshold);
    const line = document.createElement("div");
    line.className = "badge-next";
    const text = document.createElement("span");
    text.className = "small";
    text.textContent = apps.next.remaining + " more " + (apps.next.remaining === 1 ? "application" : "applications") + " to " + TIER_LABELS[nextBadge.tier];
    const bar = document.createElement("span");
    bar.className = "badge-bar";
    const fill = document.createElement("span");
    fill.className = "tier-" + nextBadge.tier;
    fill.style.width = Math.round(apps.next.progress * 100) + "%";
    bar.append(fill);
    const info = document.createElement("span");
    info.className = "badge-next-text";
    info.append(text, bar);
    line.append(badgeImage(apps, nextBadge), info);
    box.append(line);
  }
  box.hidden = false;
}

// ---------------------------------------------------------------- wiring

function wire() {
  $("signin-form").addEventListener("submit", onSignIn);
  $("job-form").addEventListener("submit", onSave);
  $("log-visit").addEventListener("click", onLogVisit);
  $("fill-login").addEventListener("click", onFillLogin);
  $("autofill-site").addEventListener("change", onAutofillToggle);
  $("gen-password").addEventListener("click", onGeneratePassword);
  $("open-app").addEventListener("click", () => openTab(appUrl("/")));
  $("open-options").addEventListener("click", () => chrome.runtime.openOptionsPage());
  $("foot-options").addEventListener("click", (e) => {
    e.preventDefault();
    chrome.runtime.openOptionsPage();
  });
  $("sign-out").addEventListener("click", async () => {
    await JT.signOutLocal();
    showSignIn("Signed out.", "ok");
  });
  $("saved-open").addEventListener("click", () => openTab(appUrl("/applications")));
  $("saved-done").addEventListener("click", () => window.close());
  let t;
  $("f-url").addEventListener("input", () => {
    clearTimeout(t);
    t = setTimeout(checkDuplicate, 250);
  });
}

async function init() {
  wire();
  const s = await JT.getSession();
  state.session = s;
  if (s.token) await showMain();
  else await showSignIn();
}

init().catch((err) => {
  console.error(err);
  showSignIn("Something went wrong: " + ((err && err.message) || err), "error");
});
