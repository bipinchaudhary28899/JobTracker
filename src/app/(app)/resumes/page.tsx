import { ResumeLabView, type LabTab } from "@/components/resume-lab-view";
import { requireUser } from "@/lib/auth/session";
import { resumesPage } from "@/lib/resume-lab";

// Per-student data: render on request.
export const instant = false;

export const metadata = { title: "Resumes" };

const TABS: LabTab[] = ["match", "versions", "callbacks"];

export default async function ResumesPage({ searchParams }: PageProps<"/resumes">) {
  const { userId } = await requireUser();
  const sp = await searchParams;
  const tab = TABS.includes(sp.tab as LabTab) ? (sp.tab as LabTab) : "match";
  const { lab, history } = await resumesPage(userId, { resume: typeof sp.resume === "string" ? sp.resume : null, versions: tab === "versions" });
  return <ResumeLabView lab={lab} tab={tab} history={history} />;
}
