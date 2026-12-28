import "server-only";
import { z } from "zod";
import { withUser } from "@/db";
import type { Tool } from "@/lib/agent-tools";
import { DRAFT_STATUS_KEYS, FEATURES, FINDING_TOPICS, checkDates, compared, draftStatusLabel, extremes, groups, median, outcome, sortDrafts } from "@/lib/linkedin";
import { readLinkedin, readPostTexts, saveDraft, savePosts, saveReport } from "@/lib/linkedin-store";

// The MCP tools for the LinkedIn posts page. None of them opens LinkedIn or posts anything.

const n = (what: string) => z.number().int().min(0).max(100_000_000).nullable().optional().describe(what);
const words = (max: number, what: string) => z.string().max(max).optional().describe(what);
const TIME = "YYYY-MM-DDTHH:mm in the user's time zone";

export const LINKEDIN_TOOLS: Tool[] = [
  {
    name: "get_linkedin_posts",
    title: "Get LinkedIn posts, what worked and drafts",
    description:
      "How the user's own LinkedIn posts did: the newest posts with their numbers, how each theme, time of day, length, picture, hashtag count and tone did (median impressions, and nearby: compared with the 20 posts closest in time, where 1 is the same), the best and weakest with likely reasons, written findings, and the drafts with what each took care of and tests. Call it before writing a new post. These are patterns in one person's posts, not proof: say so, and mind groups with few posts.",
    scope: "read",
    input: z.object({
      allPosts: z.boolean().optional().describe("Every saved post with all its numbers, instead of the newest 10"),
      includeText: z.boolean().optional().describe("Also the full text of the posts returned, to avoid repeating one"),
    }),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (agent, args) => {
      const [d, texts] = await withUser(agent.userId, async (tx) => [await readLinkedin(tx), args.includeText ? await readPostTexts(tx) : []] as const);
      const ready = compared(d.posts), { best, weakest } = extremes(ready);
      const body = new Map(texts.map((t) => [t.url, t.body]));
      const short = (p: (typeof ready)[number]) => ({ url: p.url, opening: p.opening, impressions: p.impressions, why: p.why });
      return {
        data: {
          today: d.today, comparedPosts: ready.length, medianImpressions: median(ready.map((p) => p.impressions)),
          groups: Object.fromEntries(FEATURES.map((f) => [f.title, groups(ready, f).map(({ label, posts, middle, low, high, nearby }) => ({ label, posts, median: middle, low, high, nearby: nearby === null ? null : Number(nearby.toFixed(2)) }))])),
          best: best.map(short), weakest: weakest.map(short),
          findings: d.report?.findings ?? [], findingsFrom: d.report?.readOn ?? null,
          drafts: sortDrafts(d.drafts).map((x) => ({ ...x, version: undefined, statusLabel: draftStatusLabel(x.status), checkOn: checkDates(x), outcome: outcome(x, d.posts)?.text ?? null })),
          savedPosts: d.posts.length,
          posts: d.posts.slice(0, args.allPosts ? undefined : 10).map(({ id: _i, why: _w, ...p }) => (void _i, void _w, { ...p, ...(args.includeText ? { text: body.get(p.url) ?? null } : {}) })),
        },
      };
    },
  },
  {
    name: "save_linkedin_draft",
    title: "Save a LinkedIn post draft",
    description:
      "Saves a draft of a LinkedIn post, or changes one (give its id; fields left out stay). A new draft must say in `care` what was taken care of (first line, theme, length, hashtags, picture, day and time, gap since a similar post, true facts, privacy: only what really was) and in `test` the one thing it tests, or null if it tests nothing. Show the user both, with the draft, in your reply. Leave status as draft until the user approves the text and picture; set scheduled or posted only once that is true on LinkedIn, and postUrl once it's out. This doesn't post anything. After a check day, read the post's numbers, save them with save_linkedin_posts and write in `result` what the test showed.",
    scope: "write",
    input: z.object({
      id: z.uuid().optional().describe("The draft to change; leave out for a new one"),
      title: words(160, "A short name for the draft"),
      body: words(5000, "The whole text of the post, with its hashtags"),
      firstComment: words(2000, "A first comment to add, e.g. sources"),
      status: z.enum(DRAFT_STATUS_KEYS).optional(),
      plannedAt: z.string().optional().describe(`When it should go out, ${TIME}`),
      why: words(2000, "Why this post, from the user's own numbers"),
      checkFirst: words(2000, "What the user should check before approving"),
      care: z.array(z.object({ label: z.string().min(1).max(60).describe("e.g. First line"), text: z.string().min(1).max(600) })).min(1).max(20).optional().describe("What was taken care of"),
      test: z.object({
        what: z.string().min(1).max(1000).describe("The one thing being tested"),
        against: words(1000, "The older post or number it's compared with"),
        beat: n("The impressions to beat"),
        checkDays: z.array(z.number().int().min(0).max(365)).max(10).optional().describe("Days after posting to look at the numbers, e.g. [1, 3, 7]"),
      }).nullable().optional(),
      result: words(2000, "What the test showed, once its numbers are in"),
      postUrl: words(500, "The post's link, once it's out"),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    run: async (agent, args) => {
      const { id, ...v } = args as Record<string, unknown> & { id?: string };
      const saved = await withUser(agent.userId, (tx) => saveDraft(tx, id ?? null, v));
      return { data: { saved: true, id: saved, page: "/linkedin" }, log: `${id ? "Changed" : "Saved"} a LinkedIn draft${v.title ? `: ${String(v.title)}` : ""}` };
    },
  },
  {
    name: "save_linkedin_posts",
    title: "Save LinkedIn post numbers",
    description:
      "Saves the user's own LinkedIn posts with the numbers their post analytics show, matched by link: a post already saved gets the new numbers, and fields left out stay. Check that the profile signed in is the user's, send only numbers you can see (leave out what LinkedIn doesn't show), and never estimate one. A new post also needs postedAt, opening, theme, media and words. Use the themes, tones and media names get_linkedin_posts already returns where they fit.",
    scope: "write",
    input: z.object({
      posts: z.array(z.object({
        url: z.string().max(500).describe("The post's link"),
        readAt: z.string().describe(`When the numbers were read, ${TIME}`),
        postedAt: z.string().optional().describe(`${TIME}, or with an offset`),
        opening: words(300, "The first line"), body: words(5000, "The full text"), theme: words(60, "e.g. Interview questions"), tone: words(60, "e.g. practical, helping others"),
        media: words(40, "e.g. image, video, text only"), words: z.number().int().min(0).max(5000).optional(), hashtags: z.array(z.string().max(100)).max(60).optional(),
        impressions: n("Impressions"), reached: n("Members reached"), strangers: z.number().int().min(0).max(100).nullable().optional().describe("Percent of impressions from outside their network"),
        followers: n("Followers gained from it"), viewers: n("Profile viewers from it"), reactions: n("Reactions"), comments: n("Comments"),
        realComments: n("Comments by others, without the CFBR ones that only push the reach"), reposts: n("Reposts"), saves: n("Saves"), sends: n("Sends"),
        why: words(1000, "The likely reason it did well or badly"),
      })).min(1).max(100),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    run: async (agent, args) => {
      const r = await withUser(agent.userId, (tx) => savePosts(tx, args.posts));
      return { data: { saved: true, ...r }, log: `Saved LinkedIn posts: ${r.added} new, ${r.updated} updated` };
    },
  },
  {
    name: "save_linkedin_findings",
    title: "Save what the LinkedIn posts show",
    description:
      "Saves the written part of a LinkedIn post analysis for one day (the same day again replaces it). The page works out the tables itself; write what they mean and how sure it is, in plain words. `about` places each finding: summary at the top, a feature next to its table, limits at the end.",
    scope: "write",
    input: z.object({
      readOn: z.iso.date().describe("The day the numbers were read"),
      findings: z.array(z.object({ about: z.enum(FINDING_TOPICS), title: z.string().min(1).max(200), text: z.string().min(1).max(2000) })).min(1).max(60),
      followers: z.array(z.tuple([z.iso.date(), z.number().int().min(0)])).max(1000).optional().describe("Total followers at the end of each day, oldest first"),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    run: async (agent, args) => {
      await withUser(agent.userId, (tx) => saveReport(tx, args));
      return { data: { saved: true }, log: `Saved LinkedIn findings of ${String(args.readOn)}` };
    },
  },
];
