import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { withUser } from "@/db";
import { applications, portals } from "@/db/schema";
import { logAgentEvent, recentWrites, type AgentAuth, type Scope } from "@/lib/agent-auth";
import { lockedMessage } from "@/lib/billing";
import { questionChecklist, standardQuestionFor } from "@/lib/application-questions";
import { CandidateProfileSchema, MAX_ANSWERS, ProfilePatchSchema, kitFacts, type CandidateProfile, type ProfileAnswer } from "@/lib/candidate-profile";
import { ACTIVITY_KEYS, OUTCOME_KEYS, ROUND_KEYS, STATUS_KEYS, STATUSES } from "@/lib/constants";
import { CONTACT_RELATIONS, REFERRAL_STATUSES } from "@/lib/contact-types";
import { appendContactNote, getContact, listContacts, saveContact } from "@/lib/contacts";
import { getApplicationDetail, getFormOptions, getShortlistReport, listApplications } from "@/lib/data";
import { assignGroup } from "@/lib/experiments-server";
import { applicationPortalName, matchPortal } from "@/lib/import-map";
import { getInterviews } from "@/lib/interviews";
import { logActivityFor, saveApplicationFor, saveRoundFor, setApplicationStatusFor } from "@/lib/mutations";
import { ADVICE, DISMISS_REASONS, type DismissReason } from "@/lib/job-advice";
import { listScoredOpenings, scoreAnyJob, type Scored } from "@/lib/opening-scores";
import { linkOpeningToApplication, refreshOpenings, setOpeningStatus } from "@/lib/openings";
import { changeWatchlist, getWatchlist } from "@/lib/watchlist";
import { getCandidateProfile, getProfileOverview, updateCandidateProfile } from "@/lib/profile";
import { findResume, getResumeSource, listResumes, saveResume } from "@/lib/resumes";
import { OUTCOME_LABEL, TALK_KEYS, negotiations, postedPay, salaryFindings } from "@/lib/salary";
import { getSalary, saveBenchmark, saveTalk } from "@/lib/salary-server";
import { LINKEDIN_TOOLS } from "@/lib/agent-linkedin-tools";
import { RESUME_TOOLS } from "@/lib/agent-resume-tools";
import { unbackedClaims } from "@/lib/resume-lab";
import { ROUND_LIBRARY } from "@/lib/tracks";
import { upcoming } from "@/lib/upcoming";
import { askMessage, nudgeMessage, thankMessage } from "@/lib/referral-types";
import { applyViaReferral, askReferral, createReferPage, listReferOffers, readReferPage, listReferralJobs, markThanked, referralMe, referralOpportunities, saveReferralMe, updateReferral } from "@/lib/referrals";
import { groupMessage, linkedinPost } from "@/lib/referral-types";
import { COUNTED_SITES, COUNTS, visibilityOf } from "@/lib/visibility";
import { listCounts, saveCounts } from "@/lib/visibility-server";

// The tools the JobTracker MCP connector offers. Input schemas are plain (no transforms) so
// they convert to JSON Schema for the client; the existing validators then check the values
// exactly as they do for the app. There are no delete tools, no key management and nothing
// that reads saved portal passwords, whatever scopes a key has.

export type ToolResult = { data: Record<string, unknown>; log?: string };
export type Tool = {
  name: string;
  title: string;
  description: string;
  scope: Scope;
  input: z.ZodObject;
  annotations: { readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint?: boolean };
  run: (agent: AgentAuth, args: Record<string, unknown>) => Promise<ToolResult>;
};

const MAX_WRITES_PER_MINUTE = 30;

/** What an agent needs to decide on a job: the score, what to do, and why. */
const scoreFor = (s: Scored) => ({
  match: s.titleOnly ? null : s.score, advice: s.advice, adviceLabel: ADVICE[s.advice].label, why: s.why,
  ...(s.titleOnly ? { titleOnly: true } : {}),
  gaps: s.checks.filter((c) => c.status === "gap").map((c) => c.text), toCheck: s.checks.filter((c) => c.status === "check").map((c) => c.text),
  missingSkills: s.missing, resume: s.resume && { name: s.resume.name, showsPercent: s.resume.percent, addSkills: s.resume.add },
});

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const STOP = new Set("a an and are as at be by can could do does for from have how i in is it me my of on or the this to was what when where which who why will with would you your yours".split(" "));
// Words forms use interchangeably, folded to one so "switch jobs" finds "looking for a change".
const SYNONYMS: Record<string, string> = Object.fromEntries(
  ([
    ["change", "switch", "move", "leave", "leaving", "quit", "transition"],
    ["job", "role", "position", "opportunity", "company", "organisation", "organization", "employer"],
    ["ctc", "salary", "compensation", "pay", "package", "lpa", "remuneration"],
    ["notice", "joining", "join", "start", "available", "availability", "earliest"],
    ["relocate", "relocation", "relocating", "move city", "shift"],
    ["experience", "exp", "years", "yrs"],
    ["current", "present", "existing"],
    ["expected", "expectation", "desired"],
    ["qualification", "education", "degree", "graduation"],
    ["office", "onsite", "wfo"],
    ["remote", "wfh", "home"],
  ] as string[][]).flatMap(([head, ...rest]) => [[head, head], ...rest.map((w) => [w, head])]),
);
const stem = (w: string) => w.length > 5 ? w.replace(/(ing|ed|es|s)$/, "") : w.length > 3 ? w.replace(/s$/, "") : w;
const words = (s: string) => norm(s).split(" ").filter((w) => w && !STOP.has(w)).map((w) => SYNONYMS[w] ?? SYNONYMS[stem(w)] ?? stem(w));

/** Rough relevance of a saved question to the asked one (0-1). */
function similarity(asked: string, saved: string) {
  const a = new Set(words(asked));
  const b = new Set(words(saved));
  if (!a.size || !b.size) return 0;
  let hit = 0;
  for (const w of a) if (b.has(w) || [...b].some((x) => x.length > 3 && (x.startsWith(w) || w.startsWith(x)))) hit++;
  const base = hit / Math.max(a.size, b.size) * 0.6 + hit / a.size * 0.4;
  return Math.min(1, norm(saved).includes(norm(asked)) || norm(asked).includes(norm(saved)) ? base + 0.3 : base);
}

/** Job URLs compare without tracking parameters, fragments, "www." or a trailing slash. */
function cleanUrl(u: string | null | undefined) {
  if (!u) return null;
  try {
    const url = new URL(u);
    return `${url.host.replace(/^www\./, "").toLowerCase()}${url.pathname.replace(/\/+$/, "")}`;
  } catch {
    return u.trim().toLowerCase();
  }
}

/** Analytics can be a premium feature, on the web and here alike. */
async function requireAnalytics(userId: string) {
  const locked = await lockedMessage(userId, "analytics");
  if (locked) throw new Error(locked);
}

/** An experiment group by its id. Only running experiments take new applications. */
async function runningGroup(userId: string, id: string) {
  const g = (await getFormOptions(userId)).groups.find((x) => x.id === id);
  if (!g) throw new Error("No experiment group with that id. Use list_experiments.");
  if (!g.running) throw new Error(`The experiment "${g.experiment}" has ended.`);
  return g;
}

const statusLabel = (k: string) => STATUSES.find((s) => s.key === k)?.label ?? k;

async function brief(userId: string) {
  return (await listApplications(userId)).map((a) => ({
    id: a.id, company: a.company, title: a.title, status: a.status, statusLabel: statusLabel(a.status),
    dateApplied: a.dateApplied, platform: a.portalName, location: a.location, workMode: a.workMode,
    jobUrl: a.jobUrl, nextFollowUp: a.nextFollowUp, loggedBy: a.createdVia ?? "you",
  }));
}

// The portal an application is filed under: the job board it came through, or, for a
// careers-site apply, the company's own portal (matched loosely, so "Atlassian Careers" and the
// watchlist's "Atlassian" are the same one).
async function portalFor(userId: string, platform: string | undefined, company: string, jobUrl?: string | null) {
  if (!platform?.trim()) return null;
  const name = applicationPortalName(platform, company, jobUrl).slice(0, 120);
  return withUser(userId, async (tx) => {
    const all = await tx.select({ id: portals.id, name: portals.name, ats: portals.ats }).from(portals);
    const found = matchPortal(all, name);
    if (found) return found.id;
    const [created] = await tx.insert(portals).values({ name, category: "Company Careers" }).returning({ id: portals.id });
    return created.id;
  });
}

const optionalText = (max: number, description: string) => z.string().max(max).optional().describe(description);
const lpa = (description: string) => z.number().min(0).max(1000).optional().describe(description);

// Interview details shared by log_round and update_round.
const RoundExtras = {
  interviewerName: z.string().max(200).nullable().optional().describe("Who interviewed them (several names are fine)"),
  interviewerRole: z.string().max(200).nullable().optional().describe("The interviewer's job title"),
  interviewerLinkedin: z.url({ protocol: /^https?$/ }).max(2000).nullable().optional(),
  interviewerNotes: z.string().max(5000).nullable().optional().describe("The interviewer's style, what they cared about"),
  questionLog: z.array(z.object({
    question: z.string().min(1).max(2000), topic: z.string().max(60).nullable().optional(),
    result: z.enum(["solved", "partial", "missed"]).nullable().optional(), notes: z.string().max(2000).nullable().optional(),
  })).max(100).optional().describe("Every question asked, one entry each, with its topic and how the answer went. Replaces `questions`, so send the full list. Only set result from what the user said; leave it out if unknown."),
};

const ProfileFields = z.object({
  headline: z.string().max(160).nullable().optional(),
  currentTitle: z.string().max(120).nullable().optional(),
  currentCompany: z.string().max(120).nullable().optional(),
  experienceYears: z.number().min(0).max(60).nullable().optional(),
  currentCtcLpa: z.number().min(0).max(1000).nullable().optional(),
  expectedCtcLpa: z.number().min(0).max(1000).nullable().optional(),
  noticeDays: z.number().int().min(0).max(365).nullable().optional(),
  location: z.string().max(120).nullable().optional(),
  preferredLocations: z.array(z.string().max(80)).max(15).optional(),
  workModes: z.array(z.enum(["Remote", "Hybrid", "On-site"])).max(3).optional(),
  searchStatus: z.enum(["active", "open", "not_looking"]).optional(),
  skills: z.array(z.string().max(40)).max(40).optional(),
  about: z.string().max(3000).nullable().optional(),
  linkedinUrl: z.string().max(2000).nullable().optional(),
  githubUrl: z.string().max(2000).nullable().optional(),
  portfolioUrl: z.string().max(2000).nullable().optional(),
  resumeUrl: z.string().max(2000).nullable().optional(),
});

// Email senders that don't say which company the mail is about (job boards, applicant tracking
// systems, mail providers). For these, find_application relies on the company / role given.
const GENERIC_SENDERS = new Set([
  "gmail", "googlemail", "yahoo", "outlook", "hotmail", "icloud", "proton", "protonmail", "zoho",
  "greenhouse", "greenhouse-mail", "lever", "hire", "workday", "myworkday", "myworkdayjobs", "ashbyhq", "ashby",
  "smartrecruiters", "icims", "jobvite", "successfactors", "taleo", "oraclecloud", "recruitee", "workable",
  "breezy", "freshteam", "keka", "darwinbox", "zohorecruit", "naukri", "linkedin", "instahyre", "indeed",
  "hirist", "iimjobs", "wellfound", "angellist", "cutshort", "foundit", "monster", "glassdoor", "hackerrank",
  "hackerearth", "codility", "mettl", "codesignal", "testgorilla", "imocha", "sendgrid", "mailgun", "amazonses",
]);
const PUBLIC_SUFFIX = /\.(co|com|org|net|ac|gov)\.[a-z]{2}$|\.[a-z]{2,}$/;

/** The company a sender's domain names, e.g. careers@mail.razorpay.com → "razorpay" (null for generic senders). */
function senderCompany(email: string | undefined) {
  const domain = email?.split("@")[1]?.toLowerCase().trim();
  if (!domain) return null;
  const parts = domain.replace(PUBLIC_SUFFIX, "").split(".");
  const name = parts[parts.length - 1];
  return name && !GENERIC_SENDERS.has(name) && !parts.some((p) => GENERIC_SENDERS.has(p)) ? name : null;
}
const compact = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const ROUND_LIST = ROUND_KEYS.map((k) => `${k} (${ROUND_LIBRARY[k].label})`).join(", ");
const LOCAL_TIME = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/).describe("Local date and time in the user's timezone, YYYY-MM-DDTHH:MM");
const DAY = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** The standard application questions still unanswered, so an agent can ask them all up front. */
function questionStatus(p: CandidateProfile) {
  const c = questionChecklist(p);
  return {
    answered: c.answered,
    total: c.total,
    missing: c.missing.map((m) => ({ question: m.q, ...(m.options ? { options: m.options } : {}), ...(m.unit ? { unit: m.unit } : {}), ...(m.field ? { profileField: m.field } : {}) })),
    ...(c.missing.length
      ? { hint: "Before applying, ask the user all the missing questions together in one message, then save them (update_profile for profileField ones, save_answer with the question as written for the rest), so you never have to stop mid-form." }
      : {}),
  };
}

export const TOOLS: Tool[] = [
  {
    name: "get_candidate_profile",
    title: "Get my candidate profile",
    description:
      "Everything needed to fill a job application for this user: name, email, headline, experience, current and expected CTC (LPA), notice period, locations, work modes, skills, links, summary, and every saved answer to common application questions. Call this once before filling a form. Never invent values that aren't here; ask the user instead.",
    scope: "read",
    input: z.object({}),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (agent) => {
      const o = await getProfileOverview(agent.userId);
      const p = o.profile;
      return {
        data: {
          name: o.user.name,
          email: o.user.email,
          headline: p.headline, currentTitle: p.currentTitle, currentCompany: p.currentCompany,
          experienceYears: p.experienceYears, currentCtcLpa: p.currentCtcLpa, expectedCtcLpa: p.expectedCtcLpa,
          noticeDays: p.noticeDays, location: p.location, preferredLocations: p.preferredLocations,
          workModes: p.workModes, jobSearch: p.searchStatus, skills: p.skills, about: p.about,
          links: { linkedin: p.linkedinUrl, github: p.githubUrl, portfolio: p.portfolioUrl, resume: p.resumeUrl },
          applicationKit: kitFacts(p),
          savedAnswers: p.answers.map((a) => ({ question: a.q, answer: a.a })),
          applicationQuestions: questionStatus(p),
          stats: { applications: o.stats.applications, interviews: o.stats.interviews, offers: o.stats.offers },
          units: "CTC values are in LPA (lakh rupees per year). noticeDays 0 means an immediate joiner.",
        },
      };
    },
  },
  {
    name: "find_saved_answer",
    title: "Find a saved answer",
    description:
      "Looks up the user's saved answers for a question on an application form (e.g. 'Why do you want to change jobs?'). Returns the closest matches with a score from 0 to 1. If nothing scores above about 0.5, don't guess: ask the user, then save their answer with save_answer.",
    scope: "read",
    input: z.object({
      question: z.string().min(2).max(500).describe("The question as it appears on the form"),
      limit: z.number().int().min(1).max(10).optional().describe("How many matches to return (default 3)"),
    }),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (agent, args) => {
      const { question, limit = 3 } = args as { question: string; limit?: number };
      const p = await getCandidateProfile(agent.userId);
      const matches = p.answers
        .map((a) => ({ question: a.q, answer: a.a, score: Math.round(similarity(question, a.q) * 100) / 100 }))
        .filter((m) => m.score > 0)
        .sort((x, y) => y.score - x.score)
        .slice(0, limit);
      return {
        data: {
          matches,
          ...(matches[0]?.score >= 0.5 ? {} : { hint: "No saved answer clearly fits. Ask the user, then call save_answer so it's ready next time." }),
        },
      };
    },
  },
  {
    name: "check_already_applied",
    title: "Check if already applied",
    description:
      "Before applying, checks whether the user has already applied to this job (same job link) or to the same role at the same company. Give the job URL if you have it, otherwise company and title.",
    scope: "read",
    input: z.object({
      jobUrl: optionalText(2000, "Link to the job posting"),
      company: optionalText(200, "Company name"),
      title: optionalText(200, "Job title"),
    }),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (agent, args) => {
      const { jobUrl, company, title } = args as { jobUrl?: string; company?: string; title?: string };
      if (!jobUrl && !company) throw new Error("Give jobUrl, or company (and ideally title).");
      const url = cleanUrl(jobUrl);
      const all = await brief(agent.userId);
      const matches = all.filter((a) =>
        (url && cleanUrl(a.jobUrl) === url) ||
        (company && norm(a.company) === norm(company) && (!title || similarity(title, a.title) >= 0.6)),
      );
      return { data: { alreadyApplied: matches.some((m) => m.status !== "saved" && m.status !== "interested"), matches: matches.slice(0, 10) } };
    },
  },
  {
    name: "list_applications",
    title: "List applications",
    description: "The user's tracked job applications, newest first, with optional filters.",
    scope: "read",
    input: z.object({
      status: z.enum(STATUS_KEYS).optional().describe("Only this pipeline status"),
      company: optionalText(200, "Company name contains this text"),
      since: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("Applied on or after this date (YYYY-MM-DD)"),
      limit: z.number().int().min(1).max(100).optional().describe("Default 25"),
    }),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (agent, args) => {
      const { status, company, since, limit = 25 } = args as { status?: string; company?: string; since?: string; limit?: number };
      const all = await brief(agent.userId);
      const rows = all.filter((a) =>
        (!status || a.status === status) &&
        (!company || norm(a.company).includes(norm(company))) &&
        (!since || (a.dateApplied ?? "") >= since),
      );
      return { data: { total: rows.length, applications: rows.slice(0, limit) } };
    },
  },
  {
    name: "get_application",
    title: "Get one application",
    description: "Full details of one application: fields, status history, interview rounds and related activity.",
    scope: "read",
    input: z.object({ id: z.uuid().describe("Application id from list_applications") }),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (agent, args) => {
      const { id } = args as { id: string };
      const app = (await listApplications(agent.userId)).find((a) => a.id === id);
      if (!app) throw new Error("No application with that id.");
      const { userId: _u, ...fields } = app;
      void _u;
      const detail = await getApplicationDetail(agent.userId, id);
      return { data: { application: fields, statusHistory: detail.events, interviewRounds: detail.rounds, activity: detail.activities } };
    },
  },
  {
    name: "log_application",
    title: "Log an application",
    description:
      "Records a job application in JobTracker after it has been submitted (or a job saved for later with status 'saved'). It refuses obvious duplicates (same job link, or the same role at the same company in the last 60 days) unless allowDuplicate is true. It shows up on the user's dashboard and heatmap, tagged as logged by this agent.",
    scope: "write",
    input: z.object({
      company: z.string().min(1).max(200),
      title: z.string().min(1).max(200).describe("Job title"),
      jobUrl: optionalText(2000, "Link to the job posting"),
      platform: optionalText(120, "Where it was applied: Naukri, LinkedIn, Instahyre, a company careers site, ..."),
      location: optionalText(200, "City, or Remote"),
      workMode: z.enum(["Remote", "Hybrid", "On-site"]).optional(),
      experienceMin: z.number().min(0).max(50).optional(),
      experienceMax: z.number().min(0).max(50).optional(),
      salaryMinLpa: lpa("Salary range minimum in LPA, if posted"),
      salaryMaxLpa: lpa("Salary range maximum in LPA, if posted"),
      techStack: z.array(z.string().max(40)).max(30).optional().describe("The skills the job asks for, one per item, must-haves first. Always fill this in when the posting lists them: Analytics compares them with the user's resume to explain missing callbacks"),
      postedOn: z.iso.date().optional().describe("The day the job was posted, YYYY-MM-DD, if the posting shows it. Used to tell whether the user applies too late"),
      resumeName: optionalText(120, "Name of the JobTracker resume that was sent (from prepare_application or list_resumes)"),
      experimentGroupId: z.uuid().optional().describe("Group from list_experiments, when the user is running an experiment and this was applied to in that group's way"),
      status: z.enum(STATUS_KEYS).optional().describe("Default 'applied'"),
      dateApplied: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("YYYY-MM-DD, default today"),
      notes: optionalText(4000, "Anything worth remembering: answers given, expected CTC asked, contacts"),
      allowDuplicate: z.boolean().optional(),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    run: async (agent, args) => {
      const { allowDuplicate, platform, postedOn, resumeName, ...v } = args as Record<string, unknown> & {
        allowDuplicate?: boolean; platform?: string; postedOn?: string; resumeName?: string;
      };
      // Kept in the notes, where Analytics reads it (postingAge in lib/shortlist.ts).
      const appliedOn = (v.dateApplied as string | undefined) ?? new Date(Date.now() + 86400_000).toISOString().slice(0, 10);
      if (postedOn && postedOn > appliedOn) throw new Error("postedOn is after the date applied. Check both dates.");
      if (postedOn) v.notes = `Posted ${postedOn}.${v.notes ? `\n${v.notes}` : ""}`;
      const resumeVersionId = resumeName ? await findResume(agent.userId, { name: resumeName }) : null;
      if (resumeName && !resumeVersionId) throw new Error(`No resume called "${resumeName}". Use list_resumes for the names, or leave resumeName out.`);
      if (v.experimentGroupId) await runningGroup(agent.userId, String(v.experimentGroupId));
      const company = String(v.company);
      const title = String(v.title);
      if (!allowDuplicate) {
        const url = cleanUrl(v.jobUrl as string | undefined);
        const cutoff = new Date(Date.now() - 60 * 86400_000).toISOString().slice(0, 10);
        const dup = (await brief(agent.userId)).find((a) =>
          (url && cleanUrl(a.jobUrl) === url) ||
          (norm(a.company) === norm(company) && norm(a.title) === norm(title) && (a.dateApplied ?? "9999") >= cutoff),
        );
        if (dup) return { data: { logged: false, duplicate: true, existing: dup, hint: "Already tracked. Pass allowDuplicate: true only if this really is a different application." } };
      }
      const portalId = await portalFor(agent.userId, platform, company, typeof v.jobUrl === "string" ? v.jobUrl : null);
      const id = await saveApplicationFor(agent.userId, null, { status: "applied", ...v, ...(portalId ? { portalId } : {}), ...(resumeVersionId ? { resumeVersionId } : {}) }, { via: agent.name });
      const st = (v.status as string | undefined) ?? "applied";
      if (st === "applied" || st === "saved") await linkOpeningToApplication(agent.userId, v.jobUrl as string | undefined, id, st);
      return { data: { logged: true, id }, log: `Logged application: ${title} at ${company}` };
    },
  },
  {
    name: "update_application",
    title: "Update an application",
    description:
      "Moves an application to a new status (e.g. resume_viewed, recruiter_contacted, online_assessment, interview_scheduled, rejected, offer, no_response for one that went quiet), adds a dated note, sets the next follow-up date, or puts it in an experiment group. Nothing is deleted.",
    scope: "write",
    input: z.object({
      id: z.uuid().describe("Application id (find it with list_applications or check_already_applied)"),
      status: z.enum(STATUS_KEYS).optional(),
      note: optionalText(2000, "Added to the application's notes with today's date"),
      nextFollowUp: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().describe("YYYY-MM-DD, or null to clear"),
      experimentGroupId: z.uuid().nullable().optional().describe("Group from list_experiments, or null to take it out of its experiment"),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    run: async (agent, args) => {
      const { id, status, note, nextFollowUp, experimentGroupId } = args as {
        id: string; status?: string; note?: string; nextFollowUp?: string | null; experimentGroupId?: string | null;
      };
      if (!status && !note && nextFollowUp === undefined && experimentGroupId === undefined)
        throw new Error("Nothing to change: give status, note, nextFollowUp or experimentGroupId.");
      const into = experimentGroupId ? await runningGroup(agent.userId, experimentGroupId) : null;
      const app = (await listApplications(agent.userId)).find((a) => a.id === id);
      if (!app) throw new Error("No application with that id.");
      if (status && status !== app.status) await setApplicationStatusFor(agent.userId, id, status);
      if (note || nextFollowUp !== undefined) {
        await withUser(agent.userId, (tx) =>
          tx.update(applications).set({
            ...(note ? { notes: sql`trim(both E'\n' from coalesce(${applications.notes}, '') || E'\n' || ${`[${new Date().toISOString().slice(0, 10)}, ${agent.name}] ${note}`})` } : {}),
            ...(nextFollowUp !== undefined ? { nextFollowUp } : {}),
          }).where(and(eq(applications.id, id))),
        );
      }
      if (experimentGroupId !== undefined) await withUser(agent.userId, (tx) => assignGroup(tx, id, experimentGroupId));
      const changes = [experimentGroupId === undefined ? null : into ? `experiment group: ${into.label}` : "taken out of its experiment", status && status !== app.status ? `${statusLabel(app.status)} → ${statusLabel(status)}` : null, note ? "note added" : null, nextFollowUp !== undefined ? `follow-up ${nextFollowUp ?? "cleared"}` : null].filter(Boolean);
      return { data: { updated: true, id, changes }, log: `Updated ${app.title} at ${app.company}: ${changes.join(", ")}` };
    },
  },
  {
    name: "find_application",
    title: "Find an application",
    description:
      "Finds which tracked application an email or message is about, so its status can be updated. Give the sender's address (e.g. careers@razorpay.com) and/or the company and role mentioned. Returns the best matches with their current status. Use it when reading the user's job emails (e.g. with a Gmail connector): 'thanks for applying' → applied, assessment invite → online_assessment, interview invite → interview_scheduled (and log_round), rejection → rejected, offer → offer. Then call update_application. If nothing matches and it's a real application, log it with log_application.",
    scope: "read",
    input: z.object({
      fromEmail: optionalText(320, "Sender's email address"),
      company: optionalText(200, "Company named in the email"),
      title: optionalText(200, "Role named in the email"),
      jobUrl: optionalText(2000, "A job link in the email"),
    }),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (agent, args) => {
      const { fromEmail, company, title, jobUrl } = args as { fromEmail?: string; company?: string; title?: string; jobUrl?: string };
      if (!fromEmail && !company && !jobUrl) throw new Error("Give fromEmail, company or jobUrl.");
      const fromCompany = senderCompany(fromEmail);
      const url = cleanUrl(jobUrl);
      const addr = fromEmail?.toLowerCase().trim();
      const apps = await listApplications(agent.userId);
      const scored = apps.map((a) => {
        let score = 0;
        const why: string[] = [];
        if (url && cleanUrl(a.jobUrl) === url) { score += 1; why.push("same job link"); }
        if (addr && a.recruiterEmail?.toLowerCase() === addr) { score += 0.9; why.push("recruiter's email"); }
        const c = compact(a.company);
        const site = compact(a.companyWebsite?.replace(/^https?:\/\/(www\.)?/, "").split(/[./]/)[0]);
        if (fromCompany && (c.includes(fromCompany) || fromCompany.includes(c) || site === fromCompany)) { score += 0.6; why.push(`sender domain (${fromCompany})`); }
        if (company && (norm(a.company) === norm(company) || compact(a.company).includes(compact(company)) || compact(company).includes(c))) { score += 0.6; why.push("company name"); }
        if (title && score > 0) { const t = similarity(title, a.title); if (t >= 0.7) { score += t * 0.4; why.push("role"); } }
        return { a, score, why };
      }).filter((x) => x.score >= 0.5).sort((x, y) => y.score - x.score || (y.a.dateApplied ?? "").localeCompare(x.a.dateApplied ?? "")).slice(0, 5);
      return {
        data: {
          matches: scored.map(({ a, score, why }) => ({
            id: a.id, company: a.company, title: a.title, status: a.status, statusLabel: statusLabel(a.status),
            dateApplied: a.dateApplied, platform: a.portalName, score: Math.min(1, Math.round(score * 100) / 100), matchedOn: why,
          })),
          ...(scored.length ? {} : { hint: fromEmail && !fromCompany && !company ? "The sender is a job board or hiring system, so give the company named in the email." : "No tracked application matches. If the user did apply, log it with log_application." }),
          ...(scored.length > 1 && scored[0].score - scored[1].score < 0.2 ? { hint: "Several applications at this company match. Use the role in the email to pick one, or ask the user." } : {}),
        },
      };
    },
  },
  {
    name: "get_conversion_report",
    title: "What gets callbacks",
    description:
      "What is bringing the user callbacks: their overall rate and an answer, with the numbers behind it, for companies, roles, level, skills, applying within a day of posting, referrals and resume versions. verdict 'clear' is unlikely to be luck, 'lead' is ahead but not proven, 'even' is no real difference, 'unknown' can't be told yet. Never present a lead as proven.",
    scope: "read",
    input: z.object({}),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (agent) => {
      await requireAnalytics(agent.userId);
      return { data: { ...(await getShortlistReport(agent.userId)).conversion } };
    },
  },
  {
    name: "list_experiments",
    title: "Application experiments",
    description:
      "The user's application experiments (for example existing resume, matched resume or referral), each group's results so far, and which group the next application should go to (next). While one is running, call this before applying, apply in the way the next group describes, and pass its id as experimentGroupId to log_application. If the job can't be done that way (no one there to refer the user), leave it out rather than guess.",
    scope: "read",
    input: z.object({}),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (agent) => {
      await requireAnalytics(agent.userId);
      return { data: { ...(await getShortlistReport(agent.userId)).experiments } };
    },
  },
  {
    name: "list_upcoming",
    title: "What's coming up",
    description:
      "What needs the user's attention: interview rounds and assessments coming up (with topics, questions and notes recorded so far, to help them prepare), application follow-ups due, contacts to follow up with (referral asks), and applications that went quiet (no reply for a while; suggestion 'follow_up', or 'mark_no_response' once it's been twice the user's no-response days). Good for 'what should I do today?' or 'prep me for tomorrow's interview'.",
    scope: "read",
    input: z.object({ days: z.number().int().min(1).max(60).optional().describe("Look this many days ahead (default 7)") }),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (agent, args) => ({ data: await upcoming(agent.userId, (args.days as number | undefined) ?? 7) }),
  },
  {
    name: "get_interview_insights",
    title: "Interview insights",
    description:
      "What the user's interviews show as a whole: weak topics to work on first and why, topics that keep coming up, results per round type, and every question asked with its topic and result. Good for 'what should I study?' or 'what do they usually ask?'. An 'early' topic rests on very little evidence: say so.",
    scope: "read",
    input: z.object({}),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (agent) => ({ data: (await getInterviews(agent.userId)).report }),
  },
  {
    name: "log_round",
    title: "Add an interview round",
    description:
      `Adds an interview round or assessment to an application, e.g. when an interview or OA invite arrives, or after one happened. It moves the application along (an OA → Online Assessment, an interview → Interview Scheduled) and a finished round counts on the heatmap. roundType is one of: ${ROUND_LIST}. outcome is scheduled (default), completed, passed, failed or cancelled.`,
    scope: "write",
    input: z.object({
      applicationId: z.uuid(),
      roundType: z.enum(ROUND_KEYS),
      title: optionalText(200, "Name if it's more specific, e.g. 'Bar raiser'"),
      scheduledAt: LOCAL_TIME.optional(),
      outcome: z.enum(OUTCOME_KEYS).optional(),
      difficulty: z.number().int().min(1).max(5).optional().describe("1 easy – 5 very hard"),
      topics: z.array(z.string().max(60)).max(30).optional(),
      questions: optionalText(5000, "Questions asked"),
      performanceNotes: optionalText(5000, "How it went"),
      feedback: optionalText(5000, "Feedback received"),
      nextSteps: optionalText(5000, "What happens next"),
      ...RoundExtras,
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    run: async (agent, args) => {
      const { applicationId, ...v } = args as Record<string, unknown> & { applicationId: string };
      const app = (await listApplications(agent.userId)).find((a) => a.id === applicationId);
      if (!app) throw new Error("No application with that id.");
      const id = await saveRoundFor(agent.userId, null, applicationId, { outcome: "scheduled", ...v });
      const label = (v.title as string | undefined) || ROUND_LIBRARY[v.roundType as keyof typeof ROUND_LIBRARY].label;
      return { data: { logged: true, roundId: id }, log: `Added ${label} for ${app.title} at ${app.company}` };
    },
  },
  {
    name: "update_round",
    title: "Update an interview round",
    description:
      "Changes an interview round (ids come from get_application or list_upcoming): reschedule it, record the outcome after it happened, and the questions asked, topics, how it went, feedback and next steps. Send only the fields to change. Text fields replace what's there, so to add to them include the earlier text.",
    scope: "write",
    input: z.object({
      roundId: z.uuid(),
      roundType: z.enum(ROUND_KEYS).optional(),
      title: z.string().max(200).nullable().optional(),
      scheduledAt: LOCAL_TIME.nullable().optional(),
      outcome: z.enum(OUTCOME_KEYS).optional(),
      difficulty: z.number().int().min(1).max(5).nullable().optional(),
      topics: z.array(z.string().max(60)).max(30).optional(),
      questions: z.string().max(5000).nullable().optional(),
      performanceNotes: z.string().max(5000).nullable().optional(),
      feedback: z.string().max(5000).nullable().optional(),
      nextSteps: z.string().max(5000).nullable().optional(),
      ...RoundExtras,
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    run: async (agent, args) => {
      const { roundId, ...patch } = args as Record<string, unknown> & { roundId: string };
      const cur = await withUser(agent.userId, async (tx) => (await tx.execute<Record<string, unknown> & { application_id: string; company: string }>(sql`
        select r.application_id, a.company, r.round_type "roundType", r.title, r.outcome, r.difficulty, r.topics, r.questions,
          r.performance_notes "performanceNotes", r.feedback, r.next_steps "nextSteps",
          to_char(r.scheduled_at at time zone u.timezone, 'YYYY-MM-DD"T"HH24:MI') "scheduledAt"
        from interview_rounds r join applications a on a.id = r.application_id join users u on u.id = r.user_id
        where r.id = ${roundId}`)).rows[0]);
      if (!cur) throw new Error("No interview round with that id.");
      const fields = Object.keys(patch);
      if (!fields.length) throw new Error("Nothing to change.");
      const { application_id: appId, company, ...base } = cur;
      const merged = Object.fromEntries(Object.entries({ ...base, ...patch }).map(([k, v]) => [k, v ?? undefined]));
      await saveRoundFor(agent.userId, roundId, appId, merged);
      return { data: { updated: true, roundId, fields }, log: `Updated round at ${company}: ${fields.join(", ")}` };
    },
  },
  {
    name: "prepare_application",
    title: "Prepare to apply",
    description:
      "Everything for applying to one job in a single call: whether the user already applied (same link, or same role at that company), the tracked application and job description if it's already saved, the user's application details (profile, CTC, notice period, links), the resume to use (one made for this company, else their base resume), saved answers (best matches for the form questions you pass), and the user's contacts at that company (someone could refer them: suggest asking before applying). Use it before filling a form, then log_application after submitting.",
    scope: "read",
    input: z.object({
      company: z.string().min(1).max(200),
      title: optionalText(200, "Job title"),
      jobUrl: optionalText(2000, "Link to the job posting"),
      questions: z.array(z.string().min(2).max(500)).max(30).optional().describe("Questions on the form, to find saved answers for"),
    }),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (agent, args) => {
      const { company, title, jobUrl, questions } = args as { company: string; title?: string; jobUrl?: string; questions?: string[] };
      const url = cleanUrl(jobUrl);
      const [apps, o, resumes, people] = await Promise.all([
        listApplications(agent.userId), getProfileOverview(agent.userId), listResumes(agent.userId), listContacts(agent.userId, { company }),
      ]);
      const same = apps.filter((a) => (url && cleanUrl(a.jobUrl) === url) || (norm(a.company) === norm(company) && (!title || similarity(title, a.title) >= 0.6)));
      const tracked = same[0];
      const c = compact(company);
      const resume = resumes.find((r) => r.company && compact(r.company) === c)
        ?? resumes.find((r) => compact(r.name).endsWith(c))
        ?? resumes.find((r) => /base/i.test(r.name)) ?? resumes[0] ?? null;
      const p = o.profile;
      const answers = questions?.length
        ? questions.map((q) => {
            const best = p.answers.map((a) => ({ question: a.q, answer: a.a, score: Math.round(similarity(q, a.q) * 100) / 100 })).sort((x, y) => y.score - x.score)[0];
            return { asked: q, ...(best && best.score >= 0.5 ? { savedQuestion: best.question, answer: best.answer, score: best.score } : { answer: null, hint: "No saved answer fits. Ask the user, then save_answer." }) };
          })
        : p.answers.map((a) => ({ question: a.q, answer: a.a }));
      return {
        data: {
          alreadyApplied: same.some((a) => a.status !== "saved" && a.status !== "interested"),
          trackedApplications: same.slice(0, 5).map((a) => ({ id: a.id, title: a.title, status: a.status, statusLabel: statusLabel(a.status), dateApplied: a.dateApplied, jobUrl: a.jobUrl })),
          jobDescription: tracked?.description ?? null,
          candidate: {
            name: o.user.name, email: o.user.email, headline: p.headline, currentTitle: p.currentTitle, currentCompany: p.currentCompany,
            experienceYears: p.experienceYears, currentCtcLpa: p.currentCtcLpa, expectedCtcLpa: p.expectedCtcLpa, noticeDays: p.noticeDays,
            location: p.location, preferredLocations: p.preferredLocations, workModes: p.workModes, skills: p.skills,
            links: { linkedin: p.linkedinUrl, github: p.githubUrl, portfolio: p.portfolioUrl, resume: p.resumeUrl },
            applicationKit: kitFacts(p),
          },
          resume: resume ? { id: resume.id, name: resume.name, company: resume.company, madeForThisCompany: !!resume.company && compact(resume.company) === c, overleafUrl: resume.overleafUrl, hasPdf: !!resume.pdfSize } : null,
          savedAnswers: answers,
          ...(() => { const s = questionStatus(p); return s.missing.length ? { unansweredStandardQuestions: s.missing.length, unansweredHint: "Some common application questions have no answer yet (see get_candidate_profile.applicationQuestions). If this form asks one, ask the user, then save it." } : {}; })(),
          contactsAtCompany: people.map((x) => ({ id: x.id, name: x.name, role: x.role, relation: x.relation, referralStatus: x.referralStatus, email: x.email, linkedinUrl: x.linkedinUrl })),
          units: "CTC values are in LPA (lakh rupees per year). noticeDays 0 means an immediate joiner.",
        },
      };
    },
  },
  {
    name: "list_contacts",
    title: "List contacts",
    description: "The user's contacts: referrers, recruiters, hiring managers and peers, with where each referral ask stands (none, to_ask, asked, referred, declined), follow-up dates and notes.",
    scope: "read",
    input: z.object({
      company: optionalText(200, "Only people at this company"),
      referralStatus: z.enum(REFERRAL_STATUSES.map((r) => r.key) as [string, ...string[]]).optional(),
      search: optionalText(200, "Name, company or role contains"),
    }),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (agent, args) => {
      const rows = await listContacts(agent.userId, { company: args.company as string | undefined, referralStatus: args.referralStatus as string | undefined, q: args.search as string | undefined });
      return { data: { count: rows.length, contacts: rows } };
    },
  },
  {
    name: "save_contact",
    title: "Save a contact",
    description:
      "Adds a contact (no id) or updates one (with id; send only what changes), e.g. a recruiter who emailed, or a friend at Google to ask for a referral. referralStatus: none, to_ask, asked (stamps today as the ask date), referred, declined. nextFollowUp (YYYY-MM-DD) puts them in the user's inbox that day. 'note' adds a dated line to their notes. Only save people the user knows or who contacted them.",
    scope: "write",
    input: z.object({
      id: z.uuid().optional(),
      name: z.string().min(1).max(120).optional().describe("Required when adding"),
      company: z.string().max(200).nullable().optional(),
      role: z.string().max(200).nullable().optional(),
      relation: z.enum(CONTACT_RELATIONS.map((r) => r.key) as [string, ...string[]]).optional(),
      email: z.string().max(320).nullable().optional(),
      phone: z.string().max(40).nullable().optional(),
      linkedinUrl: z.string().max(2000).nullable().optional(),
      referralStatus: z.enum(REFERRAL_STATUSES.map((r) => r.key) as [string, ...string[]]).optional(),
      lastContacted: DAY.nullable().optional(),
      nextFollowUp: DAY.nullable().optional(),
      applicationId: z.uuid().nullable().optional().describe("The application this contact is about"),
      note: optionalText(1000, "Added to their notes with today's date"),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    run: async (agent, args) => {
      const { id, note, ...fields } = args as Record<string, unknown> & { id?: string; note?: string };
      if (!id && !fields.name) throw new Error("Give the contact's name to add them.");
      if (id && !(await getContact(agent.userId, id))) throw new Error("No contact with that id.");
      const saved = Object.keys(fields).length || !id ? await saveContact(agent.userId, id ?? null, fields) : id;
      if (note) await appendContactNote(agent.userId, saved, `[${new Date().toISOString().slice(0, 10)}, ${agent.name}] ${note}`);
      const c = await getContact(agent.userId, saved);
      return { data: { saved: true, contact: c }, log: `${id ? "Updated" : "Added"} contact ${c?.name ?? ""}` };
    },
  },
  {
    name: "list_referrals",
    title: "List referral asks",
    description:
      "Referrals per job: for each job, everyone asked, where each stands (asked, referred, declined, no_reply, thanked), the referral link if one came, and what to do now: apply with a referral link you got, thank the others once someone referred you, apply directly when no referral came in 5 days, nudge people who haven't replied in 3 days, or ask more people (aim for 2+ per job). Also opportunities: open applications where the user knows someone at the company but hasn't asked yet (warm leads first).",
    scope: "read",
    input: z.object({}),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (agent) => {
      const [{ today, jobs }, opportunities] = await Promise.all([listReferralJobs(agent.userId), referralOpportunities(agent.userId, 25)]);
      return { data: { today, jobs, opportunities } };
    },
  },
  {
    name: "ask_referral",
    title: "Ask for a referral",
    description:
      "Records referral asks for one job and returns the message to send each person (the user sends it on LinkedIn, WhatsApp or email; never send it yourself unless they ask). Give applicationId for a job already in the tracker, or company + role + jobRef (job id or link) for one not applied to yet. The message says 'I have already applied… could you refer me for this job?' when applied, and gives the job id and asks for a referral first when not. Ask 2+ people per job.",
    scope: "write",
    input: z.object({
      contactIds: z.array(z.uuid()).min(1).max(10).describe("From list_contacts"),
      applicationId: z.uuid().optional(),
      company: optionalText(200, "When not using applicationId"),
      role: optionalText(200, "Job title"),
      jobRef: optionalText(2000, "Job id or link"),
      channel: z.enum(["linkedin", "whatsapp", "email", "other"]).optional(),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    run: async (agent, args) => {
      const ids = await askReferral(agent.userId, args);
      const [{ jobs }, me] = await Promise.all([listReferralJobs(agent.userId), referralMe(agent.userId)]);
      const job = jobs.find((j) => j.referees.some((r) => ids.includes(r.referralId)));
      const messages = job ? job.referees.filter((r) => ids.includes(r.referralId)).map((r) => ({
        referralId: r.referralId, to: r.name, linkedinUrl: r.linkedinUrl, email: r.email, phone: r.phone,
        message: askMessage({ to: r.name, me, company: job.company, role: job.role, jobRef: job.jobRef, applied: job.applied }),
      })) : [];
      return { data: { asked: ids.length, skippedAlreadyAsked: (args.contactIds as string[]).length - ids.length, messages }, log: `Referral asks: ${ids.length} for ${job?.company ?? String(args.company ?? "")}` };
    },
  },
  {
    name: "update_referral",
    title: "Update a referral",
    description:
      "Records what happened with one ask (ids from list_referrals): 'referred' (they referred the user; pass referralLink from the company's referral email if there is one), 'declined', 'no_reply', or 'thanked'. When someone refers, list_referrals then shows thank-you messages for the others asked for that job; thank them and mark each 'thanked'. Returns the follow-up or thank-you message to send when relevant.",
    scope: "write",
    input: z.object({
      referralId: z.uuid(),
      status: z.enum(["asked", "referred", "declined", "no_reply", "thanked"]).optional(),
      referralLink: z.string().max(2000).nullable().optional(),
      notes: z.string().max(3000).nullable().optional(),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    run: async (agent, args) => {
      const { referralId, ...patch } = args as { referralId: string } & Record<string, unknown>;
      if (patch.status === "thanked") await markThanked(agent.userId, [referralId]);
      else await updateReferral(agent.userId, referralId, patch);
      const [{ jobs }, me] = await Promise.all([listReferralJobs(agent.userId), referralMe(agent.userId)]);
      const job = jobs.find((j) => j.referees.some((r) => r.referralId === referralId));
      const others = job?.referredBy ? job.referees.filter((r) => r.status === "asked" || r.status === "no_reply") : [];
      const thankYous = job ? others.map((r) => ({ referralId: r.referralId, to: r.name, message: thankMessage({ to: r.name, me, company: job.company, role: job.role }) })) : [];
      const self = job?.referees.find((r) => r.referralId === referralId);
      const nudge = job && self && patch.status === "no_reply" ? nudgeMessage({ to: self.name, me, company: job.company, role: job.role, jobRef: job.jobRef, applied: job.applied }) : undefined;
      return { data: { updated: true, job: job ? { company: job.company, role: job.role, applied: job.applied, todo: job.todo } : null, thankYous, ...(nudge ? { nudgeMessage: nudge } : {}) }, log: `Referral ${String(patch.status ?? "updated")}${job ? ` (${job.company})` : ""}` };
    },
  },
  {
    name: "apply_via_referral",
    title: "Log applying with a referral",
    description: "After the user applied through the referral link someone gave them: logs the application (or moves a saved one to Applied) with 'Referred by …' and the link, and ties every ask for that job to it.",
    scope: "write",
    input: z.object({ referralId: z.uuid().describe("The ask that was referred") }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    run: async (agent, args) => {
      const id = await applyViaReferral(agent.userId, String(args.referralId), agent.name);
      return { data: { applied: true, applicationId: id }, log: "Applied with a referral" };
    },
  },
  {
    name: "set_referral_message",
    title: "Set my referral message",
    description:
      "Sets the two paragraphs used in every referral ask: intro (who the user is, e.g. 'I am <name>, a master's graduate from NIT Allahabad with 4+ years of industry experience as a full-stack engineer…') and pitch (why they fit and that they're keen). Each ask adds 'Hi <first name>,' before and the job and the ask after. Returns both sample messages (already applied / not applied). Only use wording the user gave or approved.",
    scope: "write",
    input: z.object({ intro: optionalText(600, "First paragraph"), pitch: optionalText(600, "Second paragraph") }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    run: async (agent, args) => {
      await saveReferralMe(agent.userId, { intro: args.intro as string | undefined, pitch: args.pitch as string | undefined });
      const me = await referralMe(agent.userId);
      const sample = { to: "Aman Shroff", me, company: "Adobe", role: "Software Development Engineer 3", jobRef: "R173717" };
      return { data: { saved: true, intro: me.intro, pitch: me.pitch, whenApplied: askMessage({ ...sample, applied: true }), whenNotApplied: askMessage({ ...sample, applied: false }) }, log: "Updated referral message" };
    },
  },
  {
    name: "make_refer_link",
    title: "Make a 'Refer me' link for a group",
    description:
      "Creates a public 'Refer me' page listing the user's open applications and every company they target, where anyone (e.g. an alumni WhatsApp group) can offer to refer: pick their company and role, leave their name and contact. Returns the link, its banner image (LinkedIn's preview), a ready WhatsApp group message and a LinkedIn post. Offers show up on the Referrals page and in list_refer_offers. The user posts the message themselves unless they ask you to.",
    scope: "write",
    input: z.object({}),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    run: async (agent) => {
      const id = await createReferPage(agent.userId);
      const page = await readReferPage(id);
      const site = (process.env.APP_URL || "").replace(/\/+$/, "");
      const url = `${site}/r/${id}`;
      const me = await referralMe(agent.userId);
      const { jobs } = await listReferralJobs(agent.userId);
      const opps = await referralOpportunities(agent.userId, 60);
      const companies = page?.featured?.length ? page.featured : [...new Set([...opps.map((o) => o.company), ...jobs.map((j) => j.company)])];
      return { data: { url, banner: `${url}/opengraph-image`, groupMessage: groupMessage({ me, url, companies }), linkedinPost: linkedinPost({ me, url, companies }) }, log: "Made a Refer me link" };
    },
  },
  {
    name: "list_refer_offers",
    title: "List referral offers",
    description: "Offers people left on the user's 'Refer me' pages (name, company, contact, the job they picked, their note), newest first.",
    scope: "read",
    input: z.object({}),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (agent) => ({ data: { offers: await listReferOffers(agent.userId) } }),
  },
  {
    name: "save_answer",
    title: "Save an answer",
    description:
      "Adds a question and the user's answer to their saved answers (or replaces the answer if the same question is already saved), so it's ready for the next application. Only save answers the user gave or confirmed.",
    scope: "write",
    input: z.object({
      question: z.string().min(1).max(300).describe("A reusable wording of the question"),
      answer: z.string().max(2000),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    run: async (agent, args) => {
      const { question, answer } = args as { question: string; answer: string };
      const p = await getCandidateProfile(agent.userId);
      // An answer to one of the standard application questions is tagged with its key, so the
      // app counts it (and replaces the earlier answer to the same question).
      const std = standardQuestionFor(question, p.skills);
      let i = std ? p.answers.findIndex((a) => a.key === std.key) : -1;
      if (i < 0) i = p.answers.findIndex((a) => norm(a.q) === norm(question));
      const item: ProfileAnswer = { ...(std ? { key: std.key } : {}), q: question.trim(), a: answer.trim() };
      const next: ProfileAnswer[] = i >= 0 ? p.answers.map((a, j) => (j === i ? { ...item, q: a.q } : a)) : [...p.answers, item];
      if (next.length > MAX_ANSWERS) throw new Error(`The user already has ${MAX_ANSWERS} saved answers (the limit). Ask them which one to replace.`);
      await updateCandidateProfile(agent.userId, ProfilePatchSchema.parse({ answers: next }));
      return { data: { saved: true, replaced: i >= 0, totalSavedAnswers: next.length }, log: `${i >= 0 ? "Updated" : "Saved"} answer: ${question}` };
    },
  },
  {
    name: "update_profile",
    title: "Update my profile",
    description:
      "Changes profile fields such as expected CTC, notice period, location, skills or links. Send only the fields to change; null clears a field. Only use values the user gave or confirmed.",
    scope: "write",
    input: ProfileFields,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    run: async (agent, args) => {
      const patch = CandidateProfileSchema.omit({ answers: true }).partial().strict().parse(args);
      const fields = Object.keys(patch);
      if (!fields.length) throw new Error("Nothing to change.");
      await updateCandidateProfile(agent.userId, patch);
      return { data: { updated: true, fields }, log: `Updated profile: ${fields.join(", ")}` };
    },
  },
  {
    name: "log_activity",
    title: "Log job-search activity",
    description:
      "Records job-search work for the user's streak and heatmap, e.g. searched_jobs (with quantity = jobs reviewed), explored_portal, recruiter_outreach, followed_up, interview_prep.",
    scope: "write",
    input: z.object({
      type: z.enum(ACTIVITY_KEYS.filter((k) => k !== "applied") as [string, ...string[]]).describe("Applications are logged with log_application instead"),
      title: z.string().min(1).max(300).describe("What was done, e.g. 'Reviewed 40 Node.js roles on Naukri'"),
      quantity: z.number().int().min(1).max(500).optional(),
      durationMinutes: z.number().int().min(1).max(1440).optional().describe("How long it took, if the user said. Prep sessions of 15 minutes or more count toward their badge; never guess it"),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    run: async (agent, args) => {
      await logActivityFor(agent.userId, args);
      return { data: { logged: true }, log: `Logged activity: ${String(args.title)}` };
    },
  },
  {
    name: "log_profile_numbers",
    title: "Save LinkedIn and Naukri profile numbers",
    description:
      "Saves how often people find the user on LinkedIn and Naukri, which only those sites show, and returns what changed since the last time. When you are on the user's own LinkedIn or Naukri, read the numbers and save them, about once a week. LinkedIn: the Analytics section of their profile (profile viewers and post impressions are also beside the feed). Naukri: Profile performance on the home page. Check that the profile signed in is the user's, send only numbers you can see, and never estimate one. Analytics compares them with what the user did.",
    scope: "write",
    input: z.object({
      day: z.iso.date().describe("The day the numbers were read, YYYY-MM-DD. Saving a day again corrects it"),
      ...Object.fromEntries(COUNTS.map((c) => [c.key, z.number().int().min(0).max(100_000_000).optional().describe(`${c.platform}: ${c.label}. ${c.hint}`)])),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    run: async (agent, args) => {
      const locked = await lockedMessage(agent.userId, "analytics");
      if (locked) throw new Error(locked);
      const { day, ...values } = args;
      await saveCounts(agent.userId, day, values);
      const readings = await withUser(agent.userId, listCounts);
      const now = Object.fromEntries(COUNTED_SITES.map((site) => [
        site, visibilityOf(site, readings, { tasks: [], applied: [] }, String(day))!.view.rows.map(({ label, value, change }) => ({ label, value, change })),
      ]));
      const said = COUNTS.filter((c) => values[c.key] !== undefined).map((c) => `${c.platform} ${c.label.toLowerCase()} ${values[c.key]}`);
      return { data: { saved: true, day, now }, log: `Saved profile numbers: ${said.join(", ")}` };
    },
  },
  {
    name: "check_openings",
    title: "Job Finder: check watched companies for new jobs",
    description:
      "Runs the check in Job Finder (the page was called Openings before). Reads the career site of every company the user watches (their product-company target list, see watch_companies) and stores new software roles in India that fit their search. Also reads each job's description, so it can be scored. Returns how many new openings were found, and which sites didn't answer. One call reads for a minute or two: while left isn't 0, call again with since set to startedAt from the first call (wait a minute first if rest is true), until left is 0 or stops going down. If boards is 0, the user watches no companies yet: offer watch_companies. Then use list_openings.",
    scope: "write",
    input: z.object({ days: z.number().min(1).max(60).optional().describe("Only roles posted in the last N days (default 14)"), since: z.iso.datetime().optional().describe("startedAt from the first call, to finish that check") }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    run: async (agent, args) => {
      const r = await refreshOpenings(agent.userId, { days: (args.days as number | undefined) ?? 14, since: args.since ? new Date(args.since as string) : undefined });
      return { data: r, log: `Checked ${r.boards} company boards: ${r.new} new openings` };
    },
  },
  {
    name: "watch_companies",
    title: "Job Finder: see or change the companies watched",
    description:
      "Lists the companies check_openings can watch, by group, and which of them the user watches. Pass add and/or remove (company names from the list) to change that, only as the user asks. Companies with checked: false can't be read automatically; note says why and url is the page to open instead (often the company's software jobs in India from the last 7 days on LinkedIn).",
    scope: "write",
    input: z.object({
      add: z.array(z.string().min(1).max(200)).max(300).optional().describe("Company names to start watching"),
      remove: z.array(z.string().min(1).max(200)).max(300).optional().describe("Company names to stop watching"),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    run: async (agent, args) => {
      const { add = [], remove = [] } = args as { add?: string[]; remove?: string[] };
      const { unknown } = add.length || remove.length ? await changeWatchlist(agent.userId, { add, remove }) : { unknown: [] };
      const companies = await getWatchlist(agent.userId);
      return {
        data: { watching: companies.filter((c) => c.watched).length, ...(unknown.length ? { notOnTheList: unknown } : {}), companies },
        log: add.length || remove.length ? `Changed the watched companies: ${add.length - unknown.length} added, ${remove.length} removed` : "Read the watched companies",
      };
    },
  },
  {
    name: "list_openings",
    title: "Job Finder: list jobs at watched companies",
    description:
      "Lists the jobs in Job Finder (the page was called Openings before): roles found on the user's watched (product) companies' own career boards, the best ones to apply to first. Each has a match score (0-100: skills, tech stack, experience, seniority, location), advice (now = apply immediately, apply, read = open it first: only its title could be read, its years or skills couldn't be found, or it names only languages the user doesn't have, low, skip, done = already applied), the reason, what's missing and the resume to use. The score is an estimate of fit, not a chance of being shortlisted. status: new (not acted on yet), saved, applied, dismissed or all.",
    scope: "read",
    input: z.object({
      status: z.enum(["new", "saved", "applied", "dismissed", "all"]).optional().describe("Default new"),
      company: optionalText(200, "Only this company"),
      worthApplying: z.boolean().optional().describe("Only jobs advised 'now' or 'apply'"),
      postedWithinDays: z.number().int().min(0).max(60).optional().describe("Only jobs posted in the last N days; a job with no posting date counts from the day it was first found"),
      limit: z.number().min(1).max(200).optional(),
    }),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (agent, args) => {
      const { worthApplying, postedWithinDays: within, limit } = args as { worthApplying?: boolean; postedWithinDays?: number; limit?: number };
      const all = await listScoredOpenings(agent.userId, { status: (args.status as string | undefined) ?? "new", company: args.company as string | undefined, limit: 500 });
      const rows = all.filter((o) => (!worthApplying || o.advice === "now" || o.advice === "apply") && (within === undefined || (o.ageDays ?? Math.floor((Date.now() - o.firstSeenAt.getTime()) / 86400_000)) <= within));
      return { data: { count: rows.length, openings: rows.slice(0, limit ?? 50).map((o) => ({ id: o.id, company: o.company, title: o.title, location: o.location, url: o.url, posted: o.postedAt?.toISOString().slice(0, 10) ?? null, status: o.status, ...(o.dismissReason ? { dismissReason: o.dismissReason } : {}), applicationId: o.applicationId, ...scoreFor(o), ...(o.copies.length ? { alsoListedAt: o.copies } : {}) })) } };
    },
  },
  {
    name: "score_job",
    title: "Score a job",
    description:
      "Says whether a job found anywhere (LinkedIn, Naukri, a company site) is worth applying to, before filling its form: match score (0-100), advice, requirements the user doesn't meet, the resume that fits best, whether they already applied, including through another site, and how many open applications from the last 30 days they have at the company. Pass the full job description: without it only the title is judged. Saves nothing.",
    scope: "read",
    input: z.object({
      company: z.string().min(1).max(200),
      title: z.string().min(1).max(300),
      description: optionalText(30000, "The full job description, text or HTML"),
      location: optionalText(300, "City, or Remote"),
      jobUrl: optionalText(2000, "Link to the job posting"),
      postedOn: DAY.optional().describe("When it was posted, YYYY-MM-DD"),
    }),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (agent, args) => {
      const s = await scoreAnyJob(agent.userId, args as Parameters<typeof scoreAnyJob>[1]);
      return { data: { ...scoreFor(s), parts: s.parts.map((p) => ({ part: p.label, percent: p.value === null ? null : Math.round(p.value * 100), note: p.note })), matchedSkills: s.have, openApplicationsAtCompany: s.openAtCompany } };
    },
  },
  {
    name: "update_opening",
    title: "Job Finder: save, apply or dismiss a job",
    description:
      "Acts on a job from Job Finder (list_openings): 'saved' or 'applied' also creates the application in the tracker (applied = the user has submitted it), 'dismissed' hides it, 'new' undoes a dismissal. When the user says why they're dismissing it, pass reason; never guess one.",
    scope: "write",
    input: z.object({ id: z.uuid(), status: z.enum(["new", "saved", "applied", "dismissed"]), reason: z.enum(Object.keys(DISMISS_REASONS) as [DismissReason, ...DismissReason[]]).optional().describe("With dismissed: why, in the user's words matched to one of these") }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    run: async (agent, args) => {
      const r = await setOpeningStatus(agent.userId, String(args.id), args.status as "new" | "saved" | "applied" | "dismissed", { via: agent.name, reason: args.reason as DismissReason | undefined });
      return { data: r, log: `Opening marked ${String(args.status)}` };
    },
  },
  {
    name: "list_resumes",
    title: "List resumes",
    description: "Lists the user's resumes (one per target company, e.g. bipin_resume_4yrs_google) with company, role, Overleaf link, whether a PDF and LaTeX source are stored, and how many applications used each.",
    scope: "read",
    input: z.object({}),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (agent) => {
      const rows = await listResumes(agent.userId);
      return { data: { count: rows.length, resumes: rows.map((r) => ({ ...r, hasPdf: !!r.pdfSize, updatedAt: r.updatedAt.toISOString() })) } };
    },
  },
  {
    name: "get_resume",
    title: "Get a resume's LaTeX source",
    description: "Returns a resume's LaTeX source and Overleaf link, by id or name, so it can be adapted for another company. Use the base resume as the starting point for new company versions.",
    scope: "read",
    input: z.object({ id: z.uuid().optional(), name: optionalText(120, "Resume name, e.g. bipin_resume_4yrs_base") }),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (agent, args) => {
      const id = await findResume(agent.userId, { id: args.id as string | undefined, name: args.name as string | undefined });
      if (!id) throw new Error("No resume with that id or name.");
      const r = await getResumeSource(agent.userId, id);
      return { data: { id, ...r } };
    },
  },
  {
    name: "save_resume",
    title: "Save a company resume",
    description:
      "Creates or updates a resume by name (format bipin_resume_4yrs_{company}) with its PDF (base64, max ~3 MB), LaTeX source and Overleaf link, and optionally links it to the application it was sent with. Only tailor emphasis and ordering of true experience; never add skills or experience the user doesn't have.",
    scope: "write",
    input: z.object({
      name: z.string().min(1).max(120),
      company: optionalText(200, "Target company"),
      role: optionalText(200, "Target role"),
      focus: optionalText(500, "What this version emphasises"),
      overleafUrl: optionalText(500, "https://www.overleaf.com/project/..."),
      texSource: z.string().max(300000).optional(),
      pdfBase64: z.string().max(4_200_000).optional(),
      applicationId: z.uuid().optional().describe("Link this resume to an application"),
      reason: optionalText(1000, "What changed from the last version and why, in a sentence. Kept in the version history."),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    run: async (agent, args) => {
      const { pdfBase64, ...rest } = args as Record<string, unknown> & { pdfBase64?: string };
      const pdf = pdfBase64 ? Buffer.from(pdfBase64, "base64") : null;
      const id = await saveResume(agent.userId, rest as Parameters<typeof saveResume>[1], pdf, "agent");
      const unsupportedClaims = typeof rest.texSource === "string" ? await unbackedClaims(agent.userId, rest.texSource) : [];
      return { data: { saved: true, id, name: rest.name, hasPdf: !!pdf, ...(unsupportedClaims.length ? { unsupportedClaims, warning: "These aren't in the user's profile or base resume. Show them to the user now; if any is wrong, save a corrected version." } : {}) }, log: `Saved resume ${String(rest.name)}` };
    },
  },
  {
    name: "get_salary",
    title: "Get salary and negotiations",
    description:
      "Returns the user's current and expected CTC, every pay negotiation (what they asked, what was offered, the outcome), the benchmarks they saved, posted pay across their tracked jobs, and what those numbers show. All amounts are LPA. Use it before discussing pay with a recruiter or comparing offers.",
    scope: "read",
    input: z.object({}),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (agent) => {
      const d = await getSalary(agent.userId);
      return {
        data: {
          currentCtcLpa: d.current, expectedCtcLpa: d.expected, findings: salaryFindings(d), postedPay: postedPay(d.apps, d.expected),
          negotiations: negotiations(d).map((n) => ({
            applicationId: n.app.id, company: n.app.company, title: n.app.title, outcome: OUTCOME_LABEL[n.outcome],
            hikePercent: n.hike, offerMinusExpectedLpa: n.vsExpected, steps: n.talks.map(({ applicationId: _a, ...t }) => (void _a, t)),
          })),
          benchmarks: d.benchmarks,
        },
      };
    },
  },
  {
    name: "log_salary_talk",
    title: "Log a pay discussion or offer",
    description:
      "Records one step of a pay negotiation on an application: asked (the user named a figure), offered (the company did), accepted, declined, or note. Only record figures the user gave or that appear in a message from the company; never estimate one. It doesn't change the application's status: for a formal offer also call update_application with status offer.",
    scope: "write",
    input: z.object({
      applicationId: z.uuid().describe("From find_application or list_applications"),
      kind: z.enum(TALK_KEYS),
      day: z.iso.date().describe("The day it happened, YYYY-MM-DD"),
      ctc: lpa("Total CTC in LPA. Required for asked and offered"),
      fixed: lpa("The fixed part of that CTC, in LPA"),
      joining: lpa("One-time joining bonus in lakhs, not counted in ctc"),
      note: optionalText(2000, "Who said it, deadline to reply, anything else agreed"),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    run: async (agent, args) => {
      const { applicationId, ...v } = args as Record<string, unknown> & { applicationId: string };
      const id = await saveTalk(agent.userId, null, applicationId, v);
      return { data: { saved: true, id }, log: `Logged pay discussion: ${String(v.kind)}` };
    },
  },
  {
    name: "save_salary_benchmark",
    title: "Save a salary benchmark",
    description:
      "Saves what a role pays according to a source (AmbitionBox, Glassdoor, Levels.fyi, an employee), to compare with the user's expected CTC. Only save figures read from the source named, with its link; never estimate one. Give at least one of low, typical and high.",
    scope: "write",
    input: z.object({
      role: z.string().min(1).max(120),
      company: optionalText(120, "Leave out for a market-wide figure"),
      location: optionalText(120, "City or country the figure is for"),
      experience: optionalText(40, "e.g. 3-5 years"),
      low: lpa("Low end in LPA"), typical: lpa("Median or average in LPA"), high: lpa("High end in LPA"),
      source: z.string().min(1).max(120),
      sourceUrl: optionalText(2000, "Link to the page"),
      checkedOn: z.iso.date().describe("The day the source was read, YYYY-MM-DD"),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    run: async (agent, args) => {
      const id = await saveBenchmark(agent.userId, null, args);
      return { data: { saved: true, id }, log: `Saved salary benchmark: ${String(args.role)}${args.company ? ` at ${String(args.company)}` : ""}` };
    },
  },
  ...RESUME_TOOLS,
  ...LINKEDIN_TOOLS,
];

/** Tools this key may see and call. */
export const toolsFor = (agent: AgentAuth) => TOOLS.filter((t) => agent.scopes.includes(t.scope));

export function toolListing(agent: AgentAuth) {
  return toolsFor(agent).map((t) => {
    const { $schema: _s, ...schema } = z.toJSONSchema(t.input) as Record<string, unknown>;
    void _s;
    return { name: t.name, title: t.title, description: t.description, inputSchema: schema, annotations: { title: t.title, ...t.annotations } };
  });
}

/** Runs a tool call. Errors come back as a tool result the model can read, not a crash. */
export async function callTool(agent: AgentAuth, name: string, rawArgs: unknown) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) return null;
  const fail = (text: string) => ({ content: [{ type: "text", text }], isError: true });
  if (!agent.scopes.includes(tool.scope))
    return fail("This key is read-only. Create a read & write key in JobTracker > Settings > AI connections to make changes.");
  const parsed = tool.input.safeParse(rawArgs ?? {});
  if (!parsed.success) return fail(`Invalid arguments: ${z.prettifyError(parsed.error)}`);
  if (tool.scope === "write" && (await recentWrites(agent)) >= MAX_WRITES_PER_MINUTE)
    return fail("Too many changes in the last minute. Wait a moment and try again.");
  try {
    const { data, log } = await tool.run(agent, parsed.data as Record<string, unknown>);
    if (log) await logAgentEvent(agent, tool.name, log);
    return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }], structuredContent: data };
  } catch (err) {
    if (err instanceof z.ZodError) return fail(`Invalid values: ${z.prettifyError(err)}`);
    console.error(err);
    return fail(err instanceof Error && err.message.length < 300 ? err.message : "Something went wrong.");
  }
}
