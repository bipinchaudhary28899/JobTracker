import { authed, json, readJson } from "@/lib/api";
import { setOpeningStatusAction } from "@/lib/openings-actions";

/** `{ status: "new" | "saved" | "applied" | "dismissed" }`. Applied also logs the application. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return authed(req, async () => {
    const body = await readJson(req);
    const r = await setOpeningStatusAction(id, String(body.status ?? ""));
    return json(r, r.ok ? 200 : 400);
  });
}
