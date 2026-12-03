import "server-only";
import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { withUser } from "@/db";
import { applications, openings, portals } from "@/db/schema";
import { saveApplicationFor } from "@/lib/mutations";

// Checks the student's watched companies' own job boards (portals with an `ats` feed) for new
// roles in India that match their search, and keeps them in `openings` (migration 014).
// Supported feeds: Greenhouse, Lever, Ashby, SmartRecruiters, Workday, Amazon, Atlassian and
// Eightfold, all public JSON endpoints that need no login.

export const ATS_KINDS = ["greenhouse", "lever", "ashby", "smartrecruiters", "workday", "amazon", "atlassian", "eightfold"] as const;
export type Ats = (typeof ATS_KINDS)[number];
export const OPENING_STATUSES = ["new", "saved", "applied", "dismissed"] as const;

type Posting = { title: string; location: string; url: string; posted: Date | null };

const INDIA = /india|bengaluru|bangalore|gurgaon|gurugram|noida|delhi|hyderabad|pune|mumbai|chennai|kolkata|ahmedabad|jaipur|kochi|trivandrum|chandigarh|mohali|indore|coimbatore/i;
// Software roles for a ~4-year full-stack engineer (Node/React/TypeScript), without the
// seniorities and stacks that don't fit. Same rules as ~/jobs/job_watch.py.
const TITLE_IN = /node|react|full[\s-]?stack|mern|javascript|typescript|front[\s-]?end|back[\s-]?end|software (engineer|developer|development engineer)|\bsde\b|\bswe\b|web developer|product engineer|platform engineer|ai engineer|member of technical staff|\bmts\b/i;
const TITLE_OUT = /intern\b|internship|leader|technical lead|\blead\b|\bpmts\b|manager|director|principal|\bstaff\b|architect|\bhead\b|\bvp\b|android|\bios\b|mobile|data (engineer|scien)|machine learning|\bml\b|\bqa\b|test|sdet|security|devops|\bsre\b|site reliability|embedded|firmware|hardware|\bjava\b(?!script)|\.net|c\+\+|\bc#|python|golang|\bgo\b|salesforce developer|\bsap\b|support|sales|verification|silicon|asic|fpga|physical design|analog|rtl|solutions? (engineer|architect)|consultant|contract(or)?\b|\biii\b|\bsde[\s-]?3\b|\biv\b/i;

const UA = { "User-Agent": "Mozilla/5.0 (JobTracker openings)", Accept: "application/json" };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** GET/POST JSON with a timeout; backs off and retries twice when the board rate-limits (429). */
async function getJson(url: string, init: RequestInit = {}, ms = 12000): Promise<unknown> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { ...init, headers: { ...UA, ...(init.headers ?? {}) }, signal: AbortSignal.timeout(ms), cache: "no-store" });
    if (res.status === 429 && attempt < 2) {
      await sleep(2000 * (attempt + 1));
      continue;
    }
    if (!res.ok) throw new Error(`${res.status}`);
    return res.json();
  }
}
const date = (v: unknown) => {
  if (typeof v === "number") return new Date(v);
  if (typeof v !== "string" || !v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};
type J = Record<string, unknown>;
const arr = (v: unknown) => (Array.isArray(v) ? (v as J[]) : []);
const str = (v: unknown) => (typeof v === "string" ? v : "");

const FETCHERS: Record<Ats, (slug: string) => Promise<Posting[]>> = {
  async greenhouse(slug) {
    const d = (await getJson(`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs`)) as J;
    return arr(d.jobs).map((j) => ({
      title: str(j.title), location: str((j.location as J | undefined)?.name), url: str(j.absolute_url),
      posted: date(j.first_published) ?? date(j.updated_at),
    }));
  },
  async lever(slug) {
    const d = await getJson(`https://api.lever.co/v0/postings/${slug}?mode=json`);
    return arr(d).map((p) => {
      const c = (p.categories ?? {}) as J;
      const locs = (Array.isArray(c.allLocations) ? c.allLocations : [c.location]).filter(Boolean) as string[];
      return { title: str(p.text), location: locs.join(" / "), url: str(p.hostedUrl), posted: date(p.createdAt) };
    });
  },
  async ashby(slug) {
    const d = (await getJson(`https://api.ashbyhq.com/posting-api/job-board/${slug}`)) as J;
    return arr(d.jobs).filter((j) => j.isListed !== false).map((j) => {
      const addr = (((j.address as J | undefined)?.postalAddress ?? {}) as J);
      const locs = [str(j.location), str(addr.addressCountry), ...arr(j.secondaryLocations).map((s) => str(s.location))].filter(Boolean);
      return { title: str(j.title), location: locs.join(" / "), url: str(j.jobUrl), posted: date(j.publishedAt) };
    });
  },
  async smartrecruiters(slug) {
    const out: Posting[] = [];
    for (let offset = 0; offset < 600; offset += 100) {
      const d = (await getJson(`https://api.smartrecruiters.com/v1/companies/${slug}/postings?limit=100&offset=${offset}&country=in`)) as J;
      const content = arr(d.content);
      for (const j of content)
        out.push({ title: str(j.name), location: str((j.location as J | undefined)?.fullLocation) || "India", url: `https://jobs.smartrecruiters.com/${slug}/${str(j.id)}`, posted: date(j.releasedDate) });
      if (!content.length || offset + 100 >= Number(d.totalFound ?? 0)) break;
    }
    return out;
  },
  async workday(slug) {
    const [tenant, wd, site] = slug.split("|");
    const base = `https://${tenant}.${wd}.myworkdayjobs.com/wday/cxs/${tenant}/${site}/jobs`;
    const post = (body: J) => getJson(base, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) as Promise<J>;
    const out: Posting[] = [];
    const now = Date.now();
    const posted = (t: string) => {
      const s = t.toLowerCase();
      if (s.includes("today")) return new Date(now);
      if (s.includes("yesterday")) return new Date(now - 86400_000);
      const m = s.match(/(\d+)\+?\s*days/);
      return m ? new Date(now - Number(m[1]) * 86400_000) : null;
    };
    for (const searchText of ["software engineer", "full stack", "frontend"]) {
      const d = await post({ appliedFacets: {}, limit: 20, offset: 0, searchText: `${searchText} india` });
      await sleep(400);
      for (const j of arr(d.jobPostings))
        out.push({ title: str(j.title), location: str(j.locationsText), url: `https://${tenant}.${wd}.myworkdayjobs.com/en-US/${site}${str(j.externalPath)}`, posted: posted(str(j.postedOn)) });
    }
    return out;
  },
  async amazon(country) {
    const d = (await getJson(`https://www.amazon.jobs/en/search.json?normalized_country_code%5B%5D=${country}&base_query=software%20development%20engineer&result_limit=100&sort=recent`)) as J;
    return arr(d.jobs).map((j) => ({
      title: str(j.title), location: str(j.normalized_location) || str(j.location),
      url: `https://www.amazon.jobs${str(j.job_path)}`, posted: date(str(j.posted_date)),
    }));
  },
  async atlassian() {
    const d = await getJson("https://www.atlassian.com/endpoint/careers/listings");
    return arr(d).map((j) => ({
      title: str(j.title), location: (Array.isArray(j.locations) ? (j.locations as string[]).join(" / ") : ""),
      url: str((j.portalJobPost as J | undefined)?.portalUrl) || `https://www.atlassian.com/company/careers/details/${str(j.id)}`,
      posted: date(str(j.updatedDate)),
    }));
  },
  async eightfold(slug) {
    const [host, domain] = slug.split("|");
    const d = (await getJson(`https://${host}/api/apply/v2/jobs?domain=${domain}&location=India&num=100&sort_by=timestamp`)) as J;
    return arr(d.positions).map((j) => ({
      title: str(j.name), location: str(j.location), url: str(j.canonicalPositionUrl) || `https://${host}/careers/job/${String(j.id)}`,
      posted: typeof j.t_create === "number" ? new Date(j.t_create * 1000) : null,
    }));
  },
};

export const matchesSearch = (p: Posting) => INDIA.test(p.location || "") && TITLE_IN.test(p.title) && !TITLE_OUT.test(p.title);

/** Runs `fn` over `items` with at most `n` in flight. */
async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) {
      const k = i++;
      out[k] = await fn(items[k]);
    }
  }));
  return out;
}

/**
 * Checks every watched board and stores roles not seen before. Only roles posted in the last
 * `days` days are kept (boards without a date count as new the first time they're seen).
 */
export async function refreshOpenings(userId: string, opts: { days?: number } = {}) {
  const days = opts.days ?? 14;
  const cutoff = Date.now() - days * 86400_000;
  const boards = await withUser(userId, (tx) =>
    tx.select({ id: portals.id, name: portals.name, ats: portals.ats, slug: portals.atsSlug })
      .from(portals).where(and(isNotNull(portals.ats), isNotNull(portals.atsSlug))),
  );
  const errors: string[] = [];
  // Workday sites share rate limits, so they go one at a time; everything else in parallel.
  const isWorkday = (b: { ats: string | null }) => b.ats === "workday";
  const check = async (b: (typeof boards)[number]) => {
    try {
      const posts = await FETCHERS[b.ats as Ats](b.slug!);
      return posts.filter((p) => p.url && matchesSearch(p) && (!p.posted || p.posted.getTime() >= cutoff)).map((p) => ({ ...p, portalId: b.id, company: b.name }));
    } catch (err) {
      errors.push(`${b.name}: ${err instanceof Error ? err.message : "failed"}`);
      return [];
    }
  };
  const [others, workday] = await Promise.all([
    pool(boards.filter((b) => !isWorkday(b)), 8, check),
    pool(boards.filter(isWorkday), 1, check),
  ]);
  const rows = [...others, ...workday].flat();
  const inserted = await withUser(userId, async (tx) => {
    let n = 0;
    for (let i = 0; i < rows.length; i += 200) {
      const chunk = rows.slice(i, i + 200);
      const r = await tx.insert(openings).values(chunk.map((p) => ({
        userId, portalId: p.portalId, company: p.company.slice(0, 200), title: p.title.slice(0, 300),
        location: p.location?.slice(0, 300) || null, url: p.url.slice(0, 2000), postedAt: p.posted,
      }))).onConflictDoNothing().returning({ id: openings.id });
      n += r.length;
    }
    if (boards.length) await tx.update(portals).set({ lastCheckedAt: new Date() }).where(inArray(portals.id, boards.map((b) => b.id)));
    return n;
  });
  return { boards: boards.length, matching: rows.length, new: inserted, errors };
}

export async function listOpenings(userId: string, opts: { status?: string; company?: string; limit?: number } = {}) {
  return withUser(userId, (tx) => {
    const where = [
      opts.status && opts.status !== "all" ? eq(openings.status, opts.status) : undefined,
      opts.company ? sql`lower(${openings.company}) = lower(${opts.company})` : undefined,
    ].filter(Boolean);
    return tx.select().from(openings).where(where.length ? and(...where) : undefined)
      .orderBy(desc(sql`coalesce(${openings.postedAt}, ${openings.firstSeenAt})`)).limit(Math.min(opts.limit ?? 200, 500));
  });
}

export async function openingCounts(userId: string) {
  const r = await withUser(userId, (tx) =>
    tx.execute<{ status: string; n: number }>(sql`select status, count(*)::int as n from openings group by status`),
  );
  return Object.fromEntries(r.rows.map((x) => [x.status, x.n])) as Record<string, number>;
}

/** Marks an opening dismissed / new, or saves it (or records it as applied) as an application. */
export async function setOpeningStatus(userId: string, id: string, status: (typeof OPENING_STATUSES)[number], via?: string) {
  const [o] = await withUser(userId, (tx) => tx.select().from(openings).where(eq(openings.id, id)));
  if (!o) throw new Error("No opening with that id.");
  let applicationId = o.applicationId;
  if ((status === "saved" || status === "applied") && !applicationId) {
    // Already tracked (logged by hand or by the agent)? Link that application instead of adding a second one.
    applicationId = await withUser(userId, async (tx) => {
      const [hit] = await tx.select({ id: applications.id }).from(applications).where(
        sql`${applications.jobUrl} = ${o.url} or (lower(${applications.company}) = lower(${o.company}) and lower(${applications.title}) = lower(${o.title}))`,
      ).limit(1);
      return hit?.id ?? null;
    });
  }
  if ((status === "saved" || status === "applied") && !applicationId) {
    applicationId = await saveApplicationFor(userId, null, {
      company: o.company, title: o.title, jobUrl: o.url, location: o.location ?? undefined,
      status: status === "applied" ? "applied" : "saved", portalId: o.portalId ?? undefined,
      notes: `Found on ${o.company}'s careers board${o.postedAt ? ` (posted ${o.postedAt.toISOString().slice(0, 10)})` : ""}.`,
    }, { via });
  }
  await withUser(userId, (tx) => tx.update(openings).set({ status, applicationId }).where(eq(openings.id, id)));
  return { id, status, applicationId };
}

/** Marks the watchlist opening for a job as applied (or saved) once an application for it is logged. */
export async function linkOpeningToApplication(userId: string, jobUrl: string | undefined, applicationId: string, status: "saved" | "applied") {
  if (!jobUrl) return;
  await withUser(userId, (tx) => tx.update(openings).set({ status, applicationId })
    .where(and(eq(openings.url, jobUrl), sql`${openings.applicationId} is null`)));
}
