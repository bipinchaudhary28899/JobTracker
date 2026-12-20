// Shared CSV import rules: column detection, status / platform mapping and row
// validation. Client-safe (the import dialog previews with it) and used by the
// server import action and scripts/import-tracker.ts. Relative imports only, so
// the CLI can load it with tsx.

import { unguardCell } from "./csv";
import { EMPLOYMENT_TYPES, JOB_LEVELS, STATUSES, SUBMITTED, WORK_MODES, type StatusKey } from "./constants";

// ---------------------------------------------------------------- status and platform mapping

/** Spreadsheet-tracker wording and JobTracker's own labels / keys → pipeline status. */
const STATUS_WORDS: Record<string, StatusKey> = {
  "application sent": "applied",
  applied: "applied",
  "application viewed": "resume_viewed",
  "resume viewed": "resume_viewed",
  viewed: "resume_viewed",
  shortlisted: "recruiter_contacted",
  "contacted by email": "recruiter_contacted",
  "recruiter contacted": "recruiter_contacted",
  "recruiter call": "recruiter_contacted",
  contacted: "recruiter_contacted",
  "in progress": "applied",
  "in consideration": "applied",
  "under review": "applied",
  assessment: "online_assessment",
  "online test": "online_assessment",
  test: "online_assessment",
  oa: "online_assessment",
  interview: "interview_scheduled",
  interviewing: "interview_scheduled",
  interviewed: "interview_completed",
  rejected: "rejected",
  "not selected": "rejected",
  declined: "rejected",
  offer: "offer",
  offered: "offer",
  ghosted: "no_response",
  "no reply": "no_response",
  wishlist: "interested",
  "to apply": "interested",
  bookmarked: "saved",
};
for (const s of STATUSES) {
  STATUS_WORDS[s.key.replace(/_/g, " ")] = s.key;
  STATUS_WORDS[s.label.toLowerCase()] = s.key;
}

/** Maps a status cell to a pipeline status, or null when it isn't recognised. */
export function mapStatus(raw: string | null | undefined): StatusKey | null {
  const k = (raw ?? "").trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
  return STATUS_WORDS[k] ?? null;
}

/** Platform names in trackers → the portal names JobTracker presets use. */
export const PLATFORM_PORTAL: Record<string, string> = {
  naukri: "Naukri",
  "naukri.com": "Naukri",
  linkedin: "LinkedIn Jobs",
  "linkedin jobs": "LinkedIn Jobs",
  "amazon jobs": "Amazon Jobs",
  instahyre: "Instahyre",
  indeed: "Indeed",
  glassdoor: "Glassdoor",
  wellfound: "Wellfound",
  angellist: "Wellfound",
  foundit: "Foundit",
  monster: "Foundit",
  cutshort: "Cutshort",
  hirist: "Hirist",
};

const GENERAL_BOARDS = new Set(
  Object.values(PLATFORM_PORTAL).filter((n) => n !== "Amazon Jobs").map((n) => n.toLowerCase()),
);
/** Job board names reduced the same way as portalKey ("linkedin jobs" → "linkedin"). */
const BOARD_BRANDS = new Set(
  [...GENERAL_BOARDS].map((n) => n.replace(/\(.*?\)/g, " ").replace(/\b(careers?|jobs)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim()).filter(Boolean),
);

export const portalNameFor = (platform: string) => PLATFORM_PORTAL[platform.trim().toLowerCase()] ?? platform.trim();

/**
 * A platform cell that means "the company's own careers site" rather than a job board:
 * "Company Site", "Company careers site (Atlassian iCIMS)", "Careers page", or an ATS name.
 */
export function isCompanySite(platform: string) {
  const p = platform.trim().toLowerCase();
  return /\bcompany\s+(careers?|site|page|portal|website)\b|\bcareers?\s+(site|page|portal|website)\b|^careers?\s*(site|page|portal)?$|^direct$/.test(p)
    || /\b(icims|workday|greenhouse|lever|ashby|smartrecruiters|successfactors|taleo|eightfold)\b/.test(p);
}

// Job boards by link host. A job link on one of these came through the board, whatever the
// platform cell says, so it is never filed under a new company portal pointing at the board.
const BOARD_HOSTS: [RegExp, string][] = [
  [/(^|\.)naukri\.com$/, "Naukri"],
  [/(^|\.)instahyre\.com$/, "Instahyre"],
  [/(^|\.)linkedin\.com$/, "LinkedIn Jobs"],
  [/(^|\.)indeed\.(com|co\.in)$/, "Indeed"],
  [/(^|\.)glassdoor\.(com|co\.in)$/, "Glassdoor"],
  [/(^|\.)(wellfound\.com|angel\.co)$/, "Wellfound"],
  [/(^|\.)(foundit\.in|monsterindia\.com)$/, "Foundit"],
  [/(^|\.)cutshort\.io$/, "Cutshort"],
  [/(^|\.)hirist\.(com|tech)$/, "Hirist"],
];

/** The job board a link belongs to ("Naukri" for a naukri.com listing), or null for anything else. */
export function boardFromUrl(url: string | null | undefined) {
  if (!url) return null;
  let host: string;
  try { host = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname.toLowerCase(); } catch { return null; }
  return BOARD_HOSTS.find(([re]) => re.test(host))?.[1] ?? null;
}

/**
 * The portal an application belongs to: the board it came through, or the company itself for
 * careers-site applies. A job link on a job board wins over a "company site" platform label.
 */
export function applicationPortalName(platform: string, company: string, jobUrl?: string | null) {
  if (isCompanySite(platform)) {
    const board = boardFromUrl(jobUrl);
    if (board) return board;
    if (company.trim()) return company.trim();
  }
  return portalNameFor(platform);
}

/**
 * Loose portal identity, so "Atlassian", "Atlassian Careers" and "Atlassian (iCIMS)" are one
 * portal: lower case, without brackets, "careers"/"jobs" and punctuation.
 */
export function portalKey(name: string) {
  const k = name.toLowerCase().replace(/\(.*?\)/g, " ").replace(/\b(careers?|jobs)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
  // A job board and its company page are one portal: "LinkedIn", "LinkedIn Jobs" and "LinkedIn
  // Careers" all match the LinkedIn Jobs board (same for Naukri, Instahyre, Indeed…).
  if (BOARD_BRANDS.has(k)) return `board:${k}`;
  return k || name.trim().toLowerCase();
}

/**
 * The existing portal a name refers to: the exact name first, then the same company under another
 * label. Among several, the watchlist portal (with a job feed) wins, then the oldest.
 */
// Hiring sites many companies share: the company is the first path segment, not the host.
export const SHARED_ATS_HOST = /(^|\.)(lever\.co|greenhouse\.io|ashbyhq\.com|workable\.com|smartrecruiters\.com|recruitee\.com|bamboohr\.com|freshteam\.com|keka\.com|darwinbox\.in|zohorecruit\.(com|in)|breezy\.hr|jobvite\.com|icims\.com)$/;

/**
 * Identity of a company's job board from its link: the host ("hpe.wd5.myworkdayjobs.com"), plus
 * the company path on shared hiring sites ("jobs.lever.co/atlassian"). Null for job boards
 * (Naukri, LinkedIn…), which are matched by name only, and for missing or broken links.
 */
export function portalUrlKey(url: string | null | undefined) {
  if (!url || boardFromUrl(url)) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    if (!host.includes(".")) return null;
    if (SHARED_ATS_HOST.test(host)) {
      const first = u.pathname.split("/").filter(Boolean)[0]?.toLowerCase();
      return first ? `${host}/${first}` : null;
    }
    return host;
  } catch {
    return null;
  }
}

/** An existing portal for the same company: by name (loosely), else by the same company job board link. */
export function findSamePortal<T extends { name: string; url?: string | null; ats?: string | null }>(portals: T[], name: string, url?: string | null): T | undefined {
  const byName = matchPortal(portals, name);
  if (byName) return byName;
  const key = portalUrlKey(url);
  if (!key) return undefined;
  const same = portals.filter((p) => portalUrlKey(p.url) === key);
  return same.find((p) => p.ats) ?? same[0];
}

export function matchPortal<T extends { name: string; ats?: string | null }>(portals: T[], name: string): T | undefined {
  const exact = portals.find((p) => p.name.toLowerCase() === name.trim().toLowerCase());
  if (exact) return exact;
  const key = portalKey(name);
  const same = portals.filter((p) => portalKey(p.name) === key);
  return same.find((p) => p.ats) ?? same[0];
}

/** Logins sheet portal labels → portal names used in JobTracker ("Adobe (Workday)" → "Adobe"). */
export function loginPortalName(label: string) {
  const l = label.toLowerCase();
  if (l.startsWith("linkedin")) return "LinkedIn Jobs";
  const m = label.match(/^(.+?)\s*\(/);
  const base = (m ? m[1] : label).trim();
  return PLATFORM_PORTAL[base.toLowerCase()] ?? base;
}

// ---------------------------------------------------------------- value parsing

/** "12-18 LPA" → [12, 18]; "3+ yrs" → [3, null]; "5" → [5, 5]. */
export function range(text: string, unit: RegExp): [number | null, number | null] {
  const t = text.replace(unit, "").replace(/,/g, "").trim();
  let m = t.match(/^(\d+(?:\.\d+)?)\s*(?:-|–|to)\s*(\d+(?:\.\d+)?)$/i);
  if (m) return [Number(m[1]), Number(m[2])];
  m = t.match(/^(\d+(?:\.\d+)?)\+?$/);
  if (m) return [Number(m[1]), t.endsWith("+") ? null : Number(m[1])];
  return [null, null];
}

/** Software-track guess at a role family from the job title. */
export function roleCategory(title: string) {
  const t = title.toLowerCase();
  if (/full.?stack|mern|mean/.test(t)) return "Full Stack Developer";
  if (/node/.test(t)) return "Node.js Developer";
  if (/react|front.?end|ui /.test(t)) return "Frontend Engineer";
  if (/back.?end/.test(t)) return "Backend Engineer";
  if (/java\b/.test(t)) return "Java Developer";
  if (/sde\s*(iii|3)|sde-3/.test(t)) return "SDE 3";
  if (/sde\s*(ii|2)|sde-2|engineer ii\b/.test(t)) return "SDE 2";
  if (/software|sde|engineer|developer/.test(t)) return "Software Engineer";
  return null;
}

export function urlHost(u: string) {
  try { return new URL(u).origin; } catch { return null; }
}

/** "Bengaluru (Remote)" → work mode from the location text. */
export function workModeFrom(text: string): (typeof WORK_MODES)[number] | null {
  const t = text.toLowerCase();
  if (/remote|wfh|work from home/.test(t)) return "Remote";
  if (/hybrid/.test(t)) return "Hybrid";
  if (/on-?site|in office|office|wfo/.test(t)) return "On-site";
  return null;
}

/** Location without a trailing "(Remote)" style mode. */
export const locationWithoutMode = (text: string) => text.replace(/\s*\((remote|hybrid|on-?site)\)/i, "").trim();

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const pad = (n: number) => String(n).padStart(2, "0");
function ymd(y: number, m: number, d: number) {
  if (y < 100) y += 2000;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d || y < 1990 || y > 2100) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/**
 * Parses a date cell to YYYY-MM-DD. Accepts ISO dates and timestamps, "3 Nov 2026",
 * "Nov 3, 2026" and slash / dot dates. Numeric dates are read day-first (DD/MM/YYYY)
 * unless the second number is above 12, which can only be MM/DD/YYYY.
 * Returns undefined for an empty cell and null when it can't be read.
 */
export function parseDate(raw: string | null | undefined): string | null | undefined {
  const s = (raw ?? "").trim();
  if (!s) return undefined;
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:$|[T\s])/);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (m) {
    const a = +m[1], b = +m[2], y = +m[3];
    return a > 12 ? ymd(y, b, a) : b > 12 ? ymd(y, a, b) : ymd(y, b, a);
  }
  m = s.match(/^(\d{1,2})(?:st|nd|rd|th)?[\s-]+([a-z]{3,9})\.?,?[\s-]+(\d{2,4})$/i);
  if (m) {
    const mo = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase());
    return mo < 0 ? null : ymd(+m[3], mo + 1, +m[1]);
  }
  m = s.match(/^([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{2,4})$/i);
  if (m) {
    const mo = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase());
    return mo < 0 ? null : ymd(+m[3], mo + 1, +m[2]);
  }
  return null;
}

function cleanUrl(raw: string): string | null {
  let s = raw.trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s) && /^[\w-]+(\.[\w-]+)+(\/|$)/.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    return (u.protocol === "http:" || u.protocol === "https:") && s.length <= 2000 ? s : null;
  } catch {
    return null;
  }
}

function pickEnum<T extends string>(raw: string, values: readonly T[], aliases: Record<string, T> = {}): T | null {
  const k = raw.trim().toLowerCase().replace(/[_\s]+/g, " ");
  if (!k) return null;
  return values.find((v) => v.toLowerCase() === k) ?? aliases[k] ?? null;
}

const LEVEL_ALIASES: Record<string, (typeof JOB_LEVELS)[number]> = {
  internship: "Intern", entry: "Junior", "entry level": "Junior", fresher: "Junior", graduate: "Junior", associate: "Junior",
  mid: "Mid-level", "mid level": "Mid-level", intermediate: "Mid-level", sr: "Senior", "sr.": "Senior",
  principal: "Lead", staff: "Lead", manager: "Lead",
};
const EMPLOYMENT_ALIASES: Record<string, (typeof EMPLOYMENT_TYPES)[number]> = {
  "full time": "Full-time", fulltime: "Full-time", permanent: "Full-time", fte: "Full-time",
  contractual: "Contract", freelance: "Contract", temporary: "Contract",
  intern: "Internship", "part time": "Part-time", parttime: "Part-time",
};
const MODE_ALIASES: Record<string, (typeof WORK_MODES)[number]> = {
  onsite: "On-site", "on site": "On-site", office: "On-site", "in office": "On-site", wfh: "Remote", "work from home": "Remote",
};

// ---------------------------------------------------------------- columns

export const IMPORT_FIELDS = [
  { key: "company", label: "Company", required: true, synonyms: ["company", "company name", "employer", "organisation", "organization", "firm"] },
  { key: "title", label: "Job title", required: true, synonyms: ["job title", "title", "role", "position", "designation", "job role", "job"] },
  { key: "status", label: "Status", synonyms: ["status", "stage", "application status", "current status"] },
  { key: "dateApplied", label: "Date applied", synonyms: ["date applied", "applied date", "applied on", "application date", "date", "applied"] },
  { key: "platform", label: "Platform / source", synonyms: ["platform", "source", "portal", "job board", "site", "applied via", "applied through", "channel"] },
  { key: "jobUrl", label: "Job URL", synonyms: ["job url", "job link", "link", "url", "posting", "job posting", "posting url", "apply link"] },
  { key: "location", label: "Location", synonyms: ["location", "city", "office location", "place"] },
  { key: "workMode", label: "Work mode", synonyms: ["work mode", "mode", "remote", "workplace", "workplace type", "remote hybrid"] },
  { key: "employmentType", label: "Employment type", synonyms: ["employment type", "job type", "type", "contract type"] },
  { key: "jobLevel", label: "Level", synonyms: ["job level", "level", "seniority"] },
  { key: "roleCategory", label: "Role category", synonyms: ["role category", "category", "role family", "function"] },
  { key: "experience", label: "Experience (range)", synonyms: ["experience", "exp", "experience required", "years of experience", "yoe"] },
  { key: "experienceMin", label: "Experience min", synonyms: ["experience min", "experience min yrs", "min experience", "exp min"] },
  { key: "experienceMax", label: "Experience max", synonyms: ["experience max", "experience max yrs", "max experience", "exp max"] },
  { key: "salary", label: "Salary (range)", synonyms: ["ctc range", "ctc", "salary", "salary range", "compensation", "package", "pay"] },
  { key: "salaryMin", label: "Salary min", synonyms: ["salary min lpa", "salary min", "min ctc", "min ctc lpa", "min salary"] },
  { key: "salaryMax", label: "Salary max", synonyms: ["salary max lpa", "salary max", "max ctc", "max ctc lpa", "max salary"] },
  { key: "skills", label: "Skills", synonyms: ["skills", "tech stack", "stack", "technologies", "tools", "tools skills", "keywords"] },
  { key: "resume", label: "Resume version", synonyms: ["resume version", "resume", "cv", "cv version"] },
  { key: "recruiterName", label: "Recruiter name", synonyms: ["recruiter name", "recruiter", "contact", "contact name", "hr name"] },
  { key: "recruiterEmail", label: "Recruiter email", synonyms: ["recruiter email", "contact email", "email", "hr email"] },
  { key: "recruiterLinkedin", label: "Recruiter LinkedIn", synonyms: ["recruiter linkedin", "linkedin", "contact linkedin"] },
  { key: "nextFollowUp", label: "Next follow-up", synonyms: ["next follow up", "follow up", "follow up date", "followup", "next followup"] },
  { key: "statusDate", label: "Status date", synonyms: ["status date", "status updated", "last updated", "updated", "status changed"] },
  { key: "companyWebsite", label: "Company website", synonyms: ["company website", "website", "company url", "company site"] },
  { key: "notes", label: "Notes", synonyms: ["notes", "note", "comments", "comment", "remarks"] },
  { key: "description", label: "Job description", synonyms: ["description", "job description", "jd"] },
] as const;

export type ImportField = (typeof IMPORT_FIELDS)[number]["key"];
export type ColumnMapping = Partial<Record<ImportField, string>>;

const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Guesses which CSV column feeds each field (each column is used at most once). */
export function autoMap(headers: string[]): ColumnMapping {
  const mapping: ColumnMapping = {};
  const used = new Set<string>();
  const normalized = headers.map((h) => ({ h, n: norm(h) }));
  // Exact synonym matches first, in field order, then "starts with" matches.
  for (const pass of ["exact", "prefix"] as const) {
    for (const f of IMPORT_FIELDS) {
      if (mapping[f.key]) continue;
      for (const syn of f.synonyms) {
        const hit = normalized.find(({ h, n }) =>
          !used.has(h) && (pass === "exact" ? n === syn || n.replace(/ /g, "") === syn.replace(/ /g, "") : n.startsWith(syn + " ")));
        if (hit) { mapping[f.key] = hit.h; used.add(hit.h); break; }
      }
    }
  }
  return mapping;
}

/** Columns of the applications CSV export (also the import template). */
export const EXPORT_HEADERS = [
  "Company", "Job Title", "Status", "Date Applied", "Platform", "Job URL", "Location", "Work Mode",
  "Employment Type", "Job Level", "Role Category", "Experience Min (yrs)", "Experience Max (yrs)",
  "Salary Min (LPA)", "Salary Max (LPA)", "Skills", "Resume Version", "Recruiter Name", "Recruiter Email",
  "Recruiter LinkedIn", "Next Follow-up", "Status Updated", "Company Website", "Notes", "Description", "Created At",
] as const;

// ---------------------------------------------------------------- row normalisation

export type ImportRow = {
  company: string;
  title: string;
  status: StatusKey;
  dateApplied: string | null;
  platform: string | null;
  jobUrl: string | null;
  location: string | null;
  workMode: (typeof WORK_MODES)[number] | null;
  employmentType: (typeof EMPLOYMENT_TYPES)[number] | null;
  jobLevel: (typeof JOB_LEVELS)[number] | null;
  roleCategory: string | null;
  experienceMin: number | null;
  experienceMax: number | null;
  salaryMin: number | null;
  salaryMax: number | null;
  skills: string[];
  resume: string | null;
  recruiterName: string | null;
  recruiterEmail: string | null;
  recruiterLinkedin: string | null;
  nextFollowUp: string | null;
  statusDate: string | null;
  companyWebsite: string | null;
  notes: string | null;
  description: string | null;
};

export type RowResult = { line: number; row: ImportRow | null; errors: string[]; warnings: string[] };

const txt = (s: string, max = 300) => (s.trim() ? s.trim().slice(0, max) : null);
const num = (s: string) => {
  const t = s.replace(/[,₹$]|lpa|yrs?|years?/gi, "").trim();
  return t && /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
};

/**
 * Validates one CSV row against the mapping. Rows with errors are skipped on import;
 * warnings are informational (the value is dropped or defaulted).
 */
export function normalizeRow(raw: Record<string, string>, mapping: ColumnMapping, line: number, opts: { track?: string } = {}): RowResult {
  const get = (f: ImportField) => {
    const col = mapping[f];
    return col ? unguardCell((raw[col] ?? "").trim()) : "";
  };
  const errors: string[] = [];
  const warnings: string[] = [];

  const company = get("company");
  const title = get("title");
  if (!company) errors.push("Company is empty.");
  if (!title) errors.push("Job title is empty.");
  if (company.length > 200) errors.push("Company is longer than 200 characters.");
  if (title.length > 200) errors.push("Job title is longer than 200 characters.");

  const statusRaw = get("status");
  let status = mapStatus(statusRaw);
  if (!status) {
    if (statusRaw) warnings.push(`Unknown status "${statusRaw}" → Applied.`);
    status = "applied";
  }

  const dateCell = get("dateApplied");
  let dateApplied = parseDate(dateCell) ?? null;
  if (dateCell && dateApplied === null) errors.push(`Can't read the date "${dateCell}". Use YYYY-MM-DD.`);
  if (!SUBMITTED.includes(status) && dateApplied) dateApplied = null;
  if (SUBMITTED.includes(status) && !dateApplied && !dateCell) warnings.push("No date applied: it won't show on the heatmap.");

  const followCell = get("nextFollowUp");
  let nextFollowUp = parseDate(followCell) ?? null;
  if (followCell && nextFollowUp === null) { warnings.push(`Ignored follow-up date "${followCell}".`); nextFollowUp = null; }
  const statusCell = get("statusDate");
  const statusDate = parseDate(statusCell) ?? null;

  const locationCell = get("location");
  const location = txt(locationWithoutMode(locationCell));
  const modeCell = get("workMode");
  let workMode = modeCell ? pickEnum(modeCell, WORK_MODES, MODE_ALIASES) ?? workModeFrom(modeCell) : null;
  if (modeCell && !workMode) warnings.push(`Unknown work mode "${modeCell}".`);
  if (!workMode && locationCell) workMode = workModeFrom(locationCell); // "Pune (Hybrid)", "Remote"

  const empCell = get("employmentType");
  const employmentType = pickEnum(empCell, EMPLOYMENT_TYPES, EMPLOYMENT_ALIASES);
  if (empCell && !employmentType) warnings.push(`Unknown employment type "${empCell}".`);
  const levelCell = get("jobLevel");
  const jobLevel = pickEnum(levelCell, JOB_LEVELS, LEVEL_ALIASES);
  if (levelCell && !jobLevel) warnings.push(`Unknown level "${levelCell}".`);

  // Experience and salary: separate min / max columns win over a range column.
  let [experienceMin, experienceMax] = range(get("experience"), /yrs?|years?/i);
  experienceMin = num(get("experienceMin")) ?? experienceMin;
  experienceMax = num(get("experienceMax")) ?? experienceMax;
  const salaryCell = get("salary");
  let [salaryMin, salaryMax] = range(salaryCell, /lpa/i);
  salaryMin = num(get("salaryMin")) ?? salaryMin;
  salaryMax = num(get("salaryMax")) ?? salaryMax;
  const clamp = (v: number | null, max: number, what: string) => {
    if (v === null || (v >= 0 && v <= max)) return v;
    warnings.push(`Ignored ${what} ${v}.`);
    return null;
  };
  experienceMin = clamp(experienceMin, 50, "experience");
  experienceMax = clamp(experienceMax, 50, "experience");
  salaryMin = clamp(salaryMin, 1000, "salary");
  salaryMax = clamp(salaryMax, 1000, "salary");
  if (experienceMin !== null && experienceMax !== null && experienceMax < experienceMin) [experienceMin, experienceMax] = [experienceMax, experienceMin];
  if (salaryMin !== null && salaryMax !== null && salaryMax < salaryMin) [salaryMin, salaryMax] = [salaryMax, salaryMin];

  const url = (f: ImportField, what: string) => {
    const cell = get(f);
    const u = cleanUrl(cell);
    if (cell && !u) warnings.push(`Ignored ${what} "${cell.slice(0, 60)}" (not a web address).`);
    return u;
  };
  const jobUrl = url("jobUrl", "job URL");
  const companyWebsite = url("companyWebsite", "company website");
  const recruiterLinkedin = url("recruiterLinkedin", "recruiter LinkedIn");
  const emailCell = get("recruiterEmail");
  const recruiterEmail = emailCell && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailCell) ? emailCell.slice(0, 200) : null;
  if (emailCell && !recruiterEmail) warnings.push(`Ignored recruiter email "${emailCell}".`);

  const skills = [...new Set(get("skills").split(/[,;|\n]/).map((s) => s.trim().slice(0, 40)).filter(Boolean))].slice(0, 30);
  const platform = txt(get("platform"), 120);

  const notesParts = [get("notes")];
  if (salaryCell && salaryMin === null && salaryMax === null) notesParts.push(`Salary: ${salaryCell}`);
  const notes = notesParts.filter(Boolean).join("\n").slice(0, 5000) || null;

  const roleCell = txt(get("roleCategory"), 120);
  const row: ImportRow = {
    company: company.slice(0, 200),
    title: title.slice(0, 200),
    status,
    dateApplied,
    platform: platform ? applicationPortalName(platform, company, jobUrl).slice(0, 120) : null,
    jobUrl,
    location,
    workMode,
    employmentType,
    jobLevel,
    roleCategory: roleCell ?? (opts.track === "software" ? roleCategory(title) : null),
    experienceMin,
    experienceMax,
    salaryMin,
    salaryMax,
    skills,
    resume: txt(get("resume"), 100),
    recruiterName: txt(get("recruiterName"), 200),
    recruiterEmail,
    recruiterLinkedin,
    nextFollowUp,
    statusDate,
    companyWebsite,
    notes,
    description: txt(get("description"), 5000),
  };
  return { line, row: errors.length ? null : row, errors, warnings };
}

/** Duplicate rule shared with the CLI: same company, title, date applied and job URL. */
export const dedupeKey = (r: { company: string; title: string; dateApplied: string | null; jobUrl: string | null }) =>
  [r.company, r.title, r.dateApplied ?? "", r.jobUrl ?? ""].join("\u0000");

export const MAX_IMPORT_ROWS = 2000;
