// Reads companies' own career sites. Each reader turns one site's public job list into the same
// shape; openings.ts stores what fits. Only pages and endpoints a site serves to any visitor are
// read, with a plain user agent. A site that blocks automatic requests, or whose robots.txt says
// no, has no reader here: watch-companies.ts lists it as one to open yourself.
//
// No server-only imports, so the parsers can be tested against saved samples (test/job-boards.test.ts).

/** One system many companies use, or (from `google` on) mostly one company's own site. Migrations 014, 027 and 034 list the same names. */
export const ATS_KINDS = [
  "greenhouse", "lever", "ashby", "smartrecruiters", "workday", "amazon", "atlassian", "eightfold",
  "google", "pcsx", "apple", "ibm", "oracle", "rippling", "talentbrew", "mynexthire", "snap", "juspay", "makemytrip", "zerodha", "urbancompany", "jio", "pega", "dynatrace",
  "personio", "paradox",
] as const;
export type Ats = (typeof ATS_KINDS)[number];

/** What one job's own page adds. `title` and `posted` replace a guess made from the list. */
export type Detail = { html: string; title?: string; posted?: Date | null; place?: string };
/** `skip`: read, so paging can go by its date, but not a job to show. `description` is the posting's text when the board's list already includes it (see DETAILS for the rest). */
export type Posting = { title: string; location: string; url: string; posted: Date | null; description?: string; skip?: boolean };

const INDIA = /\bindia\b|bengaluru|bangalore|gurgaon|gurugram|noida|delhi|hyderabad|pune\b|mumbai|chennai|kolkata|ahmedabad|jaipur|kochi|trivandrum|thiruvananthapuram|chandigarh|mohali|indore|coimbatore|bhubaneswar|vadodara|nagpur|karnataka|telangana|maharashtra|tamil nadu|haryana|kerala/i;
// Software roles for a ~4-year full-stack engineer (Node/React/TypeScript), without the
// seniorities and stacks that don't fit. Same rules as ~/jobs/job_watch.py.
const TITLE_IN = /node|react|full[\s-]?stack|mern|javascript|typescript|front[\s-]?end|back[\s-]?end|software (senior |sr\.? )?(engineer|developer|development engineer)|\bsde\b|\bswe\b|web developer|product engineer|platform engineer|ai engineer|member of technical staff|\bmts\b/i;
const TITLE_OUT = /intern\b|internship|leader|technical lead|\blead\b|\bpmts\b|manager|director|principal|\bstaff\b|architect|\bhead\b|\bvp\b|android|\bios\b|mobile|data (engineer|scien)|machine learning|\bml\b|\bqa\b|test|sdet|security|devops|\bsre\b|site reliability|embedded|firmware|hardware|\bjava\b(?!script)|\.net|c\+\+|\bc#|python|golang|\bgo\b|salesforce developer|\bsap\b|support|sales|verification|silicon|asic|fpga|physical design|analog|rtl|solutions? (engineer|architect)|consultant|contract(or)?\b|\biii\b|\bsde[\s-]?3\b|\biv\b/i;

const UA = { "User-Agent": "Mozilla/5.0 (JobTracker openings)", Accept: "application/json" };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A request with a timeout; backs off and retries twice when the site rate-limits (429). */
async function request(url: string, init: RequestInit = {}, ms = 12000): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { ...init, headers: { ...UA, ...(init.headers ?? {}) }, signal: AbortSignal.timeout(ms), cache: "no-store" });
    if (res.status === 429 && attempt < 2) {
      await sleep(2000 * (attempt + 1));
      continue;
    }
    if (!res.ok) throw new Error(`${res.status}`);
    return res;
  }
}
const getJson = async (url: string, init?: RequestInit, ms?: number): Promise<unknown> => (await request(url, init, ms)).json();
const getText = async (url: string, ms = 20000) => (await request(url, { headers: { Accept: "text/html,application/xml" } }, ms)).text();
const postJson = (url: string, body: unknown) => getJson(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }, 20000) as Promise<J>;
const date = (v: unknown) => {
  if (typeof v === "number") return new Date(v);
  if (typeof v !== "string" || !v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};
type J = Record<string, unknown>;
const arr = (v: unknown) => (Array.isArray(v) ? (v as J[]) : []);
const str = (v: unknown) => (typeof v === "string" ? v : "");
/** The list a site's answer must contain. Missing means the site changed, which has to show as a failure and not as "no jobs". */
const need = (v: unknown): J[] => {
  if (!Array.isArray(v)) throw new Error("the site changed its format");
  return v as J[];
};
const section = (label: string, html: unknown) => (str(html) ? `<p>${label}:</p>${str(html)}` : "");
/** "Senior Engineer (Backend)" as it appears in a link: "senior-engineer-backend". */
const slugOf = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** How far back a long newest-first list is read: a little more than the 14 days refreshOpenings keeps. */
export const READ_BACK_MS = 16 * 86400_000;
const KEPT_MS = 14 * 86400_000;
const isOld = (p: Posting) => !!p.posted && p.posted.getTime() < Date.now() - READ_BACK_MS;

/** A site refused partway down its list. The jobs read so far are real, but newer ones may be missing. */
export class PartlyRead extends Error {
  constructor(public posts: Posting[], why: unknown) {
    super(why instanceof Error ? why.message : "failed");
  }
}

/** Why a site wasn't read, in words a student can act on. */
export function failureReason(err: unknown): string {
  const said = err instanceof Error ? err.message : "";
  const why = said === "429" ? "Its site said it was getting too many requests."
    : /changed its format/.test(said) ? "Its site changed, so JobTracker can't read the job list until that's fixed."
    : /^40[13]$/.test(said) ? "Its site refused the automatic check."
    : /^4(04|10)$/.test(said) ? "Its job list has moved to another address."
    : /^5\d\d$/.test(said) ? "Its site had a problem of its own."
    : /timeout|aborted/i.test(said) ? "Its site took too long to answer."
    : "Couldn't connect to its site.";
  return err instanceof PartlyRead ? `Only part of its list was read. ${why}` : why;
}

/** Reads pages of a newest-first list until one is short, a whole page is old, or `max` pages. */
export async function pages(max: number, size: number, read: (page: number) => Promise<Posting[]>, pauseMs = 600) {
  const out: Posting[] = [];
  for (let page = 0; page < max; page++) {
    if (page) await sleep(pauseMs);
    let got: Posting[];
    try {
      got = await read(page);
    } catch (err) {
      if (!page) throw err;
      // Refused after everything a check keeps had been read: that's the whole list for us.
      if (out.at(-1)?.posted && out.at(-1)!.posted!.getTime() < Date.now() - KEPT_MS) break;
      throw new PartlyRead(out, err);
    }
    out.push(...got);
    if (got.length < size || got.every(isOld)) break;
  }
  return out;
}

// ---- Parsers for the sites without a common hiring system. Exported for the tests. ----

/** Google Careers: the results page carries its jobs as an array in a script (data set "ds:1"). */
export function parseGoogle(html: string): Posting[] {
  const at = html.indexOf("key: 'ds:1'");
  const from = html.indexOf("data:", at) + 5;
  const to = html.indexOf(", sideChannel", from);
  if (at < 0 || to < 0) throw new Error("the site changed its format");
  const data = JSON.parse(html.slice(from, to)) as unknown[];
  // No results: the list itself is null.
  if (data[0] === null || data[0] === undefined) return [];
  const html2 = (v: unknown) => (Array.isArray(v) ? str(v[1]) : "");
  return (need(data[0]) as unknown as unknown[][]).map((j) => {
    const title = str(j[1]);
    const at = Array.isArray(j[12]) ? Number(j[12][0]) * 1000 : NaN;
    return {
      title, location: need(j[9] ?? []).map((l) => str((l as unknown as unknown[])[0])).join(" / "),
      url: `https://www.google.com/about/careers/applications/jobs/results/${str(j[0])}-${slugOf(title)}`,
      posted: Number.isNaN(at) ? null : new Date(at),
      description: `${html2(j[10])}${section("Responsibilities", html2(j[3]))}${html2(j[4])}`,
    };
  });
}

/** Apple Careers pages carry their data as a JSON string handed to JSON.parse. */
export function appleData(html: string): J {
  const m = /__staticRouterHydrationData = JSON\.parse\(("(?:[^"\\]|\\.)*")\)/.exec(html);
  if (!m) throw new Error("the site changed its format");
  return ((JSON.parse(JSON.parse(m[1]) as string) as J).loaderData ?? {}) as J;
}
export const parseApple = (html: string): Posting[] =>
  need((appleData(html).search as J | undefined)?.searchResults).map((j) => ({
    title: str(j.postingTitle),
    location: arr(j.locations).map((l) => [str(l.name), str(l.countryName)].filter((x, i, a) => x && a.indexOf(x) === i).join(", ")).join(" / "),
    url: `https://jobs.apple.com/en-in/details/${str(j.id) || str(j.positionId)}/${str(j.transformedPostingTitle)}`,
    posted: date(j.postDateInGMT),
  }));

/** TalentBrew sites (Intuit, Palo Alto Networks) list every job in their sitemap: /job/<city>/<title>/<site>/<id>. */
export function parseTalentbrew(xml: string): Posting[] {
  if (!xml.includes("<urlset")) throw new Error("the site changed its format");
  return [...xml.matchAll(/<loc>([^<]+\/job\/([^/<]+)\/([^/<]+)\/\d+\/\d+)<\/loc>/g)].map(([, url, city, slug]) => ({
    // Tidied from the link; the real title comes with the description.
    title: slug.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" "),
    location: city.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" "),
    url, posted: null,
  }));
}

/** A schema.org address without its street. The country can be a code: "IN" is India there, and Indiana only as a region. */
const placeOf = (a: J) => [str(a.addressLocality), str(a.addressRegion), a.addressCountry === "IN" ? "India" : str(a.addressCountry)].filter(Boolean).join(", ");
/** The schema.org JobPosting many job pages carry for search engines. */
export function parseJobPosting(html: string): Detail {
  for (const [, json] of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
    try {
      const d = JSON.parse(json) as J;
      if (d["@type"] === "JobPosting") return { html: str(d.description), title: str(d.title) || undefined, posted: date(d.datePosted), place: arr(d.jobLocation).map((l) => (typeof l.address === "string" ? l.address : placeOf((l.address ?? {}) as J))).join(" / ") };
    } catch { /* another script on the page; keep looking */ }
  }
  return { html: "" };
}

export const parsePcsx = (d: J, host: string): Posting[] =>
  need((d.data as J | undefined)?.positions).map((j) => ({
    title: str(j.name), location: ((j.locations as string[] | undefined) ?? []).join(" / "),
    url: `https://${host}${str(j.positionUrl) || `/careers/job/${String(j.id)}`}`,
    posted: typeof j.postedTs === "number" ? new Date(j.postedTs * 1000) : null,
  }));

/** Without IBM Consulting, which staffs client projects: the watch list is for companies' own products. */
export const parseIbm = (d: J): Posting[] =>
  need((d.hits as J | undefined)?.hits).map((h) => (h._source ?? {}) as J).map((j) => {
    const consulting = /IBM Consulting|client innovation cent/i.test(str(j.body));
    return { title: str(j.title), location: [str(j.field_keyword_19), str(j.field_keyword_05)].filter(Boolean).join(", "), url: str(j.url), posted: date(j.dcdate), description: str(j.body), ...(consulting ? { skip: true } : {}) };
  });

export const parseOracle = (d: J, host: string, site: string): Posting[] =>
  need(arr(d.items)[0]?.requisitionList).map((j) => ({
    title: str(j.Title),
    location: [str(j.PrimaryLocation), ...arr(j.secondaryLocations).map((l) => str(l.Name))].filter(Boolean).join(" / "),
    url: `https://${host}/hcmUI/CandidateExperience/en/sites/${site}/job/${str(j.Id)}`,
    posted: date(j.PostedDate),
  }));

export const parseMyNextHire = (d: J, host: string): Posting[] =>
  need(d.reqDetailsBOList).map((j) => ({
    title: str(j.reqTitle), location: str(j.location), url: `https://${host}/employer/jobs/careers#?src=careers&reqId=${String(j.reqId)}`,
    posted: date(j.approvedOn), description: str(j.jdDisplay).replace(/\n+/g, "<br>"),
  }));

export const parseSnap = (d: J): Posting[] =>
  need(d.body).map((h) => {
    const j = (h._source ?? {}) as J;
    const places = arr(j.offices).map((o) => str(o.location) || str(o.name));
    return { title: str(j.title), location: (places.length ? places : [str(j.primary_location)]).join(" / "), url: str(j.absolute_url), posted: null };
  });

export const parseJuspay = (d: J): Posting[] =>
  need(d.allJobs).filter((j) => j.opening_status !== false).map((j) => ({
    title: str(j.job_title).trim(), location: str(j.job_location), url: `https://juspay.io/careers#${encodeURIComponent(str(j.job_id) || slugOf(str(j.job_title)))}`,
    posted: null, description: str(j.job_description_career).replace(/\n+/g, "<br>"),
  }));

/** "08-10-2025 16:17:50" (day first, Indian time). */
const indianDate = (v: unknown) => {
  const m = /^(\d\d)-(\d\d)-(\d{4}) (\d\d:\d\d:\d\d)$/.exec(str(v));
  return m ? date(`${m[3]}-${m[2]}-${m[1]}T${m[4]}+05:30`) : null;
};
export const parseMakeMyTrip = (d: J): Posting[] =>
  need(d.allJobs).map((j) => ({
    title: str(j.job_title).trim(), location: ((j.location_city as string[] | undefined) ?? []).concat(str(j.location_country)).filter(Boolean).join(", "),
    url: `https://careers.makemytrip.com/prod/opportunity/${str(j.job_id)}/${slugOf(str(j.job_title))}`, posted: indianDate(j.job_created_timestamp),
  }));

export const parseZerodha = (d: J): Posting[] =>
  need(d.data).map((j) => ({ title: str(j.job_title).trim(), location: str(j.location), url: `https://careers.zerodha.com/#${str(j.name)}`, posted: null, description: str(j.description) }));

export const parseUrbanCompany = (d: J): Posting[] =>
  need(d.jobs).map((j) => ({
    title: str(j.job_title).trim(), location: ((j.location as string[] | undefined) ?? []).join(" / "),
    // The tracking part would make the same job look new if they ever changed it.
    url: str(j.apply_url).split("?")[0], posted: null, description: str(j.job_description),
  }));

/** The filter that keeps a Workday site's jobs in India: by country where it has one, else by its Indian offices. Null when it has neither. */
export function workdayIndia(facets: unknown): J | null {
  const places: { by: string; id: string; name: string }[] = [];
  const walk = (list: J[]) => {
    for (const f of list) for (const v of arr(f.values)) {
      if (Array.isArray(v.values)) walk([v]);
      else if (/location|country/i.test(str(f.facetParameter)) && INDIA.test(str(v.descriptor))) places.push({ by: str(f.facetParameter), id: str(v.id), name: str(v.descriptor) });
    }
  };
  walk(need(facets));
  const country = places.find((p) => p.name === "India");
  if (country) return { [country.by]: [country.id] };
  const by = places[0]?.by;
  return by ? { [by]: places.filter((p) => p.by === by).map((p) => p.id) } : null;
}
export function parseWorkday(d: J, host: string, site: string, now = Date.now()): Posting[] {
  const posted = (t: string) => {
    if (/today/i.test(t)) return new Date(now);
    if (/yesterday/i.test(t)) return new Date(now - 86400_000);
    const m = /(\d+)\+?\s*days/i.exec(t);
    return m ? new Date(now - Number(m[1]) * 86400_000) : null;
  };
  // An entry without a link has just been taken down.
  return need(d.jobPostings).filter((j) => str(j.externalPath)).map((j) => {
    const place = str(j.locationsText);
    // "3 Locations": the filter says one of them is in India.
    return { title: str(j.title), location: INDIA.test(place) ? place : [place, "India"].filter(Boolean).join(", "), url: `${host}/en-US/${site}${str(j.externalPath)}`, posted: posted(str(j.postedOn)) };
  });
}

/** Jio's careers pages: ten jobs a page, newest first. */
export function parseJio(html: string): Posting[] {
  if (!html.includes("lstJoblist")) throw new Error("the site changed its format");
  const cell = (id: string, n: string) => new RegExp(`lstJoblist_${id}_${n}"[^>]*>([^<]*)`).exec(html)?.[1].trim() ?? "";
  return [...html.matchAll(/lstJoblist_hylUser_(\d+)" href="([^"]+)">([^<]+)</g)].map(([, n, href, title]) => ({
    title: title.replace(/&amp;/g, "&").replace(/\(\s*\d+\s*\)\s*$/, "").trim(), location: `${cell("Label2", n)}, India`,
    url: `https://careers.jio.com/${href.replace(/&amp;/g, "&")}`, posted: date(`${cell("Label1", n)} 12:00 +05:30`),
  }));
}
/** The form its "Next" button sends. */
export function jioNext(html: string): URLSearchParams | null {
  const next = /<input type="submit" name="([^"]+lnkNext)"([^>]*)>/.exec(html);
  if (!next || /disabled/.test(next[2])) return null;
  const form = new URLSearchParams();
  for (const [, name, value] of html.matchAll(/<input type="hidden" name="([^"]+)" id="[^"]*" value="([^"]*)"/g)) form.set(name, value.replace(/&quot;/g, '"').replace(/&amp;/g, "&"));
  form.set(next[1], "Next");
  return form;
}

/** Pega's page lists its newest 30 jobs, without dates. Each has two links, so the title comes from the first and the place from the second. */
export function parsePega(html: string): Posting[] {
  const jobs = new Map<string, Posting>();
  for (const part of html.split(/<a\s+href="(?=\/about\/careers\/\d+\/)/).slice(1)) {
    const path = part.slice(0, part.indexOf('"'));
    const text = (part.slice(part.indexOf(">") + 1).replace(/<[^>]+>/g, "\n").match(/[^\n]+/g) ?? []).map((t) => t.trim()).filter(Boolean);
    const place = text.find((t) => /^Location:\s*\S/.test(t))?.replace(/^Location:\s*/, "");
    const job = jobs.get(path) ?? { title: (text[0] ?? "").replace(/&amp;/g, "&"), location: "", url: `https://www.pega.com${path}`, posted: null };
    if (place) job.location = place;
    jobs.set(path, job);
  }
  if (!jobs.size) throw new Error("the site changed its format");
  return [...jobs.values()];
}
/** Dynatrace's sitemap: its job pages that changed since `from`. */
export function dynatraceJobs(xml: string, from: number): string[] {
  const all = [...xml.matchAll(/<loc>(https:\/\/www\.dynatrace\.com\/careers\/jobs\/\d+\/)<\/loc><lastmod>([^<]+)/g)];
  if (!all.length) throw new Error("the site changed its format");
  return all.filter(([, , at]) => !(Date.parse(at) < from)).map(([, url]) => url);
}

/** Paradox sites (Avalara): the sitemap has each job's link, /<title>/job/<number>, and when it changed. Only jobs that changed since `from` and sound like software are worth opening. */
export function paradoxJobs(xml: string, from: number): string[] {
  const all = [...xml.matchAll(/<loc>(https:\/\/[^<]+\/([^/<]+)\/job\/[^/<]+)<\/loc>\s*<lastmod>([^<]+)/g)];
  if (!all.length) throw new Error("the site changed its format");
  return all.filter(([, , title, at]) => !(Date.parse(at) < from) && isSoftware(title.replace(/-/g, " "))).map(([, url]) => url);
}
/** Personio's feed of a company's jobs (DocuWare). */
export function parsePersonio(xml: string, company: string): Posting[] {
  if (!xml.includes("<workzag-jobs")) throw new Error("the site changed its format");
  const plain = (v: string) => (/^\s*<!\[CDATA\[([\s\S]*)\]\]>\s*$/.exec(v)?.[1] ?? v.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&(apos|#0?39);/g, "'").replace(/&amp;/g, "&")).trim();
  const all = (from: string, tag: string) => [...from.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "g"))].map((m) => plain(m[1]));
  return [...xml.matchAll(/<position>([\s\S]*?)<\/position>/g)].map(([, job]) => {
    // The sections of the description have names too, so the job's own fields are read without them.
    const own = job.replace(/<(jobDescriptions|jobDescriptionCombined)>[\s\S]*?<\/\1>/g, "");
    return {
      title: all(own, "name")[0] ?? "", location: all(own, "office").join(" / "), url: `https://${company}.jobs.personio.de/job/${all(own, "id")[0]}`, posted: date(all(own, "createdAt")[0]),
      description: [...job.matchAll(/<jobDescription>([\s\S]*?)<\/jobDescription>/g)].map(([, part]) => section(all(part, "name")[0] ?? "", all(part, "value")[0])).join(""),
    };
  });
}

/** One entry per city, all with the same link: joined into one job. */
export function parseRippling(d: unknown): Posting[] {
  const jobs = new Map<string, Posting>();
  for (const j of need(d)) {
    const url = str(j.url), location = str((j.workLocation as J | undefined)?.label), seen = jobs.get(url);
    if (seen) seen.location += ` / ${location}`;
    else jobs.set(url, { title: str(j.name).trim(), location, url, posted: null });
  }
  return [...jobs.values()];
}

/** For sites that only give a job's place on its own page: opens each page, which is why the list is cut to what changed lately. */
async function openPages(urls: string[]) {
  const out: Posting[] = [];
  for (const url of urls.slice(0, 60)) {
    const { html, title = "", posted = null, place = "" } = parseJobPosting(await getText(url));
    out.push({ title, location: place, url, posted, description: html });
    await sleep(200);
  }
  return out;
}

export const FETCHERS: Record<Ats, (slug: string) => Promise<Posting[]>> = {
  async greenhouse(slug) {
    const d = (await getJson(`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs?content=true`, {}, 20000)) as J;
    return arr(d.jobs).map((j) => ({
      title: str(j.title), location: str((j.location as J | undefined)?.name), url: str(j.absolute_url),
      posted: date(j.first_published) ?? date(j.updated_at), description: str(j.content),
    }));
  },
  async lever(slug) {
    const d = await getJson(`https://api.lever.co/v0/postings/${slug}?mode=json`, {}, 20000);
    return arr(d).map((p) => {
      const c = (p.categories ?? {}) as J;
      const locs = (Array.isArray(c.allLocations) ? c.allLocations : [c.location]).filter(Boolean) as string[];
      const lists = arr(p.lists).map((l) => `<p>${str(l.text)}:</p>${str(l.content)}`).join("");
      return { title: str(p.text), location: locs.join(" / "), url: str(p.hostedUrl), posted: date(p.createdAt), description: `${str(p.description)}${lists}${str(p.additional)}` };
    });
  },
  async ashby(slug) {
    const d = (await getJson(`https://api.ashbyhq.com/posting-api/job-board/${slug}`)) as J;
    return arr(d.jobs).filter((j) => j.isListed !== false).map((j) => {
      const addr = (((j.address as J | undefined)?.postalAddress ?? {}) as J);
      const locs = [str(j.location), str(addr.addressCountry), ...arr(j.secondaryLocations).map((s) => str(s.location))].filter(Boolean);
      return { title: str(j.title), location: locs.join(" / "), url: str(j.jobUrl), posted: date(j.publishedAt), description: str(j.descriptionHtml) };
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
  /** `tenant|wd5|site`. The site's own country filter, newest first, so nothing recent is missed. */
  async workday(slug) {
    const [tenant, wd, site] = slug.split("|");
    const host = `https://${tenant}.${wd}.myworkdayjobs.com`;
    const ask = (appliedFacets: J, offset: number) => postJson(`${host}/wday/cxs/${tenant}/${site}/jobs`, { appliedFacets, limit: 20, offset, searchText: "" });
    const india = workdayIndia((await ask({}, 0)).facets);
    if (!india) return [];
    return pages(30, 20, async (page) => {
      if (!page) await sleep(400);
      return parseWorkday(await ask(india, page * 20), host, site);
    }, 400);
  },
  amazon: (country) => pages(5, 100, async (page) => {
    const d = (await getJson(`https://www.amazon.jobs/en/search.json?normalized_country_code%5B%5D=${country}&base_query=software%20development%20engineer&result_limit=100&offset=${page * 100}&sort=recent`)) as J;
    return need(d.jobs).map((j) => ({
      title: str(j.title), location: str(j.normalized_location) || str(j.location),
      url: `https://www.amazon.jobs${str(j.job_path)}`, posted: date(str(j.posted_date)),
      description: `<p>Job description:</p>${str(j.description)}<p>Basic qualifications:</p>${str(j.basic_qualifications)}<p>Preferred qualifications:</p>${str(j.preferred_qualifications)}`,
    }));
  }),
  async atlassian() {
    const d = await getJson("https://www.atlassian.com/endpoint/careers/listings");
    return arr(d).map((j) => ({
      title: str(j.title), location: (Array.isArray(j.locations) ? (j.locations as string[]).join(" / ") : ""),
      url: str((j.portalJobPost as J | undefined)?.portalUrl) || `https://www.atlassian.com/company/careers/details/${str(j.id)}`,
      posted: date(str(j.updatedDate)),
      description: [j.overview, j.responsibilities, j.qualifications].map(str).filter(Boolean).join("<br>"),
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
  // Each search returns 20 a page, newest first. The place is always India: that's all we keep.
  google: () => pages(15, 20, async (page) =>
    parseGoogle(await getText(`https://www.google.com/about/careers/applications/jobs/results/?location=India&q=software%20engineer&sort_by=date&page=${page + 1}`))),
  /** Eightfold's newer sites (Microsoft, Qualcomm): `host|domain`, ten jobs a page. */
  async pcsx(slug) {
    const [host, domain] = slug.split("|");
    return pages(30, 10, async (page) =>
      parsePcsx((await getJson(`https://${host}/api/pcsx/search?domain=${domain}&query=software%20engineer&location=India&start=${page * 10}&sort_by=timestamp`)) as J, host), 1500);
  },
  apple: () => pages(15, 20, async (page) =>
    parseApple(await getText(`https://jobs.apple.com/en-in/search?location=india-INDC&search=software&sort=newest&page=${page + 1}`))),
  ibm: () => pages(4, 100, async (page) =>
    parseIbm(await postJson("https://www-api.ibm.com/search/api/v2", {
      appId: "careers", scopes: ["careers2"], lang: "zz", localeSelector: {}, sm: { query: "", lang: "zz" }, query: { bool: { must: [] } },
      post_filter: { bool: { must: [{ term: { field_keyword_05: "India" } }, { term: { field_keyword_08: "Software Engineering" } }] } },
      from: page * 100, size: 100, sort: [{ dcdate: "desc" }], _source: ["title", "url", "body", "field_keyword_05", "field_keyword_19", "dcdate"],
    }))),
  /** Oracle Recruiting Cloud: `host|site`. */
  async oracle(slug) {
    const [host, site] = slug.split("|");
    return pages(4, 100, async (page) => parseOracle((await getJson(
      `https://${host}/hcmRestApi/resources/latest/recruitingCEJobRequisitions?onlyData=true&expand=requisitionList.secondaryLocations&finder=findReqs;siteNumber=${site},limit=100,offset=${page * 100},keyword=software,location=India,sortBy=POSTING_DATES_DESC`, {}, 20000)) as J, host, site));
  },
  rippling: async (slug) => parseRippling(await getJson(`https://api.rippling.com/platform/api/ats/v1/board/${slug}/jobs`, {}, 20000)),
  talentbrew: async (host) => parseTalentbrew(await getText(`https://${host}/sitemap.xml`)),
  mynexthire: async (host) => parseMyNextHire(await postJson(`https://${host}/employer/careers/reqlist/get`, { source: "careers", code: "", filterByBuId: -1 }), host),
  snap: async () => parseSnap((await getJson("https://careers.snap.com/api/jobs?location=India", {}, 20000)) as J),
  juspay: async () => parseJuspay((await getJson("https://joinus.juspay.in/api/careerJobOpening?limit=1000", {}, 20000)) as J),
  makemytrip: async () => parseMakeMyTrip((await getJson("https://careers.makemytrip.com/api/jobs")) as J),
  zerodha: async () => parseZerodha((await getJson("https://careers.zerodha.com/api/jobs")) as J),
  pega: async () => parsePega(await getText("https://www.pega.com/about/careers/job-listings")),
  dynatrace: async () => openPages(dynatraceJobs(await getText("https://www.dynatrace.com/careers/sitemap-0.xml"), Date.now() - READ_BACK_MS)),
  async paradox(host) {
    const jobs = new RegExp(`<loc>(https://${host}/sitemap-[^<]+-en\\.xml)</loc>`).exec(await getText(`https://${host}/sitemap.xml`))?.[1];
    if (!jobs) throw new Error("the site changed its format");
    return openPages(paradoxJobs(await getText(jobs), Date.now() - READ_BACK_MS));
  },
  personio: async (company) => parsePersonio(await getText(`https://${company}.jobs.personio.de/xml?language=en`), company),
  async jio() {
    const site = "https://careers.jio.com/";
    const home = await getText(`${site}frmjobcategories.aspx`);
    const wanted = [...home.matchAll(/href="(frmfuncwisejob\.aspx[^"]+)"[^>]*>\s*(?:<[^>]+>\s*)*([^<]+)/g)].filter(([, , name]) => /IT &(amp;)? Systems|Engineering|Product/.test(name)).map(([, href]) => site + href.replace(/&amp;/g, "&"));
    if (!wanted.length) throw new Error("the site changed its format");
    const out: Posting[] = [];
    for (const url of wanted) {
      let html = await getText(url);
      out.push(...await pages(30, 10, async (page) => {
        if (page) {
          const form = jioNext(html);
          if (!form) return [];
          html = await (await request(url, { method: "POST", body: form, headers: { Accept: "text/html" } }, 20000)).text();
        }
        return parseJio(html);
      }));
    }
    return out;
  },
  urbancompany: async () => parseUrbanCompany(await postJson("https://www.urbanclap.com/api/v2/platform-gateway/getAllJobs", {})),
};

// Boards whose list leaves the description out: one more request per job.
export const DETAILS: Partial<Record<Ats, (slug: string, url: string) => Promise<string | Detail>>> = {
  async smartrecruiters(slug, url) {
    const d = (await getJson(`https://api.smartrecruiters.com/v1/companies/${slug}/postings/${url.split("/").pop()}`)) as J;
    const s = ((d.jobAd as J | undefined)?.sections ?? {}) as Record<string, J | undefined>;
    return (["jobDescription", "qualifications", "additionalInformation"] as const)
      .map((k) => (str(s[k]?.text) ? `<p>${{ jobDescription: "Job description", qualifications: "Qualifications", additionalInformation: "Additional information" }[k]}:</p>${str(s[k]?.text)}` : "")).join("");
  },
  async workday(slug, url) {
    const [tenant, wd, site] = slug.split("|");
    const path = url.split(`/en-US/${site}`)[1];
    if (!path) return "";
    const d = (await getJson(`https://${tenant}.${wd}.myworkdayjobs.com/wday/cxs/${tenant}/${site}${path}`)) as J;
    return str((d.jobPostingInfo as J | undefined)?.jobDescription);
  },
  async eightfold(slug, url) {
    const [h, domain] = slug.split("|");
    const id = /\/job\/(\d+)/.exec(url)?.[1];
    if (!id) return "";
    return str(((await getJson(`https://${h}/api/apply/v2/jobs/${id}?domain=${domain}`)) as J).job_description);
  },
  async pcsx(slug, url) {
    const [host, domain] = slug.split("|");
    const id = /\/job\/(\d+)/.exec(url)?.[1];
    if (!id) return "";
    const d = (await getJson(`https://${host}/api/pcsx/position_details?position_id=${id}&domain=${domain}`)) as J;
    return str((d.data as J | undefined)?.jobDescription);
  },
  async apple(_, url) {
    const j = ((appleData(await getText(url)).jobDetails as J | undefined)?.jobsData ?? {}) as J;
    const text = (v: unknown) => str(v).replace(/\n+/g, "<br>");
    return [text(j.jobSummary), text(j.description), section("Responsibilities", text(j.responsibilities)), section("Minimum qualifications", text(j.minimumQualifications)), section("Preferred qualifications", text(j.preferredQualifications))].filter(Boolean).join("<br>");
  },
  async oracle(slug, url) {
    const [host, site] = slug.split("|");
    const id = url.split("/").pop();
    const j = arr(((await getJson(`https://${host}/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails?expand=all&onlyData=true&finder=ById;Id=%22${id}%22,siteNumber=${site}`)) as J).items)[0] ?? {};
    return `${str(j.ExternalDescriptionStr)}${section("Responsibilities", j.ExternalResponsibilitiesStr)}${section("Qualifications", j.ExternalQualificationsStr)}`;
  },
  async rippling(slug, url) {
    const id = url.split("/").pop();
    const d = (await getJson(`https://api.rippling.com/platform/api/ats/v1/board/${slug}/jobs/${id}`)) as J;
    const text = (d.description ?? {}) as J;
    return { html: `${str(text.role)}${str(text.company)}`, posted: date(d.createdOn) };
  },
  async pega(_, url) {
    const html = await getText(url);
    const from = html.search(/<h1/i), to = html.search(/<footer/i);
    return from < 0 ? "" : html.slice(from, to > from ? to : undefined);
  },
  async jio(_, url) {
    const html = await getText(url);
    const from = html.search(/Job Description|Job Responsibilities|Job Role/i), to = html.search(/Please update your profile/i);
    return from < 0 ? "" : html.slice(from, to > from ? to : undefined);
  },
  talentbrew: async (_, url) => parseJobPosting(await getText(url)),
  async makemytrip(_, url) {
    const id = /\/opportunity\/([^/]+)/.exec(url)?.[1];
    const d = (await getJson(`https://careers.makemytrip.com/api/jobDetails?jobId=${id}`)) as J;
    return str((d.data as J | undefined)?.job_decription);
  },
};
const isSoftware = (title: string) => TITLE_IN.test(title) && !TITLE_OUT.test(title);
export const matchesSearch = (p: Posting) => !p.skip && INDIA.test(p.location || "") && isSoftware(p.title);
