import type { Metadata } from "next";
import { PeopleTable } from "@/components/admin/people-table";
import { getPeople } from "@/lib/admin";
import { requireAdmin } from "@/lib/admin-session";
import { needsHelp } from "@/lib/admin-stats";

export const instant = false;
export const metadata: Metadata = { title: "People - Admin" };

export default async function PeoplePage({ searchParams }: PageProps<"/admin/people">) {
  const { userId } = await requireAdmin();
  const { show } = await searchParams;
  const people = await getPeople(userId);
  // eslint-disable-next-line react-hooks/purity -- a server component, rendered once per request
  const now = Date.now();
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">People</h1>
        <p className="mt-1 text-sm text-muted-foreground">Everyone with an account and how their job search is going. Open a name for the full record.</p>
      </div>
      <PeopleTable people={people.map((p) => ({ ...p, help: needsHelp(p, now) }))} start={show === "help" ? "help" : "all"} />
    </div>
  );
}
