import { z } from "zod";
import { json, readJson } from "@/lib/api";
import { createAccount, SignupSchema } from "@/lib/auth/core";
import { issueToken } from "@/lib/auth/session";
import { signUpAllowed, TOO_MANY } from "@/lib/rate-limit";

export async function POST(req: Request) {
  const body = await readJson(req);
  // Versions of the app before 1.3.0 don't ask for consent, so they can't create accounts.
  if (!("consent" in body))
    return json({ error: "Update the JobTracker app to sign up (Settings › Android app on the website), or sign up on the website." }, 422);
  const parsed = SignupSchema.safeParse(body);
  if (!parsed.success) return json({ error: "Please fix the highlighted fields.", fieldErrors: z.flattenError(parsed.error).fieldErrors }, 422);
  if (!(await signUpAllowed())) return json({ error: TOO_MANY }, 429);
  const res = await createAccount(parsed.data);
  if (!res.ok) return json({ error: res.error }, 409);
  return json({ token: await issueToken(res.id, res.name), user: { id: res.id, name: res.name } }, 201);
}
