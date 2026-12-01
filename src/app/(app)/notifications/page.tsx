import { InboxView } from "@/components/notifications";
import { requireUser } from "@/lib/auth/session";
import { getInbox } from "@/lib/reminders";

// Per-student data: render on request.
export const instant = false;

export default async function NotificationsPage() {
  const { userId } = await requireUser();
  return <InboxView inbox={await getInbox(userId)} />;
}
