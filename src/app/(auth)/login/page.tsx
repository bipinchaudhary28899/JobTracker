import { AuthForm } from "@/components/auth-form";
import { getSession, listRemembered } from "@/lib/auth/session";

export const instant = false;

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { error, deleted, signedout, switch: sw } = await searchParams;
  const notice = deleted === "1" ? "deleted" : signedout === "all" ? "signedout" : undefined;
  const [saved, session] = await Promise.all([listRemembered(), getSession()]);
  return (
    <AuthForm
      mode="login"
      error={typeof error === "string" ? error : undefined}
      notice={notice}
      saved={saved.map(({ userId, name, email }) => ({ userId, name, email }))}
      currentUserId={session?.userId}
      switching={sw === "1"}
    />
  );
}
