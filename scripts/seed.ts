// Seeds two demo students with realistic job-search history.
//   npm run db:seed
// Demo logins (local development only):
//   aarav@demo.careerquest.dev / CareerQuest#2026
//   priya@demo.careerquest.dev / CareerQuest#2026
import bcrypt from "bcryptjs";
import { config } from "dotenv";
import { Client } from "pg";
import { roundMeta } from "../src/lib/tracks";

config({ path: ".env.local" });

const PASSWORD = process.env.SEED_PASSWORD ?? "CareerQuest#2026";
const TZ = "Asia/Kolkata";

// Deterministic PRNG so the demo looks the same on every machine.
function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const COMPANIES = [
  ["Razorpay", "https://razorpay.com", "Bengaluru"], ["Swiggy", "https://swiggy.com", "Bengaluru"],
  ["Zomato", "https://zomato.com", "Gurugram"], ["CRED", "https://cred.club", "Bengaluru"],
  ["Flipkart", "https://flipkart.com", "Bengaluru"], ["PhonePe", "https://phonepe.com", "Pune"],
  ["Meesho", "https://meesho.com", "Bengaluru"], ["Atlassian", "https://atlassian.com", "Bengaluru"],
  ["Microsoft", "https://microsoft.com", "Hyderabad"], ["Amazon", "https://amazon.jobs", "Bengaluru"],
  ["Google", "https://careers.google.com", "Bengaluru"], ["Adobe", "https://adobe.com", "Noida"],
  ["Salesforce", "https://salesforce.com", "Hyderabad"], ["Uber", "https://uber.com", "Bengaluru"],
  ["Postman", "https://postman.com", "Bengaluru"], ["Freshworks", "https://freshworks.com", "Chennai"],
  ["Zoho", "https://zoho.com", "Chennai"], ["Paytm", "https://paytm.com", "Noida"],
  ["Groww", "https://groww.in", "Bengaluru"], ["Zerodha", "https://zerodha.com", "Bengaluru"],
  ["BrowserStack", "https://browserstack.com", "Mumbai"], ["Juspay", "https://juspay.in", "Bengaluru"],
  ["Myntra", "https://myntra.com", "Bengaluru"], ["InMobi", "https://inmobi.com", "Bengaluru"],
  ["Chargebee", "https://chargebee.com", "Chennai"], ["Rubrik", "https://rubrik.com", "Bengaluru"],
  ["Intuit", "https://intuit.com", "Bengaluru"], ["Walmart Global Tech", "https://walmart.com", "Bengaluru"],
  ["Thoughtworks", "https://thoughtworks.com", "Pune"], ["Nagarro", "https://nagarro.com", "Gurugram"],
  ["Hasura", "https://hasura.io", "Remote"], ["Groq", "https://groq.com", "Remote"],
] as const;

const ROLES = [
  ["SDE 2", "SDE 2", "Mid-level", ["Java", "Spring Boot", "AWS", "DSA", "System Design"]],
  ["Software Engineer II", "Software Engineer", "Mid-level", ["TypeScript", "Node.js", "PostgreSQL", "AWS"]],
  ["Backend Engineer", "Backend Engineer", "Mid-level", ["Node.js", "Express", "PostgreSQL", "Redis", "Kafka"]],
  ["Full Stack Developer", "Full Stack Developer", "Mid-level", ["React", "Node.js", "MongoDB", "TypeScript"]],
  ["Senior Software Engineer", "Software Engineer", "Senior", ["Go", "Kubernetes", "GCP", "System Design"]],
  ["Node.js Developer", "Node.js Developer", "Mid-level", ["Node.js", "NestJS", "PostgreSQL", "Docker"]],
  ["Frontend Engineer", "Frontend Engineer", "Mid-level", ["React", "Next.js", "TypeScript"]],
  ["SDE 1", "SDE 1", "Junior", ["Java", "DSA", "MySQL"]],
  ["Platform Engineer", "Platform Engineer", "Mid-level", ["Go", "Kubernetes", "AWS", "Docker"]],
  ["AI Engineer", "AI Engineer", "Mid-level", ["Python", "FastAPI", "PostgreSQL", "AWS"]],
] as const;

// Path an application takes to reach its final status.
const PATHS: Record<string, string[]> = {
  applied: ["applied"],
  resume_viewed: ["applied", "resume_viewed"],
  recruiter_contacted: ["applied", "resume_viewed", "recruiter_contacted"],
  online_assessment: ["applied", "recruiter_contacted", "online_assessment"],
  interview_scheduled: ["applied", "recruiter_contacted", "online_assessment", "interview_scheduled"],
  interview_completed: ["applied", "recruiter_contacted", "interview_scheduled", "interview_completed"],
  offer: ["applied", "recruiter_contacted", "online_assessment", "interview_scheduled", "interview_completed", "offer"],
  rejected_early: ["applied", "rejected"],
  rejected_after_oa: ["applied", "recruiter_contacted", "online_assessment", "rejected"],
  rejected_after_interview: ["applied", "recruiter_contacted", "interview_scheduled", "interview_completed", "rejected"],
  no_response: ["applied", "no_response"],
  withdrawn: ["applied", "recruiter_contacted", "withdrawn"],
  saved: ["saved"],
  interested: ["interested"],
};


const TOPICS = ["Arrays", "Graphs", "Dynamic programming", "Trees", "Sliding window", "Binary search", "Heaps",
  "OOP", "Design patterns", "REST API design", "Databases", "Caching", "Rate limiter", "URL shortener",
  "Message queues", "Node.js internals", "React", "SQL", "Concurrency", "Behavioural"];
const QUESTIONS: Record<string, string[]> = {
  online_assessment: ["2 DSA problems on HackerRank (sliding window, DP) in 90 min", "3 questions on CodeSignal: arrays, graphs, SQL"],
  dsa: ["Number of islands; LRU cache", "Merge k sorted lists; longest substring without repeats", "Course schedule (topological sort)"],
  machine_coding: ["Build a parking lot system in 90 min", "Implement a rate-limited job queue"],
  lld: ["Design BookMyShow seat booking", "Design a splitwise-style expense sharer"],
  hld: ["Design a URL shortener at 10k RPS", "Design a notification service", "Design WhatsApp group messaging"],
  technical: ["Deep dive on my Samagam microservices project", "Node.js event loop, Postgres indexing, caching strategy"],
  hiring_manager: ["Ownership stories, conflict with a teammate, why this team"],
  hr: ["Notice period, expected CTC, relocation"],
  recruiter_screen: ["Current CTC, notice period, tech stack fit"],
};

type Rnd = { type: string; outcome: string };
/** Interview rounds implied by an application's status path. */
function roundsFor(path: string[], level: string, r: () => number): Rnd[] {
  const out: Rnd[] = [];
  const last = path[path.length - 1];
  const rejected = last === "rejected";
  if (path.includes("recruiter_contacted")) out.push({ type: "recruiter_screen", outcome: "passed" });
  if (path.includes("online_assessment")) {
    const after = path.indexOf("online_assessment") < path.length - 1;
    out.push({ type: "online_assessment", outcome: !after ? (r() < 0.5 ? "scheduled" : "completed") : path[path.indexOf("online_assessment") + 1] === "rejected" ? "failed" : "passed" });
  }
  if (path.includes("interview_scheduled")) {
    const tech = level === "Junior" ? ["dsa", "technical"] : r() < 0.5 ? ["dsa", "lld", "hld"] : ["dsa", "machine_coding", "hld"];
    const completed = path.includes("interview_completed");
    tech.forEach((t, i) => {
      let outcome = "passed";
      if (!completed) outcome = i === 0 ? "scheduled" : "";
      else if (rejected && i === tech.length - 1) outcome = "failed";
      else if (!rejected && last === "interview_completed" && i === tech.length - 1) outcome = "completed";
      if (outcome) out.push({ type: t, outcome });
    });
    if (last === "offer") out.push({ type: "hiring_manager", outcome: "passed" }, { type: "hr", outcome: "passed" });
  }
  return out;
}

type Profile = {
  email: string; name: string; seed: number; days: number; apps: number;
  weights: Record<string, number>; portalWeights: [string, number][];
};

const PROFILES: Profile[] = [
  {
    email: "aarav@demo.careerquest.dev", name: "Aarav Sharma", seed: 7, days: 330, apps: 92,
    weights: {
      applied: 22, resume_viewed: 7, recruiter_contacted: 5, online_assessment: 4, interview_scheduled: 3,
      interview_completed: 2, offer: 2, rejected_early: 12, rejected_after_oa: 4, rejected_after_interview: 4,
      no_response: 14, withdrawn: 2, saved: 7, interested: 4,
    },
    portalWeights: [["LinkedIn Jobs", 34], ["Naukri", 24], ["Instahyre", 10], ["Wellfound", 6], ["Cutshort", 5],
      ["Amazon Jobs", 4], ["Microsoft Careers", 3], ["Google Careers", 3], ["Hirist", 4], ["YC Work at a Startup", 3], ["Atlassian Careers", 2], ["Indeed", 2]],
  },
  {
    email: "priya@demo.careerquest.dev", name: "Priya Nair", seed: 99, days: 120, apps: 28,
    weights: {
      applied: 10, resume_viewed: 3, recruiter_contacted: 2, online_assessment: 2, interview_scheduled: 1,
      interview_completed: 1, offer: 0, rejected_early: 4, rejected_after_oa: 1, rejected_after_interview: 1,
      no_response: 5, withdrawn: 0, saved: 3, interested: 2,
    },
    portalWeights: [["LinkedIn Jobs", 40], ["Wellfound", 20], ["Instahyre", 20], ["Naukri", 20]],
  },
];

function pickWeighted<T extends string>(r: () => number, entries: [T, number][]): T {
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let x = r() * total;
  for (const [k, w] of entries) if ((x -= w) < 0) return k;
  return entries[entries.length - 1][0];
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);

async function seedProfile(c: Client, p: Profile, hash: string) {
  const r = rng(p.seed);
  const { rows } = await c.query<{ id: string }>("select auth_create_user($1,$2,$3) as id", [p.email, p.name, hash]);
  const uid = rows[0].id;
  await c.query("update users set timezone = $2 where id = $1", [uid, TZ]);

  const portals = new Map(
    (await c.query<{ id: string; name: string }>("select id, name from portals where user_id = $1", [uid])).rows.map((x) => [x.name, x.id]),
  );
  const resumes = (await c.query<{ id: string }>("select id from resume_versions where user_id = $1", [uid])).rows.map((x) => x.id);

  const now = new Date();
  const todayLocal = new Date(new Date().toLocaleString("en-US", { timeZone: TZ }));
  const today = new Date(Date.UTC(todayLocal.getFullYear(), todayLocal.getMonth(), todayLocal.getDate()));
  const at = (day: Date, hour: number) =>
    // hour in IST -> UTC
    new Date(day.getTime() + (hour - 5.5) * 3_600_000);

  // Day activity plan: weekdays busier, a few quiet stretches, and an
  // unbroken streak over the last 12 days.
  const activeDays: Date[] = [];
  for (let i = p.days; i >= 0; i--) {
    const d = addDays(today, -i);
    const dow = d.getUTCDay();
    const inBreak = (i > 200 && i < 214) || (i > 95 && i < 101);
    let chance = dow === 0 ? 0.35 : dow === 6 ? 0.5 : 0.78;
    if (inBreak) chance = 0.05;
    if (i <= 12) chance = 1;
    if (r() < chance) activeDays.push(d);
  }

  // Applications spread over the active days in the last ~6 months.
  const recentDays = activeDays.filter((d) => (today.getTime() - d.getTime()) / 86_400_000 <= Math.min(p.days, 180));
  const statusEntries = Object.entries(p.weights) as [string, number][];
  const insertedApps: { id: string; day: Date; company: string; portal: string | null }[] = [];

  for (let i = 0; i < p.apps; i++) {
    const day = recentDays[Math.floor(r() * recentDays.length)];
    const [company, site, city] = COMPANIES[Math.floor(r() * COMPANIES.length)];
    const [title, category, level, stack] = ROLES[Math.floor(r() * ROLES.length)];
    const pathKey = pickWeighted(r, statusEntries);
    const ageDays = (today.getTime() - day.getTime()) / 86_400_000;
    // Recent applications should not already be "no response".
    const path = pathKey === "no_response" && ageDays < 21 ? PATHS.applied : PATHS[pathKey];
    const status = path[path.length - 1];
    const portalName = pickWeighted(r, p.portalWeights);
    const portalId = portals.get(portalName) ?? null;
    const min = Math.round(12 + r() * 14);
    const mode = city === "Remote" ? "Remote" : r() < 0.55 ? "Hybrid" : "On-site";
    const submitted = !["saved", "interested"].includes(status);
    const followUp = submitted && ["applied", "resume_viewed", "recruiter_contacted", "online_assessment", "interview_scheduled"].includes(status) && r() < 0.6
      ? iso(addDays(today, Math.floor(r() * 12) - 3)) : null;

    const { rows: [app] } = await c.query<{ id: string }>(
      `insert into applications (user_id, portal_id, resume_version_id, company, title, role_category, job_level,
         job_url, company_website, location, work_mode, employment_type, experience_min, experience_max,
         salary_min_lpa, salary_max_lpa, tech_stack, date_applied, status, status_updated_at,
         recruiter_name, recruiter_email, notes, next_follow_up, created_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'Full-time',$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)
       returning id`,
      [uid, portalId, resumes[Math.floor(r() * resumes.length)] ?? null, company, title, category, level,
        `${site}/careers/${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, site, city, mode,
        level === "Junior" ? 0 : level === "Senior" ? 5 : 2, level === "Junior" ? 2 : level === "Senior" ? 9 : 5,
        min, min + Math.round(6 + r() * 14), stack as unknown as string[], submitted ? iso(day) : null, status,
        addDays(at(day, 11), Math.min(path.length * 4, Math.max(ageDays - 1, 0))),
        path.includes("recruiter_contacted") ? ["Neha Gupta", "Rohan Mehta", "Ananya Iyer", "Karan Singh"][Math.floor(r() * 4)] : null,
        path.includes("recruiter_contacted") ? `talent@${new URL(site).hostname.replace("www.", "")}` : null,
        status === "offer" ? "Offer call scheduled; negotiate on base." : null,
        followUp, at(day, 10)],
    );
    insertedApps.push({ id: app.id, day, company, portal: portalId });

    // Status history: spread the steps across the days after applying.
    let t = at(day, 11);
    for (let s = 0; s < path.length; s++) {
      if (s > 0) t = addDays(t, Math.max(1, Math.round(r() * Math.min(6, Math.max(ageDays / path.length, 1)))));
      if (t > now) t = new Date(now.getTime() - (path.length - s) * 3_600_000);
      await c.query(
        "insert into status_events (user_id, application_id, from_status, to_status, changed_at) values ($1,$2,$3,$4,$5)",
        [uid, app.id, s === 0 ? null : path[s - 1], path[s], t],
      );
    }
    // Interview rounds, spaced out after applying; future ones stay "scheduled".
    let rt = addDays(at(day, 15), 3);
    for (const rd of roundsFor(path, level, r)) {
      rt = addDays(rt, 2 + Math.floor(r() * 5));
      const future = rd.outcome === "scheduled" ? addDays(now, 1 + Math.floor(r() * 6)) : rt > now ? new Date(now.getTime() - 3_600_000) : rt;
      const qs = QUESTIONS[rd.type];
      const picks = [...TOPICS].sort(() => r() - 0.5).slice(0, 2 + Math.floor(r() * 2));
      const { rows: [round] } = await c.query<{ id: string }>(
        `insert into interview_rounds (user_id, application_id, round_type, scheduled_at, outcome, difficulty, topics,
           questions, performance_notes, feedback)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,
        [uid, app.id, rd.type, future, rd.outcome, rd.type === "recruiter_screen" ? 1 : 2 + Math.floor(r() * 4),
          rd.type === "recruiter_screen" || rd.type === "hr" ? [] : picks, qs[Math.floor(r() * qs.length)],
          rd.outcome === "failed" ? "Got stuck on the follow-up optimisation; ran short on time." : rd.outcome === "passed" ? "Explained trade-offs clearly; finished with time to spare." : null,
          rd.outcome === "passed" && r() < 0.5 ? "Positive: strong fundamentals." : rd.outcome === "failed" ? "Needs deeper system design depth." : null],
      );
      if (["completed", "passed", "failed"].includes(rd.outcome)) {
        const isOa = rd.type === "online_assessment";
        await c.query(
          "insert into activities (user_id, type, title, occurred_at, application_id, interview_round_id, is_auto) values ($1,$2,$3,$4,$5,$6,true)",
          [uid, isOa ? "assessment" : "interview", `${isOa ? "Completed" : "Attended"} ${roundMeta(rd.type).label} at ${company}`, future, app.id, round.id],
        );
      }
    }

    await c.query(
      "insert into activities (user_id, type, title, quantity, occurred_at, application_id, portal_id, is_auto) values ($1,$2,$3,1,$4,$5,$6,true)",
      [uid, submitted ? "applied" : status === "saved" ? "saved_job" : "saved_job",
        submitted ? `Applied to ${company} — ${title}` : `Saved ${company} — ${title}`, at(day, 11 + r() * 6), app.id, portalId],
    );
  }

  // Everyday activities on active days.
  const portalVisits = new Map<string, { visits: number; first: Date; last: Date; jobs: number }>();
  const portalNames = p.portalWeights.map(([n]) => n);
  for (const day of activeDays) {
    const n = 1 + Math.floor(r() * (day.getUTCDay() % 6 === 0 ? 2 : 4));
    for (let k = 0; k < n; k++) {
      const roll = r();
      const portal = portalNames[Math.floor(r() * portalNames.length)];
      const pid = portals.get(portal) ?? null;
      let type: string; let title: string; let qty = 1; let mins: number | null = null;
      if (roll < 0.34) { type = "explored_portal"; mins = 15 + Math.floor(r() * 50); title = `Explored ${portal} for ${mins} minutes`; }
      else if (roll < 0.56) { type = "searched_jobs"; qty = 2 + Math.floor(r() * 8); title = `Found ${qty} relevant jobs on ${portal}`; }
      else if (roll < 0.66) { type = "followed_up"; title = "Followed up with a recruiter on LinkedIn"; }
      else if (roll < 0.74) { type = "recruiter_outreach"; title = "Sent a referral request to an engineer"; }
      else if (roll < 0.9) { type = "interview_prep"; mins = 30 + Math.floor(r() * 90); title = ["Solved 3 LeetCode mediums (graphs)", "Revised system design: rate limiter", "Practised LLD: parking lot", "Mock DSA round with a friend", "Read about Kafka internals"][Math.floor(r() * 5)]; }
      else if (roll < 0.95) { type = "resume_update"; title = ["Tailored resume for backend roles", "Added metrics to resume bullet points"][Math.floor(r() * 2)]; }
      else { type = "profile_update"; title = ["Updated GitHub README for side project", "Added a new project to portfolio", "Refreshed LinkedIn headline and skills"][Math.floor(r() * 3)]; }
      const ts = at(day, 9 + r() * 12);
      if (ts > now) continue;
      await c.query(
        "insert into activities (user_id, type, title, quantity, duration_minutes, occurred_at, portal_id) values ($1,$2,$3,$4,$5,$6,$7)",
        [uid, type, title, qty, mins, ts, ["explored_portal", "searched_jobs"].includes(type) ? pid : null],
      );
      if (pid && (type === "explored_portal" || type === "searched_jobs")) {
        const v = portalVisits.get(pid) ?? { visits: 0, first: day, last: day, jobs: 0 };
        if (type === "explored_portal") v.visits++;
        if (type === "searched_jobs") v.jobs += qty;
        v.first = day < v.first ? day : v.first;
        v.last = day > v.last ? day : v.last;
        portalVisits.set(pid, v);
      }
    }
  }
  for (const [pid, v] of portalVisits)
    await c.query(
      "update portals set visits = $2, jobs_discovered = $3, first_explored = $4, last_visited = $5 where id = $1",
      [pid, v.visits, v.jobs, iso(v.first), iso(v.last)],
    );
  await c.query("update portals set is_favorite = true where user_id = $1 and name in ('LinkedIn Jobs','Naukri','Instahyre')", [uid]);
  console.log(`seeded ${p.name}: ${insertedApps.length} applications, ${activeDays.length} active days`);
}

async function main() {
  const c = new Client({ connectionString: process.env.DATABASE_ADMIN_URL });
  await c.connect();
  const hash = await bcrypt.hash(PASSWORD, 12);
  await c.query("begin");
  // Remove old demo students first, while foreign keys still cascade (replica mode
  // below disables the FK triggers, which would leave their rows orphaned).
  await c.query("delete from users where email = any($1::text[])", [PROFILES.map((p) => p.email)]);
  // Seed runs as the owner and writes history directly, so skip the
  // status-log trigger (it would stamp every event with now()).
  await c.query("set local session_replication_role = replica");
  for (const p of PROFILES) await seedProfile(c, p, hash);
  await c.query("commit");
  await c.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
