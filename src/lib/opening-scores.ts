import "server-only";
import { inArray, sql } from "drizzle-orm";
import { withUser } from "@/db";
import { openings } from "@/db/schema";
import { questionChecklist } from "@/lib/application-questions";
import { EMPTY_PROFILE, type CandidateProfile } from "@/lib/candidate-profile";
import { STATUSES } from "@/lib/constants";
import type { Advice } from "@/lib/job-advice";
import {
  byBest, companyKey, FACTS_VERSION, htmlToText, prioritise, rankJobs, readJob, sameJob, scoreJob, skillsInResume,
  type JobFacts, type Listing, type Match, type Me, type ResumeText,
} from "@/lib/job-match";
import { listOpenings } from "@/lib/openings";

// Scores openings for one student: loads what src/lib/job-match.ts compares (profile, resumes,
// applications, contacts) and returns openings in the order worth acting on.

type App = { id: string; company: string; title: string; location: string | null; url: string | null; status: string; applied: string | null; platform: string | null };
type Context = { me: Me; resumes: ResumeText[]; apps: App[]; contacts: Map<string, number>; priority: Map<string, number>; /** Fingerprints of openings already applied to, with their city. */ sent: Map<string, string | null> };

const yes = (v: string | null | undefined) => (v ? /^\s*(?:yes|y|open|true)\b/i.test(v) ? true : /^\s*(?:no|n|none|not|0|false)\b/i.test(v) ? false : null : null);

async function loadContext(userId: string): Promise<Context> {
  return withUser(userId, async (tx) => {
    const [p] = (await tx.execute<{ years: number | null; notice: number | null; location: string | null; preferred: string[]; modes: string[]; skills: string[]; answers: CandidateProfile["answers"] }>(sql`
      select experience_years::float as years, notice_days as notice, location, preferred_locations as preferred, work_modes as modes, skills, answers
      from candidate_profiles where user_id = app_user_id()`)).rows;
    // Most company resumes share a handful of texts, so each text is read once.
    const texts = (await tx.execute<{ tex: string; names: string[]; companies: (string | null)[] }>(sql`
      select min(f.tex_source) as tex, array_agg(v.name order by v.updated_at desc) as names, array_agg(v.company order by v.updated_at desc) as companies
      from resume_files f join resume_versions v on v.id = f.resume_version_id
      where f.tex_source is not null and f.tex_source <> '' group by md5(f.tex_source)`)).rows;
    const apps = (await tx.execute<App>(sql`
      select a.id, a.company, a.title, a.location, a.job_url as url, a.status, a.date_applied::text as applied, p.name as platform
      from applications a left join portals p on p.id = a.portal_id`)).rows;
    const people = (await tx.execute<{ company: string }>(sql`select company from contacts where company is not null and referral_status <> 'declined'`)).rows;
    const ranked = (await tx.execute<{ name: string; priority: number }>(sql`select name, priority from portals where priority is not null`)).rows;

    const sent = (await tx.execute<{ print: string; location: string | null }>(sql`
      select facts->>'print' as print, location from openings where status = 'applied' and facts->>'print' is not null`)).rows;

    const profile: CandidateProfile = { ...EMPTY_PROFILE, skills: p?.skills ?? [], answers: p?.answers ?? [] };
    const saved = new Map(questionChecklist(profile).items.map((i) => [i.key, i.value]));
    const contacts = new Map<string, number>();
    for (const c of people) contacts.set(companyKey(c.company), (contacts.get(companyKey(c.company)) ?? 0) + 1);
    return {
      me: {
        skills: profile.skills, years: p?.years ?? null, location: p?.location ?? null, preferred: p?.preferred ?? [], workModes: p?.modes ?? [], noticeDays: p?.notice ?? null,
        relocate: yes(saved.get("relocate")), contract: yes(saved.get("contract")), bond: yes(saved.get("bond")), shift: yes(saved.get("shift")),
        manages: yes(saved.get("people_management")), qualification: saved.get("qualification") ?? null,
      },
      resumes: texts.map((t) => ({ names: t.names, companies: t.companies, skills: skillsInResume(t.tex) })),
      apps, contacts, priority: new Map(ranked.map((r) => [companyKey(r.name), r.priority])), sent: new Map(sent.map((s) => [s.print, s.location])),
    };
  });
}

const STAGE = new Map<string, string>(STATUSES.map((s) => [s.key, s.stage]));
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

export type Scored = Match & { advice: Advice; priority: number; why: string; openAtCompany: number; copies: { location: string | null; url: string }[] };

/** One job's score and advice. `own` is the application this opening became, which isn't a duplicate of it. */
function assess(ctx: Context, job: Listing & { ageDays: number | null; seenDays?: number }, facts: JobFacts, own: string | null = null): Scored {
  const m = scoreJob(job, facts, ctx.me, ctx.resumes);
  const k = companyKey(job.company);
  let applied: { certain: boolean; where: string } | null = null;
  let openAtCompany = 0;
  if (!own && facts.print && ctx.sent.has(facts.print)) applied = { certain: true, where: `You applied to the same job${ctx.sent.get(facts.print) ? ` in ${ctx.sent.get(facts.print)}` : ""}` };
  for (const a of ctx.apps) {
    if (a.id === own || STAGE.get(a.status) === "pre" || companyKey(a.company) !== k) continue;
    if (STAGE.get(a.status) !== "closed") openAtCompany++;
    const same = sameJob({ ...job, print: null }, a);
    if (!same || applied?.certain) continue;
    const when = `${a.applied ? ` on ${day(a.applied)}` : ""}${a.platform ? `, via ${a.platform}` : ""}`;
    applied = same === "same" ? { certain: true, where: `You applied${when}` } : { certain: false, where: `You applied to a ${a.title} role here${when}` };
  }
  const p = prioritise(m, { ageDays: job.ageDays, seenDays: job.seenDays, companyPriority: ctx.priority.get(k) ?? null, contacts: ctx.contacts.get(k) ?? 0, openAtCompany, applied });
  return { ...m, ...p, openAtCompany, copies: [] };
}

const age = (d: Date | null, now: number) => (d ? Math.max(0, Math.floor((now - d.getTime()) / 86400_000)) : null);

export async function listScoredOpenings(userId: string, opts: { status?: string; company?: string; limit?: number } = {}) {
  const [rows, ctx] = await Promise.all([listOpenings(userId, { status: opts.status, company: opts.company, limit: 500 }), loadContext(userId)]);
  // Facts read by an older version of the rules are worked out again from the saved description.
  const old = rows.filter((r) => r.facts && r.facts.v !== FACTS_VERSION).map((r) => r.id);
  const fresh = new Map<string, JobFacts>();
  if (old.length) {
    await withUser(userId, async (tx) => {
      for (const o of await tx.select({ id: openings.id, title: openings.title, description: openings.description }).from(openings).where(inArray(openings.id, old)))
        fresh.set(o.id, readJob(o.title, o.description));
      const values = [...fresh].map(([id, f]) => sql`(${id}::uuid, ${JSON.stringify(f)}::jsonb)`);
      if (values.length) await tx.execute(sql`update openings o set facts = v.f from (values ${sql.join(values, sql`, `)}) v(id, f) where o.id = v.id`);
    });
  }
  const now = Date.now();
  const scored = rows.map((o) => {
    const facts = fresh.get(o.id) ?? o.facts ?? readJob(o.title, null);
    const ageDays = age(o.postedAt, now);
    return { ...o, facts, ageDays, ...assess(ctx, { company: o.company, title: o.title, location: o.location, url: o.url, ageDays, seenDays: age(o.firstSeenAt, now) ?? 0 }, facts, o.applicationId) };
  });

  // One entry per job: the same role listed again (another city, another link) is folded into the best one.
  const kept: typeof scored = [];
  const byCompany = new Map<string, typeof scored>();
  for (const o of scored.sort(byBest)) {
    const k = companyKey(o.company);
    const group = byCompany.get(k) ?? [];
    const first = group.find((g) => g.status === o.status && sameJob({ ...g, print: g.facts.print }, { ...o, print: o.facts.print }) === "same");
    if (first) { first.copies.push({ location: o.location, url: o.url }); continue; }
    byCompany.set(k, [...group, o]);
    kept.push(o);
  }
  return rankJobs(kept).slice(0, opts.limit ?? 300);
}

/** Scores a job from anywhere (LinkedIn, Naukri, a referral) without saving it. */
export async function scoreAnyJob(userId: string, job: { company: string; title: string; location?: string; jobUrl?: string; description?: string; postedOn?: string }) {
  const ctx = await loadContext(userId);
  const facts = readJob(job.title, job.description ? htmlToText(job.description) : null);
  return { facts, ...assess(ctx, { company: job.company, title: job.title, location: job.location ?? null, url: job.jobUrl ?? null, ageDays: job.postedOn ? age(new Date(`${job.postedOn}T00:00:00Z`), Date.now()) : null }, facts) };
}
