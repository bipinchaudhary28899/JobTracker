// Copied from the web app's src/lib/linkedin.ts so the app counts and words everything the same way.
// Keep the two in sync (test/linkedin.test.ts checks).
// LinkedIn posts: which of the student's own posts reached people, what those have in common, and what
// each new draft takes care of and tests. JobTracker never opens LinkedIn itself: the numbers are copied
// in. Everything here compares a student's posts with their own other posts, so it shows patterns, not proof.

export type Post = {
  id: string;
  url: string;
  /** In the student's time zone, "YYYY-MM-DDTHH:mm". */
  postedAt: string;
  opening: string;
  theme: string;
  tone: string | null;
  media: string;
  words: number;
  hashtags: string[];
  /** Null: LinkedIn doesn't show it for this post. */
  impressions: number | null;
  reached: number | null;
  /** How much of the impressions came from people outside their network, in percent. */
  strangers: number | null;
  followers: number | null;
  viewers: number | null;
  reactions: number | null;
  comments: number | null;
  /** Comments by others, without the "CFBR" ones that are only there to push the reach. */
  realComments: number | null;
  reposts: number | null;
  saves: number | null;
  sends: number | null;
  /** The likely reason it did well or badly. */
  why: string | null;
  /** When the numbers were read, in the same form as postedAt. */
  readAt: string;
};

export const DRAFT_STATUSES = [
  { key: "draft", label: "Waiting for your OK" },
  { key: "approved", label: "Approved" },
  { key: "scheduled", label: "Scheduled on LinkedIn" },
  { key: "posted", label: "Posted" },
  { key: "dropped", label: "Dropped" },
] as const;
export type DraftStatus = (typeof DRAFT_STATUSES)[number]["key"];
export const DRAFT_STATUS_KEYS = DRAFT_STATUSES.map((s) => s.key) as [DraftStatus, ...DraftStatus[]];
export const draftStatusLabel = (key: string) => DRAFT_STATUSES.find((s) => s.key === key)?.label ?? key;

export type Care = { label: string; text: string };
export type Draft = {
  id: string;
  title: string;
  body: string;
  firstComment: string | null;
  status: DraftStatus;
  plannedAt: string | null;
  why: string | null;
  checkFirst: string | null;
  care: Care[];
  /** What it tests, or null when it tests nothing. */
  test: { what: string; against: string | null; beat: number | null; checkDays: number[] } | null;
  result: string | null;
  postUrl: string | null;
  hasImage: boolean;
  /** Changes with every save, so a new picture is fetched. */
  version: string;
};

/** Which part of the page a finding belongs to. */
export const FINDING_TOPICS = ["summary", "theme", "best", "weakest", "time", "day", "length", "media", "hashtags", "tone", "comments", "followers", "limits"] as const;
export type FindingTopic = (typeof FINDING_TOPICS)[number];
export type Finding = { about: FindingTopic; title: string; text: string };
export type Report = { readOn: string; findings: Finding[]; followers: [string, number][] };

export type LinkedinData = { today: string; posts: Post[]; drafts: Draft[]; report: Report | null };

/** One spelling per post, whatever kind of link was copied. */
export function postLink(url: string) {
  const id = /(?:activity|ugcPost|share)[:-](\d{15,25})/.exec(url);
  if (!id) return url.trim();
  const kind = /(activity|ugcPost|share)[:-]\d{15,25}/.exec(url)![1];
  return `https://www.linkedin.com/feed/update/urn:li:${kind}:${id[1]}/`;
}

// ---------------------------------------------------------------- comparing

export function median(values: number[]) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b), mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

const at = (local: string) => Date.parse(`${local}Z`);
const DAY = 86_400_000;
/** A post's numbers are still moving in its first days, so it isn't compared until it was this old when they were read. */
export const SETTLED_DAYS = 2;
const NEARBY = 20;

export type Compared = Post & { impressions: number; /** Against the 20 posts closest in time: 1 is the same, 2 is double. */ nearby: number | null };

/** The posts old enough to compare, newest first. */
export function compared(posts: Post[]): Compared[] {
  const ready = posts
    .filter((p): p is Post & { impressions: number } => p.impressions !== null && at(p.readAt) - at(p.postedAt) >= SETTLED_DAYS * DAY)
    .sort((a, b) => at(b.postedAt) - at(a.postedAt));
  return ready.map((p, i) => {
    const near = ready.map((q, k) => ({ q, far: Math.abs(k - i) })).filter((x) => x.far > 0)
      .sort((a, b) => a.far - b.far).slice(0, NEARBY).map((x) => x.q.impressions);
    const usual = near.length >= 5 ? median(near) : null;
    return { ...p, nearby: usual ? p.impressions / usual : null };
  });
}

export type Group = { label: string; posts: number; middle: number; low: number; high: number; nearby: number | null; values: number[] };

const hour = (p: Post) => Number(p.postedAt.slice(11, 13));
const step = (n: number, steps: [number, string][], last: string) => steps.find(([below]) => n < below)?.[1] ?? last;

/** What posts are grouped by. `order` lists the groups that have a natural one; the others go from best to worst. */
export const FEATURES: { key: FindingTopic; title: string; of: (p: Post) => string | null; order?: string[] }[] = [
  { key: "theme", title: "Theme", of: (p) => p.theme },
  {
    key: "time", title: "Time of day", order: ["6 to 11 AM", "11 AM to 3 PM", "3 to 7 PM", "7 PM to midnight", "Midnight to 6 AM"],
    of: (p) => step(hour(p), [[6, "Midnight to 6 AM"], [11, "6 to 11 AM"], [15, "11 AM to 3 PM"], [19, "3 to 7 PM"]], "7 PM to midnight"),
  },
  { key: "day", title: "Day", order: ["Weekday", "Weekend"], of: (p) => ([0, 6].includes(new Date(at(p.postedAt)).getUTCDay()) ? "Weekend" : "Weekday") },
  {
    key: "length", title: "Length", order: ["Under 60 words", "60 to 149", "150 to 249", "250 to 349", "350 or more"],
    of: (p) => step(p.words, [[60, "Under 60 words"], [150, "60 to 149"], [250, "150 to 249"], [350, "250 to 349"]], "350 or more"),
  },
  { key: "media", title: "Photo, video or document", of: (p) => p.media },
  {
    key: "hashtags", title: "Hashtags", order: ["None", "1 to 5", "6 to 8", "9 to 11", "12 or more"],
    of: (p) => step(p.hashtags.length, [[1, "None"], [6, "1 to 5"], [9, "6 to 8"], [12, "9 to 11"]], "12 or more"),
  },
  { key: "tone", title: "Tone", of: (p) => p.tone },
  {
    key: "comments", title: "Comments by others, without CFBR", order: ["None", "1 to 3", "4 or more"],
    of: (p) => (p.realComments === null ? null : step(p.realComments, [[1, "None"], [4, "1 to 3"]], "4 or more")),
  },
];

export function groups(posts: Compared[], feature: (typeof FEATURES)[number]): Group[] {
  const by = new Map<string, Compared[]>();
  for (const p of posts) {
    const label = feature.of(p);
    if (label) by.set(label, [...(by.get(label) ?? []), p]);
  }
  const rows = [...by].map(([label, own]) => {
    const values = own.map((p) => p.impressions).sort((a, b) => b - a);
    return {
      label, posts: own.length, middle: Math.round(median(values)!), low: values[values.length - 1], high: values[0], values,
      nearby: median(own.flatMap((p) => p.nearby ?? [])),
    };
  });
  const place = (label: string) => feature.order!.indexOf(label);
  return rows.sort((a, b) => (feature.order ? place(a.label) - place(b.label) : b.middle - a.middle));
}

/** Fewer posts than this say little about a group. */
export const FEW = 5;

/** The best and the weakest posts, never the same one twice. */
export function extremes(posts: Compared[], n = 6) {
  const sorted = [...posts].sort((a, b) => b.impressions - a.impressions);
  const best = sorted.slice(0, Math.min(n, Math.ceil(sorted.length / 2)));
  return { best, weakest: sorted.slice(best.length).slice(-n).reverse() };
}

// ---------------------------------------------------------------- drafts

const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

/** The days to look at the numbers of a post that tests something. */
export const checkDates = (d: Draft) => (d.test && d.plannedAt ? d.test.checkDays.map((n) => addDays(d.plannedAt!.slice(0, 10), n)) : []);

/** What came out of a draft, once its post's numbers are in. Null before that. */
export function outcome(d: Draft, posts: Post[]): { impressions: number; settled: boolean; text: string } | null {
  const post = d.postUrl ? posts.find((p) => p.url === postLink(d.postUrl!)) : undefined;
  if (!post || post.impressions === null) return null;
  const n = post.impressions, days = Math.floor((at(post.readAt) - at(post.postedAt)) / DAY);
  const after = `${num(n)} impressions after ${days === 1 ? "1 day" : `${days} days`}`;
  const beat = d.test?.beat;
  const settled = days >= SETTLED_DAYS;
  if (!beat) return { impressions: n, settled, text: `${after}.` };
  const verdict = n >= beat ? `past the ${num(beat)} to beat` : settled ? `below the ${num(beat)} to beat` : `the number to beat is ${num(beat)}`;
  return { impressions: n, settled, text: `${after}, ${verdict}.` };
}

const ORDER: Record<DraftStatus, number> = { draft: 0, approved: 0, scheduled: 0, posted: 1, dropped: 2 };
/** Coming up first, in the order they go out; then what was posted, newest first; then what was dropped. */
export const sortDrafts = (drafts: Draft[]) => [...drafts].sort((a, b) => {
  const by = ORDER[a.status] - ORDER[b.status];
  if (by) return by;
  const [x, y] = [a.plannedAt ?? "9999", b.plannedAt ?? "9999"];
  return (ORDER[a.status] ? -1 : 1) * (x < y ? -1 : x > y ? 1 : 0);
});

// ---------------------------------------------------------------- words

export const num = (n: number) => n.toLocaleString("en-IN");
export const times = (n: number | null) => (n === null ? "n/a" : `${n.toFixed(2)}x`);
export const plural = (n: number, one: string) => `${num(n)} ${one}${n === 1 ? "" : "s"}`;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const dayText = (day: string) => `${Number(day.slice(8, 10))} ${MONTHS[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`;
/** "Wed 30 Dec 2026, 2:30 PM" */
export function whenText(local: string) {
  const h = Number(local.slice(11, 13));
  return `${DAYS[new Date(at(local)).getUTCDay()]} ${dayText(local)}, ${h % 12 || 12}:${local.slice(14, 16)} ${h < 12 ? "AM" : "PM"}`;
}
