import "server-only";
import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { db, withUser, type Tx } from "@/db";
import { saveApplicationFor, setApplicationStatusFor } from "@/lib/mutations";
import { getCandidateProfile, getProfileOverview } from "@/lib/profile";
import {
  type MessageMe, REFERRAL_RULES, type Referee, type ReferralChannel, type ReferralJob, type ReferralOpportunity,
  type ReferralStatus, type ReferralTodo, firstNameOf,
} from "@/lib/referral-types";

// Referrals per job (migration 018). See referral-types.ts for the messages and timing rules.

const OPEN = ["interested", "saved", "applied", "resume_viewed", "recruiter_contacted", "online_assessment", "interview_scheduled", "interview_completed"];
const PRE_APPLY = ["interested", "saved"];
const list = (items: readonly string[]) => sql.join(items.map((i) => sql`${i}`), sql`, `);
const dayDiff = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / 86_400_000);
const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const companyKey = (s: string | null | undefined) => norm(s).split(" ")[0] ?? "";

// ---------------------------------------------------------------- your intro

/** The two paragraphs' building blocks: your saved intro and pitch, or ones made from your profile. */
export async function referralMe(userId: string): Promise<MessageMe & { custom: boolean }> {
  const [o, row] = await Promise.all([
    getProfileOverview(userId),
    withUser(userId, async (tx) => (await tx.execute<{ intro: string | null; pitch: string | null }>(sql`
      select referral_intro intro, referral_pitch pitch from users where id = app_user_id()`)).rows[0]),
  ]);
  const p = o.profile;
  const exp = p.experienceYears ? `${Math.floor(p.experienceYears)}+ years of industry experience` : "industry experience";
  const now = p.currentTitle ? `, currently working as a ${p.currentTitle}${p.currentCompany ? ` at ${p.currentCompany}` : ""}` : "";
  const skills = p.skills.slice(0, 4).join(", ");
  const intro = row?.intro?.trim() || `I'm ${o.user.name}, a software engineer with ${exp}${now}${skills ? `, working mostly with ${skills}` : ""}.`;
  const pitch = row?.pitch?.trim() || "I feel my experience would be a good fit for the team, and I'm eager to move forward with this role.";
  return { name: o.user.name, intro, pitch, custom: !!(row?.intro || row?.pitch) };
}

export async function saveReferralMe(userId: string, v: { intro?: string | null; pitch?: string | null }) {
  const intro = v.intro === undefined ? undefined : (v.intro ?? "").trim().slice(0, 600) || null;
  const pitch = v.pitch === undefined ? undefined : (v.pitch ?? "").trim().slice(0, 600) || null;
  await withUser(userId, (tx) => tx.execute(sql`
    update users set
      referral_intro = ${intro === undefined ? sql`referral_intro` : sql`${intro}`},
      referral_pitch = ${pitch === undefined ? sql`referral_pitch` : sql`${pitch}`}
    where id = app_user_id()`));
}

// ---------------------------------------------------------------- reading

type Row = {
  id: string; contact_id: string; application_id: string | null; company: string; role: string | null; job_ref: string | null;
  applied_when_asked: boolean; status: ReferralStatus; channel: ReferralChannel; referral_link: string | null;
  asked_on: string; responded_on: string | null; thanked_on: string | null; notes: string | null;
  name: string; contact_company: string | null; linkedin_url: string | null; email: string | null; phone: string | null;
  app_status: string | null; app_title: string | null; app_company: string | null; app_url: string | null;
};

const jobKey = (r: { application_id: string | null; company: string; job_ref: string | null; role: string | null }) =>
  r.application_id ?? `${norm(r.company)}|${norm(r.job_ref) || norm(r.role)}`;

/** Every job with referral asks, newest activity first, each with what needs doing now. */
export async function listReferralJobs(userId: string): Promise<{ today: string; jobs: ReferralJob[] }> {
  return withUser(userId, referralJobsTx);
}

/** Same, inside an open transaction (the reminders inbox uses it). */
export async function referralJobsTx(tx: Tx): Promise<{ today: string; jobs: ReferralJob[] }> {
  {
    const [{ today }] = (await tx.execute<{ today: string }>(sql`
      select to_char((now() at time zone timezone)::date, 'YYYY-MM-DD') today from users where id = app_user_id()`)).rows;
    const rows = (await tx.execute<Row>(sql`
      select r.id, r.contact_id, r.application_id, r.company, r.role, r.job_ref, r.applied_when_asked, r.status, r.channel,
        r.referral_link, to_char(r.asked_on, 'YYYY-MM-DD') asked_on, to_char(r.responded_on, 'YYYY-MM-DD') responded_on,
        to_char(r.thanked_on, 'YYYY-MM-DD') thanked_on, r.notes,
        c.name, c.company contact_company, c.linkedin_url, c.email, c.phone,
        a.status app_status, a.title app_title, a.company app_company, a.job_url app_url
      from referrals r join contacts c on c.id = r.contact_id left join applications a on a.id = r.application_id
      order by r.asked_on desc, r.created_at desc limit 1000`)).rows;
    const byJob = new Map<string, Row[]>();
    for (const r of rows) byJob.set(jobKey(r), [...(byJob.get(jobKey(r)) ?? []), r]);
    const jobs: ReferralJob[] = [...byJob.entries()].map(([key, rs]) => {
      const first = rs[0];
      const referees: Referee[] = rs.map((r) => ({
        referralId: r.id, contactId: r.contact_id, name: r.name, firstName: firstNameOf(r.name), contactCompany: r.contact_company,
        linkedinUrl: r.linkedin_url, email: r.email, phone: r.phone, status: r.status, channel: r.channel,
        appliedWhenAsked: r.applied_when_asked, referralLink: r.referral_link, askedOn: r.asked_on,
        respondedOn: r.responded_on, thankedOn: r.thanked_on, notes: r.notes,
      }));
      const applied = !!first.app_status && !PRE_APPLY.includes(first.app_status);
      const referredBy = referees.filter((x) => x.status === "referred").sort((x, y) => (x.respondedOn ?? "").localeCompare(y.respondedOn ?? ""))[0] ?? null;
      const waiting = referees.filter((x) => x.status === "asked" || x.status === "no_reply");
      const todo: ReferralTodo[] = [];
      if (referredBy) {
        if (!applied) todo.push({ kind: "apply_via_link", referralId: referredBy.referralId, text: `${referredBy.firstName} referred you. Apply now${referredBy.referralLink ? " with the referral link" : ""}.` });
        if (waiting.length) todo.push({ kind: "thank", referralIds: waiting.map((x) => x.referralId), text: `Thank ${waiting.map((x) => x.firstName).join(", ")}: you already have a referral for this job.` });
      } else if (waiting.length || !referees.length) {
        const oldest = waiting.reduce((m, x) => (x.askedOn < m ? x.askedOn : m), today);
        const days = dayDiff(today, oldest);
        if (!applied && waiting.length && days >= REFERRAL_RULES.applyAnywayAfterDays)
          todo.push({ kind: "apply_anyway", text: `No referral after ${days} days. Apply directly now; a late referral is no use if the role fills.` });
        const slow = waiting.filter((x) => dayDiff(today, x.askedOn) >= REFERRAL_RULES.slowAfterDays && x.status === "asked");
        if (slow.length) todo.push({ kind: "nudge", referralIds: slow.map((x) => x.referralId), text: `No reply from ${slow.map((x) => x.firstName).join(", ")} in ${REFERRAL_RULES.slowAfterDays}+ days. Nudge them, or ask someone else.` });
        const active = referees.filter((x) => x.status === "asked").length;
        if (active < REFERRAL_RULES.minReferees)
          todo.push({ kind: "ask_more", text: `Only ${active} ${active === 1 ? "person" : "people"} asked. Ask ${REFERRAL_RULES.minReferees - active} more so one slow reply doesn't hold this up.` });
      }
      return {
        key, company: first.app_company ?? first.company, role: first.app_title ?? first.role, jobRef: first.job_ref ?? first.app_url,
        applicationId: first.application_id, applicationStatus: first.app_status, applied, referees, referredBy, todo,
      };
    });
    const weight = (j: ReferralJob) => (j.todo[0] ? ["apply_via_link", "thank", "apply_anyway", "nudge", "ask_more"].indexOf(j.todo[0].kind) : 9);
    jobs.sort((a, b) => weight(a) - weight(b) || (b.referees[0]?.askedOn ?? "").localeCompare(a.referees[0]?.askedOn ?? ""));
    return { today, jobs };
  }
}

/**
 * Open applications at companies where you know someone and haven't asked anyone for that job yet,
 * best first (fewer days since applying, warm contacts).
 */
export async function referralOpportunities(userId: string, limit = 40): Promise<ReferralOpportunity[]> {
  return withUser(userId, async (tx) => {
    const apps = (await tx.execute<{ id: string; company: string; title: string; status: string; job_url: string | null }>(sql`
      select a.id, a.company, a.title, a.status, a.job_url from applications a
      where a.status in (${list(OPEN)}) and not exists (select 1 from referrals r where r.application_id = a.id)
      order by coalesce(a.date_applied, a.created_at::date) desc limit 400`)).rows;
    const people = (await tx.execute<{ id: string; name: string; company: string | null; role: string | null; notes: string | null; relation: string; referral_status: string }>(sql`
      select id, name, company, role, notes, relation, referral_status from contacts
      where company is not null and referral_status <> 'declined'`)).rows;
    const byCompany = new Map<string, typeof people>();
    for (const p of people) byCompany.set(companyKey(p.company), [...(byCompany.get(companyKey(p.company)) ?? []), p]);
    const out: ReferralOpportunity[] = [];
    for (const a of apps) {
      const ps = byCompany.get(companyKey(a.company));
      if (!ps?.length) continue;
      const ranked = ps
        .map((p) => ({ contactId: p.id, name: p.name, role: p.role, warm: /warm lead|mnnit|nit allahabad|ex-sap|sap labs/i.test(`${p.notes} ${p.role}`), recruiter: p.relation === "recruiter" }))
        .sort((x, y) => Number(y.warm) - Number(x.warm) || Number(x.recruiter) - Number(y.recruiter));
      out.push({ applicationId: a.id, company: a.company, role: a.title, status: a.status, jobUrl: a.job_url, people: ranked.slice(0, 6).map(({ recruiter: _r, ...x }) => (void _r, x)) });
      if (out.length >= limit) break;
    }
    return out;
  });
}

// ---------------------------------------------------------------- writing

export const AskSchema = z.object({
  contactIds: z.array(z.uuid()).min(1, "Pick at least one person.").max(10),
  applicationId: z.uuid().nullable().optional(),
  company: z.string().trim().max(200).optional(),
  role: z.string().trim().max(200).optional(),
  jobRef: z.string().trim().max(2000).optional(),
  channel: z.enum(["linkedin", "whatsapp", "email", "other"]).optional(),
});

/**
 * Records referral asks for one job (an application, or a company + role + job id/link not applied
 * to yet). Skips people already asked for that job. Returns the referral ids created.
 */
export async function askReferral(userId: string, input: unknown): Promise<string[]> {
  const parsed = AskSchema.safeParse(input);
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Check the details.");
  const v = parsed.data;
  return withUser(userId, async (tx) => {
    let company = v.company ?? "";
    let role = v.role ?? null;
    let applied = false;
    let jobRef = v.jobRef || null;
    if (v.applicationId) {
      const [a] = (await tx.execute<{ company: string; title: string; status: string; job_url: string | null }>(sql`
        select company, title, status, job_url from applications where id = ${v.applicationId}`)).rows;
      if (!a) throw new Error("No application with that id.");
      company = a.company; role = a.title; applied = !PRE_APPLY.includes(a.status); jobRef = jobRef ?? a.job_url;
    }
    if (!company) throw new Error("Give the company (or pick an application).");
    const ids: string[] = [];
    for (const cid of [...new Set(v.contactIds)]) {
      const dup = v.applicationId
        ? await tx.execute(sql`select 1 from referrals where contact_id = ${cid} and application_id = ${v.applicationId}`)
        : await tx.execute(sql`select 1 from referrals where contact_id = ${cid} and application_id is null and lower(company) = ${company.toLowerCase()}
            and coalesce(lower(job_ref), lower(role), '') = ${(jobRef ?? role ?? "").toLowerCase()}`);
      if (dup.rows.length) continue;
      const r = await tx.execute<{ id: string }>(sql`
        insert into referrals (contact_id, application_id, company, role, job_ref, applied_when_asked, channel, asked_on)
        values (${cid}, ${v.applicationId ?? null}, ${company}, ${role}, ${jobRef}, ${applied}, ${v.channel ?? "linkedin"},
                (now() at time zone (select timezone from users where id = app_user_id()))::date)
        returning id`);
      ids.push(r.rows[0].id);
      await tx.execute(sql`
        update contacts set referral_status = case when referral_status in ('referred') then referral_status else 'asked' end,
          asked_on = coalesce(asked_on, current_date), last_contacted = current_date, application_id = coalesce(application_id, ${v.applicationId ?? null}::uuid)
        where id = ${cid}`);
    }
    return ids;
  });
}

export const UpdateSchema = z.object({
  status: z.enum(["asked", "referred", "declined", "no_reply", "thanked"]).optional(),
  referralLink: z.string().trim().max(2000).nullable().optional(),
  notes: z.string().trim().max(3000).nullable().optional(),
});

/** Changes one ask: they referred you (with the link), declined, didn't reply, or you thanked them. */
export async function updateReferral(userId: string, id: string, input: unknown) {
  const parsed = UpdateSchema.safeParse(input);
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Check the details.");
  const v = parsed.data;
  await withUser(userId, async (tx) => {
    const [r] = (await tx.execute<{ contact_id: string; status: string }>(sql`select contact_id, status from referrals where id = ${id}`)).rows;
    if (!r) throw new Error("No referral with that id.");
    const today = sql`(now() at time zone (select timezone from users where id = app_user_id()))::date`;
    await tx.execute(sql`
      update referrals set
        status = coalesce(${v.status ?? null}, status),
        referral_link = ${v.referralLink === undefined ? sql`referral_link` : sql`${v.referralLink || null}`},
        notes = ${v.notes === undefined ? sql`notes` : sql`${v.notes || null}`},
        responded_on = case when ${v.status ?? null} in ('referred', 'declined') then coalesce(responded_on, ${today}) else responded_on end,
        thanked_on = case when ${v.status ?? null} = 'thanked' then ${today} else thanked_on end
      where id = ${id}`);
    if (v.status === "referred" || v.status === "declined")
      await tx.execute(sql`update contacts set referral_status = ${v.status}, last_contacted = current_date where id = ${r.contact_id}`);
  });
}

/** Marks several asks thanked at once (after someone else referred you). */
export async function markThanked(userId: string, ids: string[]) {
  for (const id of ids) await updateReferral(userId, id, { status: "thanked" });
}

/**
 * You got the referral: applies (or moves the saved application to Applied) using the referral
 * link, and links every ask for the job to that application. Returns the application id.
 */
export async function applyViaReferral(userId: string, referralId: string, agent?: string): Promise<string> {
  const [r] = await withUser(userId, async (tx) => (await tx.execute<{
    application_id: string | null; company: string; role: string | null; job_ref: string | null; referral_link: string | null; name: string; app_status: string | null;
  }>(sql`
    select r.application_id, r.company, r.role, r.job_ref, r.referral_link, c.name, a.status app_status
    from referrals r join contacts c on c.id = r.contact_id left join applications a on a.id = r.application_id
    where r.id = ${referralId}`)).rows);
  if (!r) throw new Error("No referral with that id.");
  const note = `Referred by ${r.name}.${r.referral_link ? ` Referral link: ${r.referral_link}` : ""}`;
  let appId = r.application_id;
  if (appId) {
    if (r.app_status && PRE_APPLY.includes(r.app_status)) await setApplicationStatusFor(userId, appId, "applied");
    await withUser(userId, (tx) => tx.execute(sql`
      update applications set notes = trim(both E'\n' from coalesce(notes, '') || E'\n' || ${`[${new Date().toISOString().slice(0, 10)}] ${note}`}) where id = ${appId}`));
  } else {
    const url = [r.referral_link, r.job_ref].find((x) => x && /^https?:\/\//i.test(x)) ?? null;
    appId = await saveApplicationFor(userId, null, {
      company: r.company, title: r.role || "Role (via referral)", status: "applied",
      ...(url ? { jobUrl: url } : {}), notes: `${note}${r.job_ref && r.job_ref !== url ? ` Job ID: ${r.job_ref}` : ""}`,
    }, agent ? { via: agent } : undefined);
    const key = { company: r.company.toLowerCase(), ref: (r.job_ref ?? r.role ?? "").toLowerCase() };
    await withUser(userId, (tx) => tx.execute(sql`
      update referrals set application_id = ${appId}
      where application_id is null and lower(company) = ${key.company} and coalesce(lower(job_ref), lower(role), '') = ${key.ref}`));
  }
  return appId!;
}

export async function deleteReferral(userId: string, id: string) {
  await withUser(userId, (tx) => tx.execute(sql`delete from referrals where id = ${id}`));
}

// ---------------------------------------------------------------- "Refer me" page

const ID_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
const newId = () => [...randomBytes(8)].map((b) => ID_CHARS[b % ID_CHARS.length]).join("");

export type ReferPage = {
  name: string;
  intro: string;
  /** Short profile headline for the banner ("Full-Stack Software Engineer · 4+ yrs · …"). */
  headline?: string | null;
  /** Unlike the rest of the page, these follow the profile (see syncReferPageLinks). */
  links: { linkedin: string | null; resume: string | null };
  /** Open applications (a referrer can pick the exact one). */
  jobs: { key: string; company: string; role: string; jobRef: string | null }[];
  /** Every company the student is targeting (applications, watchlist, openings), A–Z. Anyone can also type another. */
  companies?: string[];
  /** Product companies to feature (banner, posts): the watchlist, most open applications and openings first. */
  featured?: string[];
};

/** Makes a public page listing the chosen open applications (or all of them), for a group to offer referrals. */
export async function createReferPage(userId: string, applicationIds?: string[]): Promise<string> {
  const me = await referralMe(userId);
  const p = await getCandidateProfile(userId);
  const { apps, companies, product } = await withUser(userId, async (tx) => {
    const apps = (await tx.execute<{ id: string; company: string; title: string; job_url: string | null }>(sql`
      select id, company, title, job_url from applications
      where status in (${list(OPEN)}) ${applicationIds?.length ? sql`and id in (${list(applicationIds)})` : sql``}
      order by coalesce(date_applied, created_at::date) desc limit 200`)).rows;
    // Every target company, not just ones with an application: open applications, the product
    // watchlist (company career portals), companies with new openings, and contacts' companies.
    const more = (await tx.execute<{ name: string }>(sql`
      select name from portals where category = 'Company Careers' or is_product
      union select company from openings where status in ('new', 'saved')
      union select company from contacts where company is not null`)).rows.map((r) => r.name);
    // Product watchlist companies, ranked by open applications + new openings there.
    const product = (await tx.execute<{ name: string; openings: number }>(sql`
      select p.name, (select count(*)::int from openings o where lower(o.company) = lower(p.name) and o.status = 'new') openings
      from portals p where p.is_product or p.category = 'Company Careers'`)).rows;
    return { apps, companies: more, product };
  });
  const clean = (n: string) => n.replace(/\s+(careers?|jobs?)(\s+(site|page|portal))?$/i, "").trim();
  const all = new Map<string, string>();
  for (const n of [...apps.map((a) => a.company), ...companies].map(clean).filter(Boolean)) {
    const k = n.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (k && !all.has(k)) all.set(k, n);
  }
  // Shown to strangers: capitalise each word of the name ("bipin kumar chaudhary" → "Bipin Kumar Chaudhary").
  const name = me.name.trim().split(/\s+/).map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(" ");
  const snapshot: ReferPage = {
    name, intro: me.intro, headline: p.headline, links: { linkedin: p.linkedinUrl, resume: p.resumeUrl },
    jobs: apps.map((a) => ({ key: a.id.slice(0, 8), company: a.company, role: a.title, jobRef: a.job_url })),
    companies: [...all.values()].sort((a, b) => a.localeCompare(b)).slice(0, 400),
    featured: (() => {
      const key = (n: string) => n.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ")[0] ?? "";
      const appCount = new Map<string, number>();
      for (const a of apps) appCount.set(key(a.company), (appCount.get(key(a.company)) ?? 0) + 1);
      const seen = new Set<string>();
      return product
        .map((x) => ({ name: clean(x.name), score: (appCount.get(key(x.name)) ?? 0) * 3 + x.openings }))
        .filter((x) => x.name && !seen.has(key(x.name)) && seen.add(key(x.name)))
        .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
        .map((x) => x.name)
        .slice(0, 40);
    })(),
  };
  for (let i = 0; i < 5; i++) {
    const id = newId();
    const res = await withUser(userId, (tx) => tx.execute(sql`
      insert into refer_pages (id, snapshot) values (${id}, ${JSON.stringify(snapshot)}::jsonb) on conflict (id) do nothing returning id`));
    if (res.rows.length) return id;
  }
  throw new Error("Couldn't make a unique link id");
}

export async function listReferPages(userId: string) {
  return withUser(userId, async (tx) => (await tx.execute<{ id: string; jobs: number; offers: number; created_at: string; revoked: boolean; companies: string[] | null }>(sql`
    select p.id, jsonb_array_length(p.snapshot->'jobs')::int jobs, (select count(*)::int from referral_offers o where o.page_id = p.id) offers,
      coalesce(p.snapshot->'featured', p.snapshot->'companies') companies,
      to_char(p.created_at, 'YYYY-MM-DD') created_at, p.revoked_at is not null revoked
    from refer_pages p order by p.created_at desc limit 20`)).rows);
}

export async function revokeReferPages(userId: string) {
  await withUser(userId, (tx) => tx.execute(sql`update refer_pages set revoked_at = now() where revoked_at is null`));
}

/** Public: one live page (no owner details beyond what the student chose to show). */
export async function readReferPage(id: string): Promise<ReferPage | null> {
  if (!/^[A-Za-z0-9]{8}$/.test(id)) return null;
  const r = await db.execute<{ v: ReferPage | null }>(sql`select refer_page_get(${id}) as v`);
  return r.rows[0]?.v ?? null;
}

export async function submitReferOffer(id: string, v: { name: string; company?: string; contact?: string; jobKey?: string; message?: string }) {
  if (!/^[A-Za-z0-9]{8}$/.test(id) || !v.name?.trim()) return false;
  const r = await db.execute<{ ok: boolean }>(sql`
    select refer_offer_submit(${id}, ${v.name}, ${v.company ?? null}, ${v.contact ?? null}, ${v.jobKey ?? null}, ${v.message ?? null}) as ok`);
  return !!r.rows[0]?.ok;
}

export type ReferOffer = { id: string; name: string; company: string | null; contact: string | null; job: string | null; message: string | null; createdAt: string; handled: boolean };

/** Offers left on your "Refer me" pages, newest first. */
export async function listReferOffers(userId: string): Promise<ReferOffer[]> {
  return withUser(userId, async (tx) => (await tx.execute<ReferOffer>(sql`
    select o.id, o.name, o.company, o.contact,
      (select j->>'company' || ' · ' || (j->>'role') from jsonb_array_elements(p.snapshot->'jobs') j where j->>'key' = o.job_key limit 1) job,
      o.message, to_char(o.created_at, 'YYYY-MM-DD') "createdAt", o.handled_at is not null handled
    from referral_offers o join refer_pages p on p.id = o.page_id order by o.created_at desc limit 200`)).rows);
}

/**
 * Turns an offer into a contact plus a referral ask for the job they picked (they offered, so it
 * starts as "asked"; mark it referred when the link comes). Returns the contact id.
 */
export async function acceptReferOffer(userId: string, offerId: string): Promise<string> {
  return withUser(userId, async (tx) => {
    const [o] = (await tx.execute<{ name: string; company: string | null; contact: string | null; job_key: string | null; page_id: string; message: string | null }>(sql`
      select name, company, contact, job_key, page_id, message from referral_offers where id = ${offerId}`)).rows;
    if (!o) throw new Error("No offer with that id.");
    const email = o.contact && /@/.test(o.contact) ? o.contact : null;
    const linkedin = o.contact && /linkedin\.com/i.test(o.contact) ? o.contact : null;
    const phone = o.contact && !email && !linkedin ? o.contact.slice(0, 40) : null;
    const [c] = (await tx.execute<{ id: string }>(sql`
      insert into contacts (name, company, relation, referral_status, email, linkedin_url, phone, notes)
      values (${o.name}, ${o.company}, 'referrer', 'asked', ${email}, ${linkedin}, ${phone},
              ${`Offered to refer via your "Refer me" page.${o.message ? ` Their note: ${o.message}` : ""}`})
      returning id`)).rows;
    if (o.job_key) {
      const [a] = (await tx.execute<{ id: string; company: string; title: string; status: string; job_url: string | null }>(sql`
        select id, company, title, status, job_url from applications where id::text like ${o.job_key + "%"} limit 1`)).rows;
      if (a) await tx.execute(sql`
        insert into referrals (contact_id, application_id, company, role, job_ref, applied_when_asked, channel)
        values (${c.id}, ${a.id}, ${a.company}, ${a.title}, ${a.job_url}, ${!PRE_APPLY.includes(a.status)}, 'whatsapp')`);
    }
    await tx.execute(sql`update referral_offers set handled_at = now() where id = ${offerId}`);
    return c.id;
  });
}
