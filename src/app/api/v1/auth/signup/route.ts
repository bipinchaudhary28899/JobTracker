import { z } from "zod";
import { json, readJson } from "@/lib/api";
import { createAccount, SignupSchema } from "@/lib/auth/core";
import { issueToken } from "@/lib/auth/session";

export async function POST(req: Request) {
  const parsed = SignupSchema.safeParse(await readJson(req));
  if (!parsed.success) return json({ error: "Please fix the highlighted fields.", fieldErrors: z.flattenError(parsed.error).fieldErrors }, 422);
  const res = await createAccount(parsed.data);
  if (!res.ok) return json({ error: res.error }, 409);
  return json({ token: await issueToken(res.id, res.name), user: { id: res.id, name: res.name } }, 201);
}
