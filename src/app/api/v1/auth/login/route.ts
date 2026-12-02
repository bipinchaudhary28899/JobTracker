import { z } from "zod";
import { json, readJson } from "@/lib/api";
import { checkCredentials, LoginSchema } from "@/lib/auth/core";
import { issueToken } from "@/lib/auth/session";
import { logAccess } from "@/lib/privacy-server";
import { signInAllowed, TOO_MANY } from "@/lib/rate-limit";

export async function POST(req: Request) {
  const parsed = LoginSchema.safeParse(await readJson(req));
  if (!parsed.success) return json({ error: "Check your email and password.", fieldErrors: z.flattenError(parsed.error).fieldErrors }, 422);
  if (!(await signInAllowed(parsed.data.email))) return json({ error: TOO_MANY }, 429);
  const res = await checkCredentials(parsed.data.email, parsed.data.password);
  if (!res.ok) return json({ error: res.error }, 401);
  await logAccess(res.id, "app_sign_in");
  return json({ token: await issueToken(res.id, res.name), user: { id: res.id, name: res.name } });
}
