import "server-only";
import { z } from "zod";
import { authed, json, readJson } from "@/lib/api";
import { salaryProblem, saveBenchmark, saveTalk } from "@/lib/salary-server";

// What the /api/v1/salary routes share. Adding (id null) and replacing take the same body.

const isId = (id: unknown): id is string => z.uuid().safeParse(id).success;

/** Saves the request's body and answers `{ ok, id }`, or 422 with what to fix. */
function save(req: Request, fn: (userId: string, body: Record<string, unknown>) => Promise<string>) {
  return authed(req, async (userId) => {
    const body = (await readJson(req)) ?? {};
    try {
      return json({ ok: true, id: await fn(userId, body) });
    } catch (err) {
      const problem = salaryProblem(err);
      if (problem) return json(problem, 422);
      throw err;
    }
  });
}

export async function saveTalkFrom(req: Request, id: string | null) {
  if (id !== null && !isId(id)) return json({ error: "Invalid entry." }, 404);
  return save(req, async (userId, body) => {
    if (!isId(body.applicationId)) throw new Error("Pick an application.");
    return saveTalk(userId, id, body.applicationId, body, body.markOffer === true);
  });
}

export async function saveBenchmarkFrom(req: Request, id: string | null) {
  if (id !== null && !isId(id)) return json({ error: "Invalid benchmark." }, 404);
  return save(req, (userId, body) => saveBenchmark(userId, id, body));
}

export async function removeFrom(req: Request, id: string, fn: (userId: string, id: string) => Promise<void>) {
  if (!isId(id)) return json({ error: "Not found." }, 404);
  return authed(req, async (userId) => {
    await fn(userId, id);
    return json({ ok: true });
  });
}
