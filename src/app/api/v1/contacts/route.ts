import { authed, json, readJson } from "@/lib/api";
import { listContacts, saveContact } from "@/lib/contacts";

/** The student's contacts (`?q=` searches name, company and role). */
export async function GET(req: Request) {
  return authed(req, async (userId) => {
    const q = new URL(req.url).searchParams.get("q") ?? undefined;
    return json({ contacts: await listContacts(userId, { q }) });
  });
}

/** Adds a contact: `{ name, company?, role?, relation?, email?, phone?, linkedinUrl?, referralStatus?, askedOn?, lastContacted?, nextFollowUp?, applicationId?, notes? }`. */
export async function POST(req: Request) {
  return authed(req, async (userId) => {
    try {
      return json({ ok: true, id: await saveContact(userId, null, await readJson(req)) });
    } catch (err) {
      return json({ error: err instanceof Error ? err.message : "Couldn't save the contact." }, 422);
    }
  });
}
