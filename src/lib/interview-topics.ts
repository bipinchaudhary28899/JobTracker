// Finds the technical topic a question or a piece of feedback is about. Client-safe: no server imports.

// Most specific first: a question is filed under the first topic that matches it.
const RULES: [string, RegExp][] = [
  ["URL shortener", /\burl shortener\b|\btiny ?url\b/i],
  ["Rate limiter", /\brate[- ]?limit/i],
  ["System design", /\bsystem design\b|\bhld\b|\bhigh[- ]level design\b|\bdesign (?:an? |the )?(?:\w+[- ]){0,3}(?:system|service|platform|app|architecture)\b|\b(?:whatsapp|uber|netflix|instagram|twitter|bookmyshow)\b.*\bdesign\b|\bdesign (?:whatsapp|uber|netflix|instagram|twitter|bookmyshow)\b/i],
  ["Low-level design", /\blld\b|\blow[- ]level design\b|\bparking lot\b|\bclass diagram\b/i],
  ["Design patterns", /\bdesign patterns?\b|\bsingleton\b|\bfactory pattern\b|\bobserver pattern\b/i],
  ["SOLID", /\bSOLID\b/],
  ["Dynamic programming", /\bdynamic programming\b|\bDP\b|\bknapsack\b|\bcoin change\b|\blongest (?:common|increasing) subsequence\b/],
  ["Sliding window", /\bsliding window\b|\blongest substring\b/i],
  ["Two pointers", /\btwo[- ]pointers?\b|\btwo sum\b|\b3 ?sum\b/i],
  ["Binary search", /\bbinary search\b/i],
  ["Linked lists", /\blinked lists?\b|\bsorted lists\b|\blru\b/i],
  ["Graphs", /\bgraphs?\b|\btopological\b|\bnumber of islands\b|\bdijkstra\b|\bcourse schedule\b/i],
  ["BFS/DFS", /\bbfs\b|\bdfs\b|\b(?:breadth|depth)[- ]first\b/i],
  ["Trees", /\bbinary trees?\b|\bbst\b|\btree traversal\b|\btrees\b/i],
  ["Heaps", /\bheaps?\b|\bpriority queue\b|\btop k\b/i],
  ["Tries", /\btries\b|\btrie\b/i],
  ["React", /\bReact(?:\.?js)?\b|\buse(?:Effect|State|Memo|Callback|Ref|Reducer|Context)\b|\breact(?:\.?js| hooks?| component| fiber| query)\b|\bvirtual dom\b|\bredux\b|\breconciliation\b|\bcontrolled components?\b/],
  ["Next.js", /\bnext\.?js\b|\bserver components?\b|\bserver[- ]side rendering\b|\bSSR\b|\bISR\b/i],
  ["TypeScript", /\btypescript\b|\btype (?:guards?|narrowing)\b|\bgenerics\b|\binterface (?:vs|and|or) type\b|\btype (?:vs|and|or) interface\b/i],
  ["Node.js", /\bnode(?:\.?js)?\b|\bexpress(?:\.?js)\b|\bmiddlewares?\b|\bworker threads?\b|\bcluster module\b|\blibuv\b|\bnestjs\b|\bstreams?\b.*\bbackpressure\b/i],
  ["JavaScript", /\bjava ?script\b|\bclosures?\b|\bevent loop\b|\bhoisting\b|\bpromises?\b|\basync\/?\s?await\b|\bprototyp(?:e|al)\b|\bdebounc|\bthrottl|\bcurrying\b|\bpolyfills?\b|\bmicro ?tasks?\b|\bset ?timeout\b|\b(?:var|let),? (?:and|vs|or)?\s?(?:let|const)\b|\bevent delegation\b/i],
  ["CSS and HTML", /\bcss\b|\bflexbox\b|\bhtml5?\b|\bcss grid\b|\btailwind\b/i],
  ["Web performance", /\bweb vitals\b|\blazy[- ]load|\bcode[- ]splitting\b|\bbundle size\b|\bpage (?:load|speed)\b/i],
  ["Authentication", /\bjwt\b|\boauth\b|\bauthenticat|\bauthoriz|\bauthoris|\brefresh tokens?\b|\bsession (?:cookies?|management)\b|\brbac\b/i],
  ["Web security", /\bxss\b|\bcsrf\b|\bcors\b|\bsql injection\b/i],
  ["MongoDB", /\bmongo(?:db|ose)?\b|\baggregation pipeline\b/i],
  ["Indexing", /\bindex(?:es|ing)\b|\bdatabase index\b/i],
  ["SQL", /\bsql\b|\binner join\b|\bleft join\b|\bjoins\b|\bwindow functions?\b|\bsecond[- ]highest salary\b|\bpostgres/i],
  ["Databases", /\bdatabases?\b|\bnormali[sz]ation\b|\bacid\b|\btransactions\b|\bsharding\b|\breplication\b|\bcap theorem\b/i],
  ["Caching", /\bcach(?:e|es|ing)\b|\bredis\b/i],
  ["Message queues", /\bmessage queues?\b|\bkafka\b|\brabbitmq\b|\bjob queue\b|\bpub\/?sub\b|\bsqs\b/i],
  ["Microservices", /\bmicro-?services?\b|\bapi gateway\b|\bservice discovery\b|\bsaga pattern\b/i],
  ["REST API design", /\brest(?:ful)? api|\bapi design\b|\bidempoten|\bpagination\b|\bput (?:vs|and) patch\b|\bhttp (?:methods|status)\b|\bgraphql\b/i],
  ["Scalability", /\bscalab|\bscal(?:e|ing) (?:to|up|the|out|horizontally|vertically)\b|\bload balanc/i],
  ["Concurrency", /\bconcurren|\brace conditions?\b|\bdeadlocks?\b|\bmulti-?threading\b/i],
  ["Cloud and DevOps", /\bdocker\b|\bkubernetes\b|\baws\b|\blambda function|\bci\/?cd\b|\bdeployment pipeline\b/i],
  ["Testing", /\bunit tests?\b|\bjest\b|\bintegration tests?\b|\btest coverage\b|\bplaywright\b|\bcypress\b/i],
  ["AI and LLMs", /\bllms?\b|\bRAG\b|\bembeddings?\b|\bprompt engineering\b|\bvector (?:db|database|search|store)\b|\blangchain\b|\bai agents?\b/i],
  ["OOP", /\boops?\b|\bobject[- ]oriented\b|\bpolymorphism\b|\binheritance\b|\bencapsulation\b/i],
  ["Strings", /\bpalindrom|\banagrams?\b|\breverse (?:a |the )?(?:string|words)\b/i],
  ["Arrays", /\barrays?\b|\bmatrix\b/i],
  ["Project discussion", /\b(?:your|current|recent|previous|last) projects?\b|\bproject (?:walk|discussion|deep|architecture)|\bwalk (?:me |us )?through your\b|\bchallenging (?:project|bug|task|problem)\b/i],
  ["Salary and notice period", /\bctc\b|\bnotice period\b|\bsalary\b|\bcompensation\b/i],
  ["Behavioural", /\btell (?:me|us) about (?:yourself|a time)\b|\bintroduce yourself\b|\bconflict\b|\bstrengths?\b|\bweakness(?:es)? (?:of yours|and)\b|\bwhy (?:do you want|are you|should we)\b|\bbehaviou?ral\b/i],
];

// Different spellings of one topic, compared in lower case.
const ALIASES: Record<string, string> = {
  reactjs: "React", "react.js": "React", "react js": "React", "react hooks": "React",
  node: "Node.js", nodejs: "Node.js", "node js": "Node.js", "node.js internals": "Node.js",
  js: "JavaScript", "java script": "JavaScript", ts: "TypeScript", nextjs: "Next.js", "next js": "Next.js",
  dp: "Dynamic programming", hld: "System design", "high level design": "System design", lld: "Low-level design",
  "low level design": "Low-level design", array: "Arrays", string: "Strings", graph: "Graphs", tree: "Trees", heap: "Heaps", trie: "Tries",
  "linked list": "Linked lists", bfs: "BFS/DFS", dfs: "BFS/DFS", database: "Databases", dbms: "Databases", cache: "Caching",
  mongo: "MongoDB", "rest api": "REST API design", "rest apis": "REST API design", rest: "REST API design", behavioral: "Behavioural", oops: "OOP",
};
const KNOWN = new Map([...RULES.map(([t]) => t), "Hashing", "Greedy"].map((t) => [t.toLowerCase(), t]));

/** Not something to study for, so never called a weak area. */
export const NOT_A_SKILL = new Set(["Salary and notice period"]);

/** One name per topic, whatever the spelling ("reactjs" and "React.js" → "React"). */
export function canonicalTopic(topic: string): string {
  const t = topic.replace(/\s+/g, " ").trim();
  return ALIASES[t.toLowerCase()] ?? KNOWN.get(t.toLowerCase()) ?? t;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Every topic a text mentions, most specific first. `extra` adds the names from the student's career track and own topics. */
export function detectTopics(text: string, extra: readonly string[] = []): string[] {
  const found = RULES.filter(([, re]) => re.test(text)).map(([t]) => t);
  for (const name of extra) {
    if (name.length > 2 && new RegExp(`(?<![\\w])${escape(name)}(?![\\w])`, "i").test(text)) found.push(canonicalTopic(name));
  }
  return [...new Set(found)];
}
