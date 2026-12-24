import { SalaryView } from "@/components/salary-view";
import { requireUser } from "@/lib/auth/session";
import { getSalary } from "@/lib/salary-server";

// Per-student data: render on request.
export const instant = false;

export const metadata = { title: "Salary" };

/** `?app=<id>` opens the form for that application. */
export default async function SalaryPage({ searchParams }: PageProps<"/salary">) {
  const { userId } = await requireUser();
  const [data, sp] = await Promise.all([getSalary(userId), searchParams]);
  const asked = data.apps.find((a) => a.id === sp.app)?.id ?? null;
  return <SalaryView key={asked ?? ""} data={data} openFor={asked} />;
}
