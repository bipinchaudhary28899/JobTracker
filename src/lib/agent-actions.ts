"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createAgentKey, revokeAgentKey } from "@/lib/agent-auth";
import { requireUser } from "@/lib/auth/session";
import { lockedMessage } from "@/lib/billing";

// Settings > AI connections. Only a signed-in session (web cookie) can create or revoke keys;
// agent keys are never accepted here (requireUser only understands session tokens).

const NewKey = z.object({
  name: z.string().trim().min(1, "Give the key a name, e.g. Claude Code on my laptop.").max(80),
  access: z.enum(["read", "write"]),
  days: z.coerce.number().pipe(z.union([z.literal(30), z.literal(90), z.literal(365)])),
});

export type NewKeyResult = { ok: true; key: string; name: string; expiresAt: string } | { ok: false; error: string };

export async function createAgentKeyAction(formData: FormData): Promise<NewKeyResult> {
  const { userId } = await requireUser();
  const parsed = NewKey.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form." };
  const v = parsed.data;
  const locked = await lockedMessage(userId, "ai_connections");
  if (locked) return { ok: false, error: locked };
  let k: Awaited<ReturnType<typeof createAgentKey>>;
  try {
    k = await createAgentKey(userId, {
      name: v.name, scopes: v.access === "write" ? ["read", "write"] : ["read"], expiresInSeconds: v.days * 86400,
    });
  } catch (err) {
    console.error("create agent key failed", err);
    return { ok: false, error: "Couldn't create the key. Try again." };
  }
  revalidatePath("/settings");
  return { ok: true, key: k.key, name: v.name, expiresAt: k.expiresAt.toISOString() };
}

export async function revokeAgentKeyAction(id: string): Promise<{ ok: boolean }> {
  const { userId } = await requireUser();
  if (!z.uuid().safeParse(id).success) return { ok: false };
  const ok = await revokeAgentKey(userId, id);
  revalidatePath("/settings");
  return { ok };
}
