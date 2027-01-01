import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { portalKey, portalUrlKey } from "../src/lib/import-map";
import {
  ATS_KINDS, DETAILS, dynatraceJobs, failureReason, FETCHERS, jioNext, matchesSearch, pages, parseApple, parseJio, parseWorkday, PartlyRead, parseGoogle, parseIbm, parseJobPosting, parseJuspay, parseMakeMyTrip, parseMyNextHire,
  paradoxJobs, parseOracle, parsePcsx, parsePega, parsePersonio, parseRippling, parseSnap, parseTalentbrew, parseUrbanCompany, parseZerodha, workdayIndia,
} from "../src/lib/job-boards";
import { linkedinJobs, WATCH_COMPANIES } from "../src/lib/watch-companies";

// The samples are cut down from what each site sent in December 2026.
const day = (d: Date | null | undefined) => d?.toISOString().slice(0, 10) ?? null;

test("Google: jobs come out of the script in the results page", () => {
  const job = ["90433703204790982", "Senior Software Engineer, Full Stack", "https://…/signin", [null, "<ul><li>Write code.</li></ul>"], [null, "<h3>Minimum qualifications:</h3><ul><li>5 years</li></ul>"],
    "projects/x", null, "Google", "en-US", [["Hyderabad, Telangana, India", ["Street 13"]], ["Pune, Maharashtra, India", []]], [null, "<p>About the job</p>"], [2], [1798093815, 182000000]];
  const page = (data: unknown) => `<script>AF_initDataCallback({key: 'ds:0', data:[1], sideChannel: {}});</script><script>AF_initDataCallback({key: 'ds:1', hash: '2', data:${JSON.stringify(data)}, sideChannel: {}});</script>`;
  const [p] = parseGoogle(page([[job], null, 121, 20]));
  assert.equal(p.title, "Senior Software Engineer, Full Stack");
  assert.equal(p.location, "Hyderabad, Telangana, India / Pune, Maharashtra, India");
  assert.equal(p.url, "https://www.google.com/about/careers/applications/jobs/results/90433703204790982-senior-software-engineer-full-stack");
  assert.equal(day(p.posted), "2026-12-24");
  assert.match(p.description!, /About the job.*Responsibilities:.*Write code.*5 years/);
  assert.deepEqual(parseGoogle(page([null, null, 0, 20])), [], "no results is an empty list");
});

test("Apple: jobs come out of the page's data", () => {
  const data = { loaderData: { search: { searchResults: [{ id: "200692400-1052", postingTitle: 'Engineer "Ads"', transformedPostingTitle: "engineer-ads", postDateInGMT: "2026-12-24T04:42:03.612Z", locations: [{ name: "Hyderabad", countryName: "India" }] }] } } };
  const [p] = parseApple(`<script>window.__staticRouterHydrationData = JSON.parse(${JSON.stringify(JSON.stringify(data))});</script><script>other("x")</script>`);
  assert.deepEqual({ ...p, posted: day(p.posted) }, { title: 'Engineer "Ads"', location: "Hyderabad, India", url: "https://jobs.apple.com/en-in/details/200692400-1052/engineer-ads", posted: "2026-12-24" });
});

test("Intuit and Palo Alto Networks: the sitemap gives the list, the job page the rest", () => {
  const xml = `<?xml version="1.0"?><urlset><url><loc>https://jobs.intuit.com/category/data-jobs/27595/68338/1</loc></url><url><loc>https://jobs.paloaltonetworks.com/en/job/bengaluru/sr-it-software-engineer/47263/104638161056</loc></url><url><loc>https://jobs.intuit.com/job/mountain-view/software-engineer/27595/1</loc></url></urlset>`;
  const posts = parseTalentbrew(xml);
  assert.deepEqual(posts.map((p) => [p.title, p.location]), [["Sr It Software Engineer", "Bengaluru"], ["Software Engineer", "Mountain View"]]);
  assert.deepEqual(posts.map(matchesSearch), [true, false]);
  const d = parseJobPosting(`<script type="application/ld+json">{bad</script><script type="application/ld+json">{"@type":"JobPosting","title":"Sr IT Software Engineer","datePosted":"2026-12-15","description":"<p>React</p>"}</script>`);
  assert.deepEqual({ ...d, posted: day(d.posted) }, { html: "<p>React</p>", title: "Sr IT Software Engineer", posted: "2026-12-15", place: "" });
  assert.deepEqual(parseJobPosting("<p>nothing</p>"), { html: "" });
});

test("Microsoft and Qualcomm", () => {
  const [p] = parsePcsx({ data: { positions: [{ id: 5, name: "Software Engineer", locations: ["India, Telangana, Hyderabad"], postedTs: 1798095037, positionUrl: "/careers/job/5" }] } }, "apply.careers.microsoft.com");
  assert.deepEqual({ ...p, posted: day(p.posted) }, { title: "Software Engineer", location: "India, Telangana, Hyderabad", url: "https://apply.careers.microsoft.com/careers/job/5", posted: "2026-12-24" });
});

test("IBM: product jobs are kept, IBM Consulting's client work isn't", () => {
  const hit = (title: string, body: string) => ({ _source: { title, body, url: "https://careers.ibm.com/careers/JobDetail?jobId=1", dcdate: "2026-12-24", field_keyword_05: "India", field_keyword_19: "Bangalore, IN" } });
  const posts = parseIbm({ hits: { hits: [hit("Software Developer", "At IBM Software, we transform client challenges into solutions."), hit("Software Developer", "A career in IBM Consulting is built on…")] } });
  assert.deepEqual(posts.map(matchesSearch), [true, false]);
});

test("Oracle and Akamai", () => {
  const [p] = parseOracle({ items: [{ requisitionList: [{ Id: "353422", Title: "Senior Platform Software Engineer", PostedDate: "2026-12-24", PrimaryLocation: "BENGALURU, KARNATAKA, India", secondaryLocations: [{ Name: "HYDERABAD, India" }] }] }] }, "x.oraclecloud.com", "CX_45001");
  assert.equal(p.url, "https://x.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_45001/job/353422");
  assert.equal(p.location, "BENGALURU, KARNATAKA, India / HYDERABAD, India");
  assert.equal(day(p.posted), "2026-12-24");
});

test("Rippling: a job listed once per city is one job", () => {
  const j = (label: string) => ({ name: "Senior Software Engineer ", url: "https://ats.rippling.com/rippling/jobs/8d", workLocation: { label } });
  assert.deepEqual(parseRippling([j("New York, NY"), j("Bangalore, India")]), [{ title: "Senior Software Engineer", location: "New York, NY / Bangalore, India", url: "https://ats.rippling.com/rippling/jobs/8d", posted: null }]);
});

test("Indian companies' own sites", () => {
  const [m] = parseMakeMyTrip({ allJobs: [{ job_id: "a68", job_title: "Senior Software Engineer I (Frontend)", location_city: ["Bangalore"], location_country: "India", job_created_timestamp: "08-10-2025 16:17:50" }] });
  assert.deepEqual({ ...m, posted: day(m.posted) }, { title: "Senior Software Engineer I (Frontend)", location: "Bangalore, India", url: "https://careers.makemytrip.com/prod/opportunity/a68/senior-software-engineer-i-frontend", posted: "2025-10-08" });
  const juspay = parseJuspay({ allJobs: [{ job_id: "DEV-BE01", job_title: "Software Development Engineer Backend", job_location: "Bangalore", opening_status: true, job_description_career: "One\nTwo" }, { job_title: "Closed", opening_status: false }] });
  assert.deepEqual(juspay, [{ title: "Software Development Engineer Backend", location: "Bangalore", url: "https://juspay.io/careers#DEV-BE01", posted: null, description: "One<br>Two" }]);
  assert.equal(parseZerodha({ data: [{ job_title: "Legal Manager ", location: "Bangalore", name: "legal-manager" }] })[0].url, "https://careers.zerodha.com/#legal-manager");
  assert.equal(parseUrbanCompany({ jobs: [{ job_title: "SDE", location: ["Pune, India", "Mumbai, India"], apply_url: "https://urbancompany.turbohire.co/job/publicjobs/63?utm_source=CareerPage" }] })[0].url, "https://urbancompany.turbohire.co/job/publicjobs/63");
  const [n] = parseMyNextHire({ reqDetailsBOList: [{ reqId: 2597, reqTitle: "SDE", location: "Bangalore", approvedOn: "2026-12-17T09:26:48.241+0000", jdDisplay: "A\n\nB" }] }, "sharechat.mynexthire.com");
  assert.deepEqual([day(n.posted), n.description], ["2026-12-17", "A<br>B"]);
  assert.equal(parseSnap({ body: [{ _source: { title: "Engineer", offices: [{ location: "Mumbai" }], absolute_url: "https://x/1" } }] })[0].location, "Mumbai");
});

test("a site that changed its format is a failure, not an empty list", () => {
  for (const read of [() => parseGoogle("<html>"), () => parseApple("<html>"), () => parseTalentbrew("<html>"), () => parsePcsx({}, "x"), () => parseIbm({}), () => parseOracle({ items: [] }, "x", "y"),
    () => parseRippling({}), () => parseMyNextHire({}, "x"), () => parseSnap({}), () => parseJuspay({}), () => parseMakeMyTrip({}), () => parseZerodha({}), () => parseUrbanCompany({})])
    assert.throws(read, /changed its format/);
});

test("every company on the list can be read, or says why not", () => {
  const keys = new Set<string>(), sites = new Set<string>();
  for (const c of WATCH_COMPANIES) {
    assert.ok(c.ats ? FETCHERS[c.ats] && c.slug : c.note, c.name);
    assert.ok(c.url.startsWith("https://"), c.name);
    if (c.ats === "workday") assert.equal(c.slug.split("|").length, 3, c.name);
    // Two entries that look like the same portal would switch each other on and off.
    const key = portalKey(c.name), site = portalUrlKey(c.url);
    assert.ok(!keys.has(key), `${c.name}: same name as another`);
    assert.ok(!site || !sites.has(site), `${c.name}: same site as another`);
    keys.add(key);
    if (site) sites.add(site);
  }
  for (const k of Object.keys(DETAILS)) assert.ok((ATS_KINDS as readonly string[]).includes(k));
});

test("a company whose site can't be read has its own list on LinkedIn", () => {
  const unread = WATCH_COMPANIES.filter((c) => !c.ats && !c.via);
  for (const c of unread) assert.ok(c.linkedin, c.name);
  assert.equal(new Set(unread.map((c) => c.linkedin)).size, unread.length, "two companies share a number");
  const q = new URL(linkedinJobs([1815218, 1497])).searchParams;
  assert.deepEqual([q.get("f_C"), q.get("f_TPR"), q.get("geoId"), q.get("keywords")], ["1815218,1497", "r604800", "102713980", "software engineer"]);
});

test("DocuWare: jobs come from Personio's feed", () => {
  const job = (id: number, name: string, offices: string, text: string) => `<position><id>${id}</id><subcompany>DocuWare</subcompany>${offices}<name>${name}</name><jobDescriptions><jobDescription><name>Your tasks</name><value>
    <![CDATA[${text}]]></value></jobDescription></jobDescriptions><jobDescriptionCombined><![CDATA[<b>${text}</b>]]></jobDescriptionCombined><createdAt>2026-08-17T17:14:48+00:00</createdAt></position>`;
  const posts = parsePersonio(`<?xml version="1.0"?><workzag-jobs>${job(1, "Software Engineer R&amp;D", "<office>Bengaluru / India</office><additionalOffices><office>Pune</office></additionalOffices>", "<p>React &amp; Node</p>")}
    ${job(2, "<![CDATA[Accountant]]>", "<office>Beacon / USA</office>", "x")}</workzag-jobs>`, "docuware");
  assert.deepEqual({ ...posts[0], posted: day(posts[0].posted) }, { title: "Software Engineer R&D", location: "Bengaluru / India / Pune", url: "https://docuware.jobs.personio.de/job/1", posted: "2026-08-17", description: "<p>Your tasks:</p><p>React &amp; Node</p>" });
  assert.equal(posts[1].title, "Accountant");
  assert.deepEqual(posts.map(matchesSearch), [true, false]);
  assert.deepEqual(parsePersonio("<workzag-jobs></workzag-jobs>", "x"), [], "no open jobs is an empty list");
  assert.throws(() => parsePersonio("<html>", "x"), /changed its format/);
});

test("Avalara: only software jobs that changed lately are opened, and India can be a country code", () => {
  const xml = [["senior-software-engineer", "2026-12-28"], ["full-stack-developer", "2026-10-01"], ["sales-executive", "2026-12-28"], ["software-engineering-manager", "2026-12-28"]]
    .map(([t, d], i) => `<url>\n <loc>https://careers.avalara.com/${t}/job/2026-${i}</loc>\n <lastmod>${d}T06:45:37.088538+00:00</lastmod>\n</url>`).join("");
  assert.deepEqual(paradoxJobs(xml, Date.parse("2026-12-10")), ["https://careers.avalara.com/senior-software-engineer/job/2026-0"]);
  assert.throws(() => paradoxJobs("<urlset></urlset>", 0), /changed its format/);
  const at = (address: object) => parseJobPosting(`<script type="application/ld+json">${JSON.stringify({ "@type": "JobPosting", title: "Software Engineer", description: "d", jobLocation: [{ address: { "@type": "PostalAddress", ...address } }] })}</script>`).place!;
  const fits = (location: string) => matchesSearch({ title: "Software Engineer", location, url: "u", posted: null });
  assert.equal(at({ streetAddress: "6th floor, Tower A", addressLocality: "Pune", addressRegion: "", postalCode: "411014", addressCountry: "IN" }), "Pune, India");
  assert.ok(fits(at({ addressLocality: "Remote", addressCountry: "IN" })));
  assert.ok(!fits(at({ addressLocality: "Fort Wayne", addressRegion: "IN", addressCountry: "US" })), "IN is Indiana there");
});

test("the database allows exactly the kinds of site there are readers for", () => {
  const dir = new URL("../db/migrations/", import.meta.url);
  const last = readdirSync(dir).sort().filter((f) => /portals_ats_check check/.test(readFileSync(new URL(f, dir), "utf8"))).at(-1)!;
  const allowed = [.../check \(ats in \(([\s\S]*?)\)\)/.exec(readFileSync(new URL(last, dir), "utf8"))![1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(allowed.sort(), [...ATS_KINDS].sort());
});

test("Workday: jobs in India come from the site's own filter", () => {
  const offices = { facetParameter: "locationMainGroup", values: [{ facetParameter: "locations", descriptor: "Locations", values: [
    { descriptor: "Bangalore, India", id: "b" }, { descriptor: "Indianapolis, Indiana, US", id: "us" }, { descriptor: "Pune, India", id: "p" }] }] };
  const country = { facetParameter: "locationCountry", descriptor: "Country", values: [{ descriptor: "India", id: "in" }] };
  assert.deepEqual(workdayIndia([offices]), { locations: ["b", "p"] });
  assert.deepEqual(workdayIndia([{ facetParameter: "locationMainGroup", values: [...offices.values, country] }]), { locationCountry: ["in"] });
  assert.equal(workdayIndia([{ facetParameter: "timeType", values: [{ descriptor: "Full time", id: "f" }] }]), null);
  const now = Date.parse("2026-12-25T10:00:00Z");
  const jobs = parseWorkday({ jobPostings: [
    { title: "Software Engineer", externalPath: "/job/x_1", locationsText: "3 Locations", postedOn: "Posted Yesterday" },
    { title: "Old", externalPath: "/job/x_2", locationsText: "Pune, India", postedOn: "Posted 30+ Days Ago" }, { title: "Gone" }] }, "https://x.wd1.myworkdayjobs.com", "Ext", now);
  assert.deepEqual(jobs.map((j) => [j.location, day(j.posted), j.url]), [
    ["3 Locations, India", "2026-12-24", "https://x.wd1.myworkdayjobs.com/en-US/Ext/job/x_1"], ["Pune, India", "2026-11-25", "https://x.wd1.myworkdayjobs.com/en-US/Ext/job/x_2"]]);
});

test("Jio: a page of jobs, and the form for the next page", () => {
  const html = `<input type="hidden" name="__VIEWSTATE" id="__VIEWSTATE" value="a+b&amp;c" /><a id="MainContent_lstJoblist_hylUser_0" href="frmjobdescription.aspx?JBTITLE=x==&amp;jbID=y==">Software Development Engineer I ( 88026865 )</a>
    <span id="MainContent_lstJoblist_Label2_0"> Mumbai</span><span id="MainContent_lstJoblist_Label1_0">24 Dec 2026</span><input type="submit" name="ctl00$lnkNext" value="Next" id="n" class="b" />`;
  const [p] = parseJio(html);
  assert.deepEqual({ ...p, posted: day(p.posted) }, { title: "Software Development Engineer I", location: "Mumbai, India", url: "https://careers.jio.com/frmjobdescription.aspx?JBTITLE=x==&jbID=y==", posted: "2026-12-24" });
  assert.deepEqual([...jioNext(html)!], [["__VIEWSTATE", "a+b&c"], ["ctl00$lnkNext", "Next"]]);
  assert.equal(jioNext(html.replace('id="n"', 'disabled="disabled"')), null, "the last page");
  assert.throws(() => parseJio("<p>New site</p>"), /changed its format/);
});

test("a long list is read back to jobs too old to keep, and a refusal partway isn't taken for the end", async () => {
  const job = (days: number) => ({ title: "t", location: "India", url: `u${days}`, posted: new Date(Date.now() - days * 86400_000) });
  const from = (ages: (number[] | "refused")[]) => { let asked = 0; return { asked: () => asked, read: async (n: number) => { asked++; const a = ages[n]; if (a === "refused") throw new Error("429"); return a.map(job); } }; };
  const long = from([[0, 1], [5, 9], [20, 21], [30, 31]]);
  assert.equal((await pages(9, 2, long.read, 0)).length, 6);
  assert.equal(long.asked(), 3);
  await assert.rejects(pages(9, 2, from([[0, 1], "refused"]).read, 0), (e) => e instanceof PartlyRead && e.posts.length === 2);
  assert.equal((await pages(9, 2, from([[0, 15], "refused"]).read, 0)).length, 2, "everything recent was read");
  await assert.rejects(pages(9, 2, from(["refused"]).read, 0), (e) => !(e instanceof PartlyRead));
});

test("Pega and Dynatrace: jobs come from the pages they publish", () => {
  const card = (id: number, t: string, place: string) => `<a href="/about/careers/${id}/x" class="l"><span>${t}</span></a><p>Job Category: Eng</p><a href="/about/careers/${id}/x"><span>${t}</span> <b>Location: ${place}</b></a>`;
  assert.deepEqual(parsePega(card(2, "Software Engineer, R&amp;D", "India - Telangana - Hyderabad") + card(1, "Intern", "US - Massachusetts - Waltham")).map((j) => [j.title, j.location, j.url]), [
    ["Software Engineer, R&D", "India - Telangana - Hyderabad", "https://www.pega.com/about/careers/2/x"], ["Intern", "US - Massachusetts - Waltham", "https://www.pega.com/about/careers/1/x"]]);
  assert.throws(() => parsePega("<p>New</p>"), /changed its format/);
  const xml = ["2026-12-21", "2026-10-14"].map((d, i) => `<url><loc>https://www.dynatrace.com/careers/jobs/${i}/</loc><lastmod>${d}T16:00:00.000Z</lastmod></url>`).join("");
  assert.deepEqual(dynatraceJobs(xml, Date.parse("2026-12-10")), ["https://www.dynatrace.com/careers/jobs/0/"]);
  assert.equal(parseJobPosting(`<script type="application/ld+json">{"@type":"JobPosting","title":"Dev","description":"d","jobLocation":[{"@type":"Place","address":"Bengaluru"},{"address":{"@type":"PostalAddress","addressLocality":"Pune"}}]}</script>`).place, "Bengaluru / Pune");
});

test("a site that wasn't read says why", () => {
  const why = (m: string) => failureReason(new Error(m));
  assert.match(why("429"), /too many requests/);
  assert.match(why("403"), /refused/);
  assert.match(why("503"), /problem of its own/);
  assert.match(why("The operation was aborted due to timeout"), /too long/);
  assert.match(why("fetch failed"), /connect/);
  assert.match(failureReason(new PartlyRead([], new Error("429"))), /^Only part .*too many/);
});
