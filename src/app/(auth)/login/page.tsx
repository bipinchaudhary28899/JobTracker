import { AuthForm } from "@/components/auth-form";

export const instant = false;

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { error, deleted, signedout } = await searchParams;
  const notice = deleted === "1" ? "deleted" : signedout === "all" ? "signedout" : undefined;
  return <AuthForm mode="login" error={typeof error === "string" ? error : undefined} notice={notice} />;
}
