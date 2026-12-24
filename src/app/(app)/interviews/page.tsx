import { InterviewsView } from "@/components/interviews-view";
import { requireUser } from "@/lib/auth/session";
import { getInterviews } from "@/lib/interviews";

// Per-student data: render on request.
export const instant = false;
export const metadata = { title: "Interviews" };

export default async function InterviewsPage() {
  const { userId } = await requireUser();
  return <InterviewsView {...await getInterviews(userId)} />;
}
