import { LinkedinView } from "@/components/linkedin-view";
import { requireUser } from "@/lib/auth/session";
import { getLinkedin } from "@/lib/linkedin-server";

// Per-student data: render on request.
export const instant = false;

export const metadata = { title: "LinkedIn analysis" };

export default async function LinkedinPage() {
  const { userId } = await requireUser();
  return <LinkedinView data={await getLinkedin(userId)} />;
}
