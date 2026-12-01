import { z } from "zod";
import { revokeAgentKey } from "@/lib/agent-auth";
import { authed, json } from "@/lib/api";

/** Revokes (disconnects) one agent key or connected app. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return authed(req, async (userId) => {
    if (!z.uuid().safeParse(id).success) return json({ error: "Not found" }, 404);
    return (await revokeAgentKey(userId, id)) ? json({ ok: true }) : json({ error: "Not found or already revoked" }, 404);
  });
}
