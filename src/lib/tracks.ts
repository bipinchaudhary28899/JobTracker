// Career tracks make JobTracker usable for any kind of job search.
// Client-safe: no server imports.

export type RoundCategory = "screen" | "assessment" | "core" | "final";

/** Every interview round type any track can use. */
export const ROUND_LIBRARY = {
  recruiter_screen: { label: "Recruiter screening", short: "Screen", category: "screen" },
  online_assessment: { label: "Online assessment", short: "OA", category: "assessment" },
  take_home: { label: "Take-home assignment", short: "Take-home", category: "assessment" },
  dsa: { label: "DSA round", short: "DSA", category: "core" },
  machine_coding: { label: "Machine coding", short: "Machine coding", category: "core" },
  lld: { label: "LLD round", short: "LLD", category: "core" },
  hld: { label: "HLD / system design", short: "HLD", category: "core" },
  technical: { label: "Technical interview", short: "Technical", category: "core" },
  skills_interview: { label: "Skills / functional interview", short: "Skills", category: "core" },
  case_study: { label: "Case study", short: "Case", category: "core" },
  portfolio_review: { label: "Portfolio review", short: "Portfolio", category: "core" },
  presentation: { label: "Presentation", short: "Presentation", category: "core" },
  panel: { label: "Panel interview", short: "Panel", category: "core" },
  hiring_manager: { label: "Hiring manager", short: "HM", category: "final" },
  hr: { label: "HR discussion", short: "HR", category: "final" },
} as const satisfies Record<string, { label: string; short: string; category: RoundCategory }>;

export type RoundKey = keyof typeof ROUND_LIBRARY;
export const ROUND_KEYS = Object.keys(ROUND_LIBRARY) as [RoundKey, ...RoundKey[]];
export const CORE_ROUNDS = ROUND_KEYS.filter((k) => ROUND_LIBRARY[k].category === "core");

type Track = {
  key: string;
  label: string;
  /** Short description for sign-up. */
  blurb: string;
  roles: string[];
  skillLabel: string;
  skills: string[];
  rounds: RoundKey[];
  /** What "core" rounds are called in analytics. */
  coreRoundLabel: string;
  topics: string[];
  prepPlaceholder: string;
};

const BUSINESS_ROUNDS: RoundKey[] = [
  "recruiter_screen", "online_assessment", "skills_interview", "case_study", "presentation", "panel", "hiring_manager", "hr",
];

export const TRACKS: Track[] = [
  {
    key: "software",
    label: "Software Engineering",
    blurb: "SDE, backend, frontend, full stack, DevOps, mobile",
    roles: [
      "SDE 1", "SDE 2", "SDE 3", "Software Engineer", "Backend Engineer", "Frontend Engineer", "Full Stack Developer",
      "Node.js Developer", "React.js Developer", "Java Developer", "Python Developer", "Mobile Developer",
      "Data Engineer", "AI Engineer", "Machine Learning Engineer", "DevOps Engineer", "Cloud Engineer",
      "Platform Engineer", "Engineering Manager",
    ],
    skillLabel: "Tech stack",
    skills: [
      "JavaScript", "TypeScript", "Node.js", "Express", "NestJS", "React", "Next.js", "Angular", "Vue", "Java",
      "Spring Boot", "Python", "Django", "FastAPI", "Go", "C#", ".NET", "Kotlin", "Swift", "PostgreSQL", "MySQL",
      "MongoDB", "Redis", "Kafka", "GraphQL", "Docker", "Kubernetes", "AWS", "Azure", "GCP", "Microservices",
      "System Design", "DSA",
    ],
    rounds: ["recruiter_screen", "online_assessment", "dsa", "machine_coding", "lld", "hld", "technical", "hiring_manager", "hr"],
    coreRoundLabel: "Technical interview",
    topics: [
      "Arrays", "Strings", "Hashing", "Two pointers", "Sliding window", "Binary search", "Linked lists", "Trees",
      "Graphs", "BFS/DFS", "Dynamic programming", "Heaps", "Tries", "Greedy", "OOP", "Design patterns", "SOLID",
      "Concurrency", "REST API design", "Databases", "Indexing", "Caching", "Rate limiter", "URL shortener",
      "Message queues", "Microservices", "Scalability", "React", "Node.js internals", "JavaScript", "SQL", "Behavioural",
    ],
    prepPlaceholder: "Solved 4 graph problems on LeetCode",
  },
  {
    key: "data",
    label: "Data & Analytics",
    blurb: "Data analyst, data scientist, BI, ML",
    roles: ["Data Analyst", "Business Analyst", "Data Scientist", "BI Developer", "Analytics Engineer", "ML Engineer", "Data Engineer", "Research Analyst"],
    skillLabel: "Tools & skills",
    skills: ["SQL", "Python", "R", "Excel", "Power BI", "Tableau", "Looker", "Statistics", "A/B testing", "Pandas", "Machine learning", "Spark", "dbt", "Snowflake", "BigQuery"],
    rounds: ["recruiter_screen", "online_assessment", "take_home", "technical", "case_study", "hiring_manager", "hr"],
    coreRoundLabel: "Technical / case round",
    topics: ["SQL joins", "Window functions", "Statistics", "Probability", "A/B testing", "Product metrics", "Dashboards", "Python", "Machine learning", "Case study", "Behavioural"],
    prepPlaceholder: "Practised 10 SQL window-function questions",
  },
  {
    key: "design",
    label: "Design",
    blurb: "UI/UX, product, visual, graphic design",
    roles: ["UI/UX Designer", "Product Designer", "UX Researcher", "Visual Designer", "Graphic Designer", "Interaction Designer", "Design Lead"],
    skillLabel: "Tools & skills",
    skills: ["Figma", "Sketch", "Adobe XD", "Photoshop", "Illustrator", "Prototyping", "User research", "Wireframing", "Design systems", "Usability testing", "Motion design"],
    rounds: ["recruiter_screen", "portfolio_review", "take_home", "presentation", "panel", "hiring_manager", "hr"],
    coreRoundLabel: "Portfolio / design round",
    topics: ["Portfolio walkthrough", "Design critique", "Whiteboard challenge", "User research", "Accessibility", "Design systems", "Prototyping", "Behavioural"],
    prepPlaceholder: "Updated two case studies in my portfolio",
  },
  {
    key: "product",
    label: "Product Management",
    blurb: "PM, APM, product owner, program manager",
    roles: ["Associate Product Manager", "Product Manager", "Senior Product Manager", "Product Owner", "Program Manager", "Product Analyst"],
    skillLabel: "Skills",
    skills: ["Roadmapping", "User research", "Metrics", "SQL", "A/B testing", "Prioritisation", "Jira", "Stakeholder management", "Go-to-market", "Agile"],
    rounds: ["recruiter_screen", "case_study", "skills_interview", "presentation", "panel", "hiring_manager", "hr"],
    coreRoundLabel: "Product / case round",
    topics: ["Product sense", "Estimation", "Metrics", "Prioritisation", "Root-cause analysis", "Strategy", "Execution", "Behavioural"],
    prepPlaceholder: "Did two product-sense mock interviews",
  },
  {
    key: "marketing",
    label: "Marketing & Growth",
    blurb: "Digital, content, performance, brand, growth",
    roles: ["Marketing Executive", "Digital Marketer", "Content Writer", "SEO Specialist", "Performance Marketer", "Brand Manager", "Growth Manager", "Social Media Manager"],
    skillLabel: "Skills",
    skills: ["SEO", "SEM", "Google Ads", "Meta Ads", "Content writing", "Copywriting", "Email marketing", "Analytics", "CRM", "Social media", "Branding"],
    rounds: BUSINESS_ROUNDS,
    coreRoundLabel: "Functional round",
    topics: ["Campaign planning", "Channel strategy", "Metrics", "Copy test", "Case study", "Behavioural"],
    prepPlaceholder: "Prepared a campaign case study",
  },
  {
    key: "sales",
    label: "Sales & Business Development",
    blurb: "Inside sales, BD, account management, customer success",
    roles: ["Sales Executive", "Business Development Executive", "Account Manager", "Inside Sales Rep", "Customer Success Manager", "Key Account Manager"],
    skillLabel: "Skills",
    skills: ["Prospecting", "Negotiation", "CRM", "Salesforce", "Lead generation", "Cold calling", "Presentation", "Account management"],
    rounds: BUSINESS_ROUNDS,
    coreRoundLabel: "Functional round",
    topics: ["Role play", "Objection handling", "Pipeline", "Targets", "Negotiation", "Behavioural"],
    prepPlaceholder: "Practised a sales role-play pitch",
  },
  {
    key: "finance",
    label: "Finance & Accounting",
    blurb: "Analyst, accountant, audit, banking",
    roles: ["Financial Analyst", "Accountant", "Audit Associate", "Investment Banking Analyst", "Credit Analyst", "Tax Associate", "FP&A Analyst"],
    skillLabel: "Skills",
    skills: ["Excel", "Financial modelling", "Valuation", "Accounting", "Tally", "SAP", "GST", "Audit", "Power BI", "Forecasting"],
    rounds: BUSINESS_ROUNDS,
    coreRoundLabel: "Technical / case round",
    topics: ["Accounting", "Valuation", "Financial modelling", "Excel test", "Case study", "Behavioural"],
    prepPlaceholder: "Built a DCF model for practice",
  },
  {
    key: "operations",
    label: "Operations, HR & Admin",
    blurb: "Operations, HR, recruiting, supply chain, admin",
    roles: ["Operations Executive", "HR Executive", "Recruiter", "Supply Chain Analyst", "Admin Executive", "Project Coordinator"],
    skillLabel: "Skills",
    skills: ["Excel", "Process improvement", "Recruiting", "Payroll", "Vendor management", "Logistics", "Communication", "ERP"],
    rounds: BUSINESS_ROUNDS,
    coreRoundLabel: "Functional round",
    topics: ["Process", "Scenario questions", "Excel test", "Case study", "Behavioural"],
    prepPlaceholder: "Prepared answers for scenario questions",
  },
  {
    key: "general",
    label: "Other / General",
    blurb: "Any other kind of job",
    roles: ["Executive", "Associate", "Analyst", "Specialist", "Coordinator", "Manager", "Intern"],
    skillLabel: "Skills",
    skills: ["Communication", "Excel", "Teamwork", "Problem solving", "Customer service", "Leadership"],
    rounds: BUSINESS_ROUNDS,
    coreRoundLabel: "Main interview",
    topics: ["Introduction", "Scenario questions", "Role knowledge", "Behavioural"],
    prepPlaceholder: "Practised common interview questions",
  },
];

export const TRACK_KEYS = TRACKS.map((t) => t.key) as [string, ...string[]];
export const getTrack = (key: string | null | undefined) => TRACKS.find((t) => t.key === key) ?? TRACKS[TRACKS.length - 1];

export const roundMeta = (key: string) =>
  (ROUND_LIBRARY as Record<string, { label: string; short: string; category: RoundCategory }>)[key] ??
  { label: key.replace(/_/g, " "), short: key, category: "core" as RoundCategory };

/** Groups role categories for comparison. Software gets backend/full-stack families. */
export function roleGroup(track: string, category: string | null, title: string): string {
  if (track !== "software") return category || "Uncategorised";
  const s = `${category ?? ""} ${title}`.toLowerCase();
  if (/full.?stack|mern|mean/.test(s)) return "Full Stack";
  if (/front.?end|react|ui engineer/.test(s)) return "Frontend";
  if (/back.?end|node|java|python|golang|platform/.test(s)) return "Backend";
  if (/data|ml|machine learning|\bai\b/.test(s)) return "Data / AI";
  if (/devops|cloud|sre/.test(s)) return "DevOps / Cloud";
  if (/mobile|android|ios/.test(s)) return "Mobile";
  return "General SDE";
}
