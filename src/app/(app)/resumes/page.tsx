import { ResumeLabView, type LabTab } from "@/components/resume-lab-view";
import { requireUser } from "@/lib/auth/session";
import { getResumeLab, resumeHistory } from "@/lib/resume-lab";

// Per-student data: render on request.
export const instant = false;

export const metadata = { title: "Resumes" };

const TABS: LabTab[] = ["match", "versions", "callbacks"];

export default async function ResumesPage({ searchParams }: PageProps<"/resumes">) {
  const { userId } = await requireUser();
  const sp = await searchParams;
  const tab = TABS.includes(sp.tab as LabTab) ? (sp.tab as LabTab) : "match";
  const lab = await getResumeLab(userId);
  const id = lab.resumes.find((r) => r.id === sp.resume)?.id
    ?? lab.resumes.find((r) => r.pending)?.id ?? lab.resumes.find((r) => r.number > 1)?.id ?? lab.resumes[0]?.id;
  const history = tab === "versions" && id ? await resumeHistory(userId, id) : null;
  return <ResumeLabView lab={lab} tab={tab} history={history} />;
}
