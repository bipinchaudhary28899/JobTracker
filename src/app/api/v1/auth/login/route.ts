import { z } from "zod";
import { json, readJson } from "@/lib/api";
import { checkCredentials, LoginSchema } from "@/lib/auth/core";
import { issueToken } from "@/lib/auth/session";

export async function POST(req: Request) {
  const parsed = LoginSchema.safeParse(await readJson(req));
  if (!parsed.success) return json({ error: "Check your email and password.", fieldErrors: z.flattenError(parsed.error).fieldErrors }, 422);
  const res = await checkCredentials(parsed.data.email, parsed.data.password);
  if (!res.ok) return json({ error: res.error }, 401);
  return json({ token: await issueToken(res.id, res.name), user: { id: res.id, name: res.name } });
}
