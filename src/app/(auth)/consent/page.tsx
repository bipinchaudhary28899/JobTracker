import type { Metadata } from "next";
import { eq, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { ConsentForm } from "@/components/consent-form";
import { db, withUser } from "@/db";
import { users } from "@/db/schema";
import { getPendingGoogle, getSession, requireSignedIn } from "@/lib/auth/session";
import { hasCurrentConsent, privacyContact } from "@/lib/privacy";

export const instant = false;
export const metadata: Metadata = { title: "Privacy notice", robots: { index: false } };

/**
 * Asks for consent to the current privacy notice (DPDP Act s.5 and s.6): after a first Google
 * sign-in (nothing is created until they agree), for accounts made before the notice existed,
 * and for everyone after the notice changes.
 */
export default async function ConsentPage({ searchParams }: PageProps<"/consent">) {
  const { next } = await searchParams;
  const nextPath = typeof next === "string" && next.startsWith("/oauth/authorize?") ? next : "";
  const contact = privacyContact();

  if (await getSession()) {
    const s = await requireSignedIn();
    if (hasCurrentConsent(s.consentVersion)) redirect(nextPath || "/");
    const [u] = await withUser(s.userId, (tx) => tx.select({ email: users.email, name: users.name }).from(users).where(eq(users.id, s.userId)));
    const found = await db.execute<{ has_password: boolean }>(
      sql`select password_hash is not null as has_password from auth_find_user_by_email(${u.email})`,
    );
    return (
      <ConsentForm
        mode={s.consentVersion ? "updated" : "existing"}
        name={u.name}
        email={u.email}
        hasPassword={found.rows[0]?.has_password ?? true}
        next={nextPath}
        contactEmail={contact.email}
      />
    );
  }

  const pending = await getPendingGoogle();
  if (!pending) redirect("/login");
  return <ConsentForm mode="google" name={pending.name} email={pending.email} hasPassword={false} next="" contactEmail={contact.email} />;
}
