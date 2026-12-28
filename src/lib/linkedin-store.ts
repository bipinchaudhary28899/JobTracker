import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Tx } from "@/db";
import { DRAFT_STATUS_KEYS, FINDING_TOPICS, postLink, type Draft, type LinkedinData, type Post, type Report } from "@/lib/linkedin";

// Storage for linkedin.ts (migration 031). Takes an open transaction, so that the app and
// scripts/import-linkedin.ts save the same way.

type Db = Pick<Tx, "execute">;

const link = z.string().trim().max(500).regex(/^https:\/\/([a-z]+\.)?linkedin\.com\//i, "Give the post's own LinkedIn link.").transform(postLink);
const count = z.number().int().min(0).max(100_000_000).nullable();
const text = (max: number) => z.string().trim().max(max).nullable().transform((v) => v || null);
const line = (max: number) => z.string().trim().min(1).max(max);
/** With the offset, or without one in the student's own time zone. */
const moment = z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)?$/, "Use YYYY-MM-DDTHH:mm.")
  .refine((v) => !Number.isNaN(Date.parse(v)), "That isn't a real time.");

const PostFields = z.object({
  postedAt: moment, opening: line(300), body: text(5000), theme: line(60), tone: text(60), media: line(40), words: z.number().int().min(0).max(5000),
  hashtags: z.array(z.string().trim().regex(/^#?[^\s#]+$/, "One hashtag each.").max(100).transform((t) => (t.startsWith("#") ? t : `#${t}`))).max(60),
  impressions: count, reached: count, strangers: z.number().int().min(0).max(100).nullable(), followers: count, viewers: count, reactions: count,
  comments: count, realComments: count, reposts: count, saves: count, sends: count, why: text(1000),
}).partial();
export const PostSchema = PostFields.extend({ url: link, readAt: moment });

export const DraftSchema = z.object({
  title: line(160), body: line(5000), firstComment: text(2000), status: z.enum(DRAFT_STATUS_KEYS), plannedAt: moment.nullable(),
  why: text(2000), checkFirst: text(2000),
  care: z.array(z.object({ label: line(60), text: line(600) })).min(1, "Say what was taken care of.").max(20),
  test: z.object({
    what: line(1000), against: text(1000).optional(), beat: count.optional(), checkDays: z.array(z.number().int().min(0).max(365)).max(10).optional(),
  }).nullable(),
  result: text(2000), postUrl: link.nullable(),
}).partial();

export const ReportSchema = z.object({
  readOn: z.iso.date(),
  findings: z.array(z.object({ about: z.enum(FINDING_TOPICS), title: line(200), text: line(2000) })).max(60),
  followers: z.array(z.tuple([z.iso.date(), z.number().int().min(0).max(100_000_000)])).max(1000).optional(),
});

/** A time without an offset is the student's own. */
const stamp = (v: string) => (/(Z|[+-]\d\d:\d\d)$/.test(v) ? sql`${v}::timestamptz` : sql`(${v}::timestamp at time zone (select timezone from users where id = app_user_id()))`);
const column = (key: string) => sql.identifier(key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`));
const given = (row: Record<string, unknown>) => Object.entries(row).filter(([, v]) => v !== undefined);
const local = (col: string) => sql.raw(`to_char(${col} at time zone u.timezone, 'YYYY-MM-DD"T"HH24:MI')`);

const value = (key: string, v: unknown) =>
  v === null ? sql`null` : key.endsWith("At") ? stamp(v as string) : key === "care" ? sql`${JSON.stringify(v)}::jsonb`
    : key === "hashtags" ? sql`${sql.param(v)}::text[]` : key === "checkDays" ? sql`${sql.param(v)}::int[]` : sql`${v}`;

/** Adds posts, or changes the ones already there by their link. A field left out keeps what it has. */
export async function savePosts(db: Db, input: unknown) {
  const posts = z.array(PostSchema).min(1, "Give at least one post.").max(200).parse(input);
  const known = new Set((await db.execute<{ url: string }>(sql`select url from linkedin_posts`)).rows.map((r) => r.url));
  let added = 0;
  for (const { url, ...rest } of posts) {
    const fields = given(rest);
    if (known.has(url)) {
      await db.execute(sql`update linkedin_posts set ${sql.join(fields.map(([k, v]) => sql`${column(k)} = ${value(k, v)}`), sql`, `)} where url = ${url}`);
      continue;
    }
    const missing = (["postedAt", "opening", "theme", "media", "words"] as const).filter((k) => rest[k] === undefined);
    if (missing.length) throw new Error(`${url} is a new post: give ${missing.join(", ")} too.`);
    await db.execute(sql`
      insert into linkedin_posts (url, ${sql.join(fields.map(([k]) => column(k)), sql`, `)})
      values (${url}, ${sql.join(fields.map(([k, v]) => value(k, v)), sql`, `)})`);
    known.add(url);
    added++;
  }
  return { added, updated: posts.length - added };
}

/** Adds a draft (id null) or changes one. A field left out keeps what it has. */
export async function saveDraft(db: Db, id: string | null, input: unknown) {
  const { test, ...v } = DraftSchema.parse(input);
  if (!id) {
    if (!v.title || !v.body) throw new Error("A draft needs a title and the text of the post.");
    if (!v.care) throw new Error("Say what was taken care of in this draft.");
    if (test === undefined) throw new Error("Say what this draft tests, or null if it tests nothing.");
  }
  const fields = given({
    ...v,
    ...(test === undefined ? {} : { testWhat: test?.what ?? null, testAgainst: test?.against ?? null, testBeat: test?.beat ?? null, checkDays: test?.checkDays ?? [] }),
  });
  if (id && !fields.length) throw new Error("Nothing to change.");
  const r = id
    ? await db.execute<{ id: string }>(sql`
        update linkedin_drafts set ${sql.join(fields.map(([k, x]) => sql`${column(k)} = ${value(k, x)}`), sql`, `)}, updated_at = now() where id = ${id} returning id`)
    : await db.execute<{ id: string }>(sql`
        insert into linkedin_drafts (${sql.join(fields.map(([k]) => column(k)), sql`, `)})
        values (${sql.join(fields.map(([k, x]) => value(k, x)), sql`, `)}) returning id`);
  if (!r.rows.length) throw new Error("That draft no longer exists.");
  return r.rows[0].id;
}

export async function saveReport(db: Db, input: unknown) {
  const r = ReportSchema.parse(input);
  const followers = r.followers ? JSON.stringify(r.followers) : null;
  await db.execute(sql`
    insert into linkedin_reports (read_on, findings, followers) values (${r.readOn}::date, ${JSON.stringify(r.findings)}::jsonb, coalesce(${followers}::jsonb, '[]'))
    on conflict (user_id, read_on) do update set findings = excluded.findings, followers = coalesce(${followers}::jsonb, linkedin_reports.followers)`);
}

export const MAX_IMAGE_BYTES = 3_000_000;

/** What the picture is by its first bytes, whatever its name says. */
export function imageType(b: Uint8Array) {
  const is = (offset: number, ...bytes: number[]) => bytes.every((x, i) => b[offset + i] === x);
  if (is(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (is(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (is(0, 0x52, 0x49, 0x46, 0x46) && is(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  return null;
}

/** Sets a draft's picture, or takes it away (null). */
export async function saveImage(db: Db, id: string, image: Buffer | null) {
  const type = image && imageType(image);
  if (image && !type) throw new Error("Use a PNG, JPEG or WebP picture.");
  if (image && image.length > MAX_IMAGE_BYTES) throw new Error("The picture is larger than 3 MB.");
  const r = await db.execute(sql`update linkedin_drafts set image = ${image}, image_type = ${type}, updated_at = now() where id = ${id} returning id`);
  if (!r.rows.length) throw new Error("That draft no longer exists.");
}

export async function readImage(db: Db, id: string) {
  const r = await db.execute<{ image: Buffer; type: string }>(sql`select image, image_type as type from linkedin_drafts where id = ${id} and image is not null`);
  return r.rows[0] ?? null;
}

type DraftRow = Omit<Draft, "test"> & { testWhat: string | null; testAgainst: string | null; testBeat: number | null; checkDays: number[] };

export async function readLinkedin(db: Db): Promise<LinkedinData> {
  const [{ today }] = (await db.execute<{ today: string }>(sql`
    select to_char(now() at time zone timezone, 'YYYY-MM-DD') as today from users where id = app_user_id()`)).rows;
  const posts = (await db.execute<Post>(sql`
    select p.id, url, ${local("posted_at")} as "postedAt", opening, theme, tone, media, words, hashtags, impressions, reached, strangers, followers, viewers,
           reactions, comments, real_comments as "realComments", reposts, saves, sends, why, ${local("read_at")} as "readAt"
    from linkedin_posts p join users u on u.id = p.user_id order by posted_at desc`)).rows;
  const drafts = (await db.execute<DraftRow>(sql`
    select d.id, title, body, first_comment as "firstComment", status, ${local("planned_at")} as "plannedAt", why, check_first as "checkFirst", care,
           test_what as "testWhat", test_against as "testAgainst", test_beat as "testBeat", check_days as "checkDays", result, post_url as "postUrl",
           image is not null as "hasImage", (extract(epoch from d.updated_at) * 1000)::bigint::text as version
    from linkedin_drafts d join users u on u.id = d.user_id order by planned_at nulls last, d.created_at`)).rows
    .map(({ testWhat, testAgainst, testBeat, checkDays, ...d }): Draft => ({
      ...d, test: testWhat === null ? null : { what: testWhat, against: testAgainst, beat: testBeat, checkDays },
    }));
  const [report] = (await db.execute<Report>(sql`
    select to_char(read_on, 'YYYY-MM-DD') as "readOn", findings, followers from linkedin_reports order by read_on desc limit 1`)).rows;
  return { today, posts, drafts, report: report ?? null };
}

/** The full text of saved posts, for finding what was already said. */
export async function readPostTexts(db: Db) {
  return (await db.execute<{ url: string; body: string }>(sql`select url, body from linkedin_posts where body is not null`)).rows;
}

export async function deleteDraft(db: Db, id: string) {
  await db.execute(sql`delete from linkedin_drafts where id = ${id}`);
}
