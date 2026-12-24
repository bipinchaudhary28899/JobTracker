// The skills a job description or resume can name, with their spellings. Client-safe and pure.
import { TRACKS } from "@/lib/tracks";

export type SkillGroup = "language" | "frontend" | "backend" | "data" | "cloud" | "ai" | "quality" | "practice" | "other";
export type Skill = {
  name: string;
  group: SkillGroup;
  match: RegExp;
  /** Having this skill also means having these: PostgreSQL is SQL. Only ever true by definition. */
  implies: string[];
};

// name | group | other spellings | implies. "=" before a spelling makes it case-sensitive (Go, not "go").
const LIST = `
JavaScript|language|js,ecmascript,es6,es6+
TypeScript|language|=TS|JavaScript
Python|language|python3
Java|language|core java,java 8,java 11,java 17
Go|language|golang,=Go
C#|language|c sharp
C++|language|cpp
Rust|language|=Rust
Ruby|language|
PHP|language|
Kotlin|language|
Swift|language|=Swift
Scala|language|
SQL|data|
HTML|frontend|html5
CSS|frontend|css3
React|frontend|react.js,reactjs|JavaScript
Next.js|frontend|nextjs|React
Angular|frontend|angularjs,angular.js
Vue|frontend|vue.js,vuejs|JavaScript
Svelte|frontend|sveltekit|JavaScript
React Native|frontend|react-native|React
Redux|frontend|redux toolkit
Tailwind CSS|frontend|tailwind,tailwindcss|CSS
Sass|frontend|scss
Webpack|frontend|
Vite|frontend|=Vite
Accessibility|frontend|a11y,wcag
Web performance|frontend|core web vitals,frontend performance,performance optimization,performance optimisation
Responsive design|frontend|responsive web
Micro frontends|frontend|micro-frontends,microfrontends,micro frontend
Design systems|frontend|design system
Node.js|backend|nodejs,node js,=Node|JavaScript
Express|backend|express.js,expressjs,=Express|Node.js
NestJS|backend|nest.js,nestjs|Node.js,TypeScript
Spring Boot|backend|springboot,spring framework|Java
Django|backend||Python
FastAPI|backend||Python
Flask|backend|=Flask|Python
.NET|backend|dotnet,asp.net
Ruby on Rails|backend|=Rails|Ruby
REST APIs|backend|rest api,restful,rest-based,=REST,restful apis,rest services|APIs
APIs|backend|api
GraphQL|backend||APIs
gRPC|backend|
WebSockets|backend|websocket,socket.io
Server-Sent Events|backend|=SSE
Microservices|backend|microservice,micro-services,micro services
Distributed systems|backend|distributed system,distributed backend
Event-driven architecture|backend|event driven,event-driven
Multi-tenancy|backend|multi-tenant,multitenant
RBAC|backend|role-based access,role based access
OAuth|backend|oauth2,oauth 2.0
JWT|backend|json web token
Prisma|backend|
Kafka|backend|apache kafka|Message queues
RabbitMQ|backend||Message queues
Message queues|backend|message queue,message broker,=SQS,pub/sub,messaging systems
Caching|backend|cache
System design|practice|systems design,system architecture
PostgreSQL|data|postgres,psql|SQL,Relational databases
MySQL|data||SQL,Relational databases
SQL Server|data|mssql,ms sql|SQL,Relational databases
Oracle|data|=Oracle|SQL,Relational databases
Relational databases|data|relational database,rdbms
NoSQL|data|no-sql,non-relational
MongoDB|data|=Mongo|NoSQL
DynamoDB|data||NoSQL
Cassandra|data||NoSQL
Redis|data||Caching
Elasticsearch|data|elastic search,opensearch
PostGIS|data||PostgreSQL
SAP HANA|data|=HANA|SQL
Snowflake|data|
BigQuery|data||SQL
Spark|data|apache spark,pyspark
Airflow|data|apache airflow
Data pipelines|data|data pipeline,=ETL
AWS|cloud|amazon web services
AWS Lambda|cloud|=Lambda|AWS,Serverless
S3|cloud|=S3|AWS
EC2|cloud|=EC2|AWS
CloudFront|cloud||AWS
Azure|cloud|microsoft azure
GCP|cloud|google cloud,google cloud platform
Serverless|cloud|
Docker|cloud|dockerized|Containers
Containers|cloud|containerization,containerisation,containerized
Kubernetes|cloud|k8s|Containers
Terraform|cloud||Infrastructure as code
Infrastructure as code|cloud|=IaC
CI/CD|quality|ci cd,cicd,continuous integration,continuous delivery,continuous deployment
GitHub Actions|quality||CI/CD
Jenkins|quality||CI/CD
Linux|cloud|unix
Nginx|cloud|
Monitoring|quality|observability
Prometheus|quality||Monitoring
Grafana|quality||Monitoring
Datadog|quality||Monitoring
SAP BTP|cloud|
LLMs|ai|llm,large language model,large language models,generative ai,genai,gen ai
OpenAI|ai|gpt|LLMs
RAG|ai|=RAG,retrieval augmented,retrieval-augmented|LLMs
Vector databases|ai|vector database,vector db,vector embeddings,vector engine
Prompt engineering|ai||LLMs
LangChain|ai||LLMs
AI agents|ai|agentic,ai agent|LLMs
Hugging Face|ai|huggingface
Whisper|ai|=Whisper
Machine learning|ai|=ML
PyTorch|ai||Machine learning
TensorFlow|ai||Machine learning
Unit testing|quality|unit test,unit tests,unit-test,unit-testing|Automated testing
Automated testing|quality|test automation,automated tests,testing frameworks
Jest|quality|=Jest|Unit testing
Jasmine|quality|=Jasmine|Unit testing
Cypress|quality|=Cypress|Automated testing
Playwright|quality||Automated testing
Selenium|quality||Automated testing
TDD|quality|test driven,test-driven
Git|quality|=Git,github,gitlab
Code review|practice|code reviews
Agile|practice|scrum
Data structures and algorithms|practice|=DSA,data structures,algorithms
Mentoring|practice|mentor,mentorship
Stakeholder management|practice|
WhatsApp Business API|other|whatsapp business
Google Maps|other|google maps apis
`;

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const BEFORE = "(?<![A-Za-z0-9.@/_-])";
const BEFORE_LOOSE = "(?<![A-Za-z0-9])";
// "Java" must not match in "JavaScript", "C" in "C++", nor "React" in "React Native".
const AFTER = "(?![A-Za-z0-9+#]|\\.[a-z]|-[a-z])";

/** One pattern per spelling, longest first. Lower-case spellings match in any case. */
function pattern(name: string, spellings: string[]) {
  const any = (s: string) => esc(s).replace(/[a-z]/gi, (c) => `[${c.toLowerCase()}${c.toUpperCase()}]`).replace(/ /g, "[ -]");
  const exact = spellings.filter((s) => s.startsWith("=")).map((s) => esc(s.slice(1)));
  // Names that are also everyday words only match as written in the list.
  const loose = [...(exact.length && /^(Go|Swift|Rust|Express|Vite|Flask|Oracle|Jest|Spark|Cypress|Jasmine|Git|Whisper)$/.test(name) ? [] : [name]), ...spellings.filter((s) => !s.startsWith("="))].map(any);
  const alts = [...loose, ...exact].sort((a, b) => b.length - a.length).join("|");
  const tail = name === "React" ? "(?![ -][Nn]ative)" : name === "SQL" ? "(?! [Ss]erver)" : name === "Go" ? "(?![ -]to\\b)" : "";
  return new RegExp(`${name.startsWith(".") ? BEFORE_LOOSE : BEFORE}(?:${alts})${tail}${AFTER}`);
}

export const SKILLS: Skill[] = (() => {
  const out: Skill[] = LIST.trim().split("\n").map((row) => {
    const [name, group, spellings = "", implies = ""] = row.split("|");
    const list = spellings.split(",").map((s) => s.trim()).filter(Boolean);
    return { name, group: group as SkillGroup, match: pattern(name, list), implies: implies.split(",").map((s) => s.trim()).filter(Boolean) };
  });
  // Skills of the other career tracks (Figma, Tally, SEO...), so the matcher works beyond software.
  const known = new Set(out.map((s) => s.name.toLowerCase()));
  for (const name of new Set(TRACKS.flatMap((t) => t.skills))) {
    if (known.has(name.toLowerCase()) || out.some((s) => s.match.test(name))) continue;
    const single = name.length <= 2;
    out.push({ name, group: "other", match: single ? new RegExp(`${BEFORE}${esc(name)}${AFTER}`) : pattern(name, []), implies: [] });
  }
  return out;
})();
const BY_NAME = new Map(SKILLS.map((s) => [s.name, s]));
export const skillNamed = (name: string) => BY_NAME.get(name);

/** Slashes join two skills ("React/Angular"), so read them as separate words, but keep CI/CD and A/B. */
const spaced = (text: string) => text.replace(/(\w{3,})\/(?=\w{3,})/g, "$1 / ");

// A comparison asks about the same few hundred lines again and again.
const seen = new Map<string, Skill[]>();

/** Skills named in a text, in order of appearance. */
export function skillsIn(text: string): Skill[] {
  const known = seen.get(text);
  if (known) return known;
  const t = spaced(text);
  const found = SKILLS.map((s) => ({ s, at: t.search(s.match) })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at).map((x) => x.s);
  if (seen.size >= 2000) seen.clear();
  seen.set(text, found);
  return found;
}

/** Every skill that follows from having `name`, itself included. */
export function closure(name: string): string[] {
  const out = new Set<string>();
  const go = (n: string) => {
    if (out.has(n)) return;
    out.add(n);
    BY_NAME.get(n)?.implies.forEach(go);
  };
  go(name);
  return [...out];
}
