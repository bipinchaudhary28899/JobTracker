import "server-only";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withUser } from "@/db";
import { DRAFT_STATUS_KEYS } from "@/lib/linkedin";
import { deleteDraft, readImage, readLinkedin, saveDraft, saveImage } from "@/lib/linkedin-store";

// What the LinkedIn page and the phone app may do. AI agents save the rest with the MCP tools.

export const getLinkedin = (userId: string) => withUser(userId, readLinkedin);
export const isId = (id: unknown): id is string => z.uuid().safeParse(id).success;

const Change = z.object({ status: z.enum(DRAFT_STATUS_KEYS), postUrl: z.string().nullable() }).partial();

/** Runs a change and says what went wrong. Database errors carry the query, so they never leave the server. */
export async function changeLinkedin(fn: () => Promise<unknown>): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await fn();
    revalidatePath("/linkedin");
    return { ok: true };
  } catch (err) {
    if (err instanceof z.ZodError) return { ok: false, error: err.issues[0].message };
    if (err instanceof Error && err.constructor === Error) return { ok: false, error: err.message };
    console.error(err);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

/** The student's own part of a draft: where it stands, and the link once it's out. */
export const updateDraft = (userId: string, id: string, change: unknown) =>
  changeLinkedin(() => withUser(userId, (tx) => saveDraft(tx, id, Change.parse(change))));
export const removeDraft = (userId: string, id: string) => changeLinkedin(() => withUser(userId, (tx) => deleteDraft(tx, id)));
export const setDraftImage = (userId: string, id: string, image: Buffer | null) =>
  changeLinkedin(() => withUser(userId, (tx) => saveImage(tx, id, image)));

export async function draftImageResponse(userId: string, id: string) {
  const file = isId(id) ? await withUser(userId, (tx) => readImage(tx, id)) : null;
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(file.image), {
    headers: { "Content-Type": file.type, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" },
  });
}
