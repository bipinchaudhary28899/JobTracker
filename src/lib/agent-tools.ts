import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { withUser } from "@/db";
import { applications, portals } from "@/db/schema";
import { logAgentEvent, recentWrites, type AgentAuth, type Scope } from "@/lib/agent-auth";
import { CandidateProfileSchema, ProfilePatchSchema, kitFacts, type ProfileAnswer } from "@/lib/candidate-profile";
import { ACTIVITY_KEYS, STATUS_KEYS, STATUSES } from "@/lib/constants";
import { getApplicationDetail, listApplications } from "@/lib/data";
import { applicationPortalName, matchPortal } from "@/lib/import-map";
import { logActivityFor, saveApplicationFor, setApplicationStatusFor } from "@/lib/mutations";
import { linkOpeningToApplication, listOpenings, refreshOpenings, setOpeningStatus } from "@/lib/openings";
import { getCandidateProfile, getProfileOverview, updateCandidateProfile } from "@/lib/profile";
import { findResume, getResumeSource, listResumes, saveResume } from "@/lib/resumes";

// The tools the JobTracker MCP connector offers. Input schemas are plain (no transforms) so
// they convert to JSON Schema for the client; the existing validators then check the values
// exactly as they do for the app. There are no delete tools, no key management and nothing
// that reads saved portal passwords, whatever scopes a key has.

type ToolResult = { data: Record<string, unknown>; log?: string };
type Tool = {
  name: string;
  title: string;
  description: string;
  scope: Scope;
  input: z.ZodObject;
  annotations: { readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint?: boolean };
  run: (agent: AgentAuth, args: Record<string, unknown>) => Promise<ToolResult>;
};

const MAX_WRITES_PER_MINUTE = 30;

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
async function portalFor(userId: string, platform: string | undefined, company: string) {
  if (!platform?.trim()) return null;
  const name = applicationPortalName(platform, company).slice(0, 120);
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
      techStack: z.array(z.string().max(40)).max(30).optional(),
      status: z.enum(STATUS_KEYS).optional().describe("Default 'applied'"),
      dateApplied: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("YYYY-MM-DD, default today"),
      notes: optionalText(4000, "Anything worth remembering: answers given, expected CTC asked, contacts"),
      allowDuplicate: z.boolean().optional(),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    run: async (agent, args) => {
      const { allowDuplicate, platform, ...v } = args as Record<string, unknown> & { allowDuplicate?: boolean; platform?: string };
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
      const portalId = await portalFor(agent.userId, platform, company);
      const id = await saveApplicationFor(agent.userId, null, { status: "applied", ...v, ...(portalId ? { portalId } : {}) }, { via: agent.name });
      const st = (v.status as string | undefined) ?? "applied";
      if (st === "applied" || st === "saved") await linkOpeningToApplication(agent.userId, v.jobUrl as string | undefined, id, st);
      return { data: { logged: true, id }, log: `Logged application: ${title} at ${company}` };
    },
  },
  {
    name: "update_application",
    title: "Update an application",
    description:
      "Moves an application to a new status (e.g. resume_viewed, recruiter_contacted, online_assessment, interview_scheduled, rejected, offer), adds a dated note, or sets the next follow-up date. Nothing is deleted.",
    scope: "write",
    input: z.object({
      id: z.uuid().describe("Application id (find it with list_applications or check_already_applied)"),
      status: z.enum(STATUS_KEYS).optional(),
      note: optionalText(2000, "Added to the application's notes with today's date"),
      nextFollowUp: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().describe("YYYY-MM-DD, or null to clear"),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    run: async (agent, args) => {
      const { id, status, note, nextFollowUp } = args as { id: string; status?: string; note?: string; nextFollowUp?: string | null };
      if (!status && !note && nextFollowUp === undefined) throw new Error("Nothing to change: give status, note or nextFollowUp.");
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
      const changes = [status && status !== app.status ? `${statusLabel(app.status)} → ${statusLabel(status)}` : null, note ? "note added" : null, nextFollowUp !== undefined ? `follow-up ${nextFollowUp ?? "cleared"}` : null].filter(Boolean);
      return { data: { updated: true, id, changes }, log: `Updated ${app.title} at ${app.company}: ${changes.join(", ")}` };
    },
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
      const i = p.answers.findIndex((a) => norm(a.q) === norm(question));
      const next: ProfileAnswer[] = i >= 0 ? p.answers.map((a, j) => (j === i ? { q: a.q, a: answer.trim() } : a)) : [...p.answers, { q: question.trim(), a: answer.trim() }];
      if (next.length > 50) throw new Error("The user already has 50 saved answers (the limit). Ask them which one to replace.");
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
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    run: async (agent, args) => {
      await logActivityFor(agent.userId, args);
      return { data: { logged: true }, log: `Logged activity: ${String(args.title)}` };
    },
  },
  {
    name: "check_openings",
    title: "Check watched companies for new openings",
    description:
      "Checks the job boards of every company the user watches (career portals with a job feed; their product-company target list) and stores new software roles in India that fit their search. Returns how many new openings were found. Then use list_openings.",
    scope: "write",
    input: z.object({ days: z.number().min(1).max(60).optional().describe("Only roles posted in the last N days (default 14)") }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    run: async (agent, args) => {
      const r = await refreshOpenings(agent.userId, { days: (args.days as number | undefined) ?? 14 });
      return { data: r, log: `Checked ${r.boards} company boards: ${r.new} new openings` };
    },
  },
  {
    name: "list_openings",
    title: "List openings at watched companies",
    description:
      "Lists roles found on the user's watched (product) companies' own career boards, newest first. status: new (not acted on yet), saved, applied, dismissed or all.",
    scope: "read",
    input: z.object({
      status: z.enum(["new", "saved", "applied", "dismissed", "all"]).optional().describe("Default new"),
      company: optionalText(200, "Only this company"),
      limit: z.number().min(1).max(200).optional(),
    }),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (agent, args) => {
      const rows = await listOpenings(agent.userId, { status: (args.status as string | undefined) ?? "new", company: args.company as string | undefined, limit: (args.limit as number | undefined) ?? 50 });
      return { data: { count: rows.length, openings: rows.map((o) => ({ id: o.id, company: o.company, title: o.title, location: o.location, url: o.url, posted: o.postedAt?.toISOString().slice(0, 10) ?? null, status: o.status, applicationId: o.applicationId })) } };
    },
  },
  {
    name: "update_opening",
    title: "Save, apply or dismiss an opening",
    description:
      "Acts on an opening from list_openings: 'saved' or 'applied' also creates the application in the tracker (applied = the user has submitted it), 'dismissed' hides it, 'new' undoes a dismissal.",
    scope: "write",
    input: z.object({ id: z.uuid(), status: z.enum(["new", "saved", "applied", "dismissed"]) }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    run: async (agent, args) => {
      const r = await setOpeningStatus(agent.userId, String(args.id), args.status as "new" | "saved" | "applied" | "dismissed", agent.name);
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
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    run: async (agent, args) => {
      const { pdfBase64, ...rest } = args as Record<string, unknown> & { pdfBase64?: string };
      const pdf = pdfBase64 ? Buffer.from(pdfBase64, "base64") : null;
      const id = await saveResume(agent.userId, rest as Parameters<typeof saveResume>[1], pdf);
      return { data: { saved: true, id, name: rest.name, hasPdf: !!pdf }, log: `Saved resume ${String(rest.name)}` };
    },
  },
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
