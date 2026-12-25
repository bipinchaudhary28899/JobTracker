import "server-only";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { withUser } from "@/db";
import { CONTACT_RELATIONS, REFERRAL_STATUSES, type Contact } from "@/lib/contact-types";

// Contacts and referrals (migration 017): the people in a student's search and where each
// referral ask stands. Used by the Contacts screen (web and app), the API and the AI connector.

const blank = (v: unknown) => (v === "" || v === undefined ? null : v);
const text = (max: number) => z.preprocess(blank, z.string().trim().max(max).nullable().optional());
const day = z.preprocess(blank, z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.").nullable().optional());

export const ContactSchema = z.object({
  name: z.string().trim().min(1, "Name is required.").max(120),
  company: text(200),
  role: text(200),
  relation: z.enum(CONTACT_RELATIONS.map((r) => r.key) as [string, ...string[]]).optional(),
  email: z.preprocess(blank, z.email("Enter a valid email.").max(320).nullable().optional()),
  phone: text(40),
  linkedinUrl: z.preprocess(blank, z.url("Enter a full URL (https://...)").max(2000).nullable().optional()),
  referralStatus: z.enum(REFERRAL_STATUSES.map((r) => r.key) as [string, ...string[]]).optional(),
  askedOn: day,
  lastContacted: day,
  nextFollowUp: day,
  applicationId: z.preprocess(blank, z.uuid().nullable().optional()),
  notes: text(5000),
});
export type ContactInput = z.infer<typeof ContactSchema>;

const COLS: Record<keyof ContactInput, string> = {
  name: "name", company: "company", role: "role", relation: "relation", email: "email", phone: "phone",
  linkedinUrl: "linkedin_url", referralStatus: "referral_status", askedOn: "asked_on", lastContacted: "last_contacted",
  nextFollowUp: "next_follow_up", applicationId: "application_id", notes: "notes",
};

const SELECT = sql`
  select c.id, c.name, c.company, c.role, c.relation, c.email, c.phone, c.linkedin_url as "linkedinUrl",
    c.referral_status as "referralStatus",
    to_char(c.asked_on, 'YYYY-MM-DD') as "askedOn", to_char(c.last_contacted, 'YYYY-MM-DD') as "lastContacted",
    to_char(c.next_follow_up, 'YYYY-MM-DD') as "nextFollowUp",
    c.application_id as "applicationId", a.company as "applicationCompany", a.title as "applicationTitle",
    c.notes, c.updated_at as "updatedAt"
  from contacts c left join applications a on a.id = c.application_id`;

/** The student's contacts, most recently changed first. */
export async function listContacts(userId: string, f: { company?: string; referralStatus?: string; q?: string } = {}): Promise<Contact[]> {
  return withUser(userId, async (tx) => {
    const where = [sql`true`];
    if (f.company) where.push(sql`lower(c.company) like ${"%" + f.company.toLowerCase().trim() + "%"}`);
    if (f.referralStatus) where.push(sql`c.referral_status = ${f.referralStatus}`);
    if (f.q) {
      const q = "%" + f.q.toLowerCase().trim() + "%";
      where.push(sql`(lower(c.name) like ${q} or lower(coalesce(c.company, '')) like ${q} or lower(coalesce(c.role, '')) like ${q})`);
    }
    const r = await tx.execute<Contact & { updatedAt: string | Date }>(sql`${SELECT} where ${sql.join(where, sql` and `)} order by c.updated_at desc, c.created_at desc limit 500`);
    return r.rows.map((c) => ({ ...c, updatedAt: new Date(c.updatedAt).toISOString() }));
  });
}

export async function getContact(userId: string, id: string) {
  return withUser(userId, async (tx) => {
    const r = await tx.execute<Contact>(sql`${SELECT} where c.id = ${id}`);
    return r.rows[0] ?? null;
  });
}

/**
 * Adds a contact (id null) or changes one (only the fields given). Asking for a referral stamps
 * "asked on" (today) when it isn't set. Returns the contact id.
 */
export async function saveContact(userId: string, id: string | null, input: Record<string, unknown>): Promise<string> {
  const parsed = (id ? ContactSchema.partial() : ContactSchema).safeParse(input);
  if (!parsed.success) {
    const i = parsed.error.issues[0];
    throw new Error(i ? `${i.path.length ? `${String(i.path[0])}: ` : ""}${i.message}` : "Check the fields.");
  }
  const v = parsed.data as Partial<ContactInput>;
  return withUser(userId, async (tx) => {
    const keys = (Object.keys(v) as (keyof ContactInput)[]).filter((k) => v[k] !== undefined);
    if (v.referralStatus === "asked" && v.askedOn === undefined) {
      const [{ d }] = (await tx.execute<{ d: string }>(sql`
        select to_char((now() at time zone u.timezone)::date, 'YYYY-MM-DD') d from users u where u.id = app_user_id()`)).rows;
      v.askedOn = d;
      if (!keys.includes("askedOn")) keys.push("askedOn");
    }
    const val = (k: keyof ContactInput) => {
      const x = v[k] ?? null;
      return k === "askedOn" || k === "lastContacted" || k === "nextFollowUp" ? sql`${x}::date` : k === "applicationId" ? sql`${x}::uuid` : sql`${x}`;
    };
    if (!id) {
      const cols = sql.raw(keys.map((k) => COLS[k]).join(", "));
      const vals = sql.join(keys.map(val), sql`, `);
      const r = await tx.execute<{ id: string }>(sql`insert into contacts (${cols}) values (${vals}) returning id`);
      return r.rows[0].id;
    }
    if (!keys.length) throw new Error("Nothing to change.");
    const sets = sql.join(keys.map((k) => sql`${sql.raw(COLS[k])} = ${val(k)}`), sql`, `);
    const r = await tx.execute<{ id: string }>(sql`update contacts set ${sets} where id = ${id} returning id`);
    if (!r.rows[0]) throw new Error("No contact with that id.");
    return id;
  });
}

/** Adds a dated line to a contact's notes (used by the AI connector). */
export async function appendContactNote(userId: string, id: string, line: string) {
  await withUser(userId, (tx) => tx.execute(sql`
    update contacts set notes = trim(both E'\n' from coalesce(notes, '') || E'\n' || ${line}) where id = ${id}`));
}

export async function deleteContact(userId: string, id: string) {
  await withUser(userId, (tx) => tx.execute(sql`delete from contacts where id = ${id}`));
}
