import type { Metadata } from "next";
import { ApplicationsView } from "@/components/applications-view";
import { requireUser } from "@/lib/auth/session";
import { getFormOptions, getProfile, listApplications } from "@/lib/data";

export const metadata: Metadata = { title: "Applications" };

// Per-student data: render on request.
export const instant = false;

export default async function ApplicationsPage({ searchParams }: PageProps<"/applications">) {
  const { userId } = await requireUser();
  const sp = await searchParams;
  const [apps, options, profile] = await Promise.all([
    listApplications(userId),
    getFormOptions(userId),
    getProfile(userId),
  ]);
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  return (
    <ApplicationsView
      apps={apps}
      portals={options.portals}
      today={profile.today}
      initial={{ view: str("view") === "board" ? "board" : "table", status: str("status"), sort: str("sort") }}
    />
  );
}
