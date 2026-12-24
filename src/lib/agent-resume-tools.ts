import "server-only";
import { z } from "zod";
import type { Tool } from "@/lib/agent-tools";
import { MAX_JOB_TEXT, checkResumeAgainstJob, compareVersions, materialFor, proposeEdits, resumeHistory, type ProposedEdit } from "@/lib/resume-lab";
import { findResume } from "@/lib/resumes";

// Connector tools for matching a resume to a job. An AI can propose wording but never change a resume
// with these: proposals are checked against the profile and base resume, then wait for the student.

const NAME = z.string().max(120).optional().describe("Resume name, e.g. bipin_resume_4yrs_google");

async function idOf(userId: string, name: string | undefined) {
  if (!name) return null;
  const id = await findResume(userId, { name });
  if (!id) throw new Error(`No resume called "${name}". Use list_resumes for the names.`);
  return id;
}

export const RESUME_TOOLS: Tool[] = [
  {
    name: "match_resume_to_job",
    title: "Match a resume to a job",
    description:
      "Compares a resume with a job description: which required skills it shows, only lists or lacks, which existing experience is most relevant, and edits JobTracker suggests. Leave resumeName out to have the best of the user's resumes picked. Also returns the resume's lines and the facts on record, which is everything suggest_resume_edits accepts as evidence. Never add a skill reported as missing.",
    scope: "read",
    input: z.object({
      resumeName: NAME,
      jobDescription: z.string().max(MAX_JOB_TEXT).optional().describe("The full text of the posting"),
      applicationId: z.uuid().optional().describe("Use the job description saved on this application instead"),
    }),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (agent, args) => {
      const { resumeName, jobDescription, applicationId } = args as { resumeName?: string; jobDescription?: string; applicationId?: string };
      const r = await checkResumeAgainstJob(agent.userId, { resumeId: await idOf(agent.userId, resumeName), jobText: jobDescription, applicationId });
      const { matches, must, nice, years, resume, tried, experience, advice, suggestions, pending } = r;
      return {
        data: {
          resume, comparedWith: tried, mustHaves: must, niceToHaves: nice, years,
          skills: matches.map((m) => ({ skill: m.skill, required: m.must, state: m.state, where: m.where, asked: m.asked })),
          states: "shown: in a job or project line; listed: only in the skills list or summary; covered: follows from another skill; elsewhere: on record but not in this resume; alternative: the job accepts another one the user has; missing: not on record, so never add it",
          relevantExperience: experience, advice,
          suggestedByJobTracker: suggestions.map((s) => ({ title: s.title, where: s.where, before: s.before, after: s.after, reason: s.reason })),
          alreadyWaiting: pending.map((p) => ({ before: p.before, after: p.after })),
          ...(await materialFor(agent.userId, resume.id)),
        },
      };
    },
  },
  {
    name: "suggest_resume_edits",
    title: "Suggest resume edits",
    description:
      "Proposes new wording for lines of a resume. Nothing changes until the user approves it on JobTracker's Resumes page. Each edit is checked: every number, skill, name and claim (led, owned, production, improved...) in the new text must be in the line it replaces or in evidence quoted word for word from the facts match_resume_to_job returns, and a line about one job can't use evidence from another. Edits that fail come back with the reason; fix them by staying closer to the facts, never by inventing evidence. If a stronger line needs a fact that isn't on record, ask the user for it.",
    scope: "write",
    input: z.object({
      resumeName: z.string().min(1).max(120),
      applicationId: z.uuid().optional().describe("The application this is for"),
      edits: z.array(z.object({
        before: z.string().min(1).max(3000).describe("The line as it is now, copied exactly from lines[].text"),
        after: z.string().min(1).max(3000).describe("The new text, plain. **Two stars** make words bold."),
        reason: z.string().min(1).max(1000).describe("Why this suits the job, in a sentence the user will read"),
        evidence: z.array(z.string().min(1).max(3000)).max(8).default([]).describe("Exact quotes from facts[].text that support anything not in the old line"),
      })).min(1).max(20),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    run: async (agent, args) => {
      const { resumeName, edits, applicationId } = args as { resumeName: string; edits: ProposedEdit[]; applicationId?: string };
      const r = await proposeEdits(agent.userId, (await idOf(agent.userId, resumeName))!, edits, agent.name, applicationId);
      const saved = r.results.filter((x) => x.saved).length;
      return {
        data: { ...r, saved, refused: r.results.length - saved, next: saved ? "Ask the user to review them on the Resumes page. newWords lists wording that wasn't in the evidence; mention any that could change the meaning." : "Nothing was saved." },
        ...(saved ? { log: `Suggested ${saved} ${saved === 1 ? "edit" : "edits"} to ${resumeName}` } : {}),
      };
    },
  },
  {
    name: "resume_versions",
    title: "Resume versions and changes",
    description: "The version history of a resume: when and why each version was made, how many applications it was sent with and how many got a callback. Give `from` (and `to`) to see exactly which lines changed between two versions, and why.",
    scope: "read",
    input: z.object({ resumeName: z.string().min(1).max(120), from: z.number().int().min(1).optional(), to: z.number().int().min(1).optional().describe("The newest version when left out") }),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (agent, args) => {
      const { resumeName, from, to } = args as { resumeName: string; from?: number; to?: number };
      const id = (await idOf(agent.userId, resumeName))!;
      const h = await resumeHistory(agent.userId, id);
      const d = from ? await compareVersions(agent.userId, { resumeId: id, number: from }, { resumeId: id, number: to }) : null;
      return {
        data: {
          resume: resumeName, versions: h?.versions ?? [],
          ...(d ? { changes: { from: d.from.number, to: d.to.number, counts: d.counts, layoutOnly: d.layoutOnly, lines: d.groups.flatMap((g) => g.rows.filter((r) => r.op !== "same").map((r) => ({ about: g.entry ?? r.label ?? g.section, change: r.op, before: r.before, after: r.after, what: r.what, why: r.why.map((w) => w.reason), notOnRecord: r.unbacked }))) } } : {}),
        },
      };
    },
  },
];
