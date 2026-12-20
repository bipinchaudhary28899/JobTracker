import { ContactsView } from "@/components/contacts-view";
import { requireUser } from "@/lib/auth/session";
import { listContacts } from "@/lib/contacts";

// Per-student data: render on request.
export const instant = false;

export const metadata = { title: "Contacts" };

export default async function ContactsPage() {
  const { userId } = await requireUser();
  return <ContactsView contacts={await listContacts(userId)} />;
}
