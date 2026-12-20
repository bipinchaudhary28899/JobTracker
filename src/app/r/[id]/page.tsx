import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ReferOfferForm } from "@/components/refer-offer-form";
import { readReferPage } from "@/lib/referrals";

// A public "Refer me" page (e.g. shared in an alumni WhatsApp group): who the student is, the jobs
// they'd like referrals for, and a short form to offer one. Not indexed.
export const instant = false;
type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await connection();
  const p = await readReferPage((await params).id);
  if (!p) return { title: "Link no longer active", robots: { index: false } };
  const companies = p.companies?.length ? p.companies : [...new Set(p.jobs.map((j) => j.company))];
  return {
    title: `Can you refer ${p.name}?`,
    description: `${p.name} is looking for referrals at ${companies.slice(0, 6).join(", ")}${companies.length > 6 ? " and more" : ""}.`,
    robots: { index: false, follow: false },
    openGraph: { title: `Can you refer ${p.name}?`, description: `${p.name} is looking for referrals. Work at one of these companies? Add your details and they'll reach out with the job ID.`, type: "website", siteName: "JobTracker", url: `/r/${(await params).id}` },
    twitter: { card: "summary_large_image", title: `Can you refer ${p.name}?` },
  };
}

export default async function ReferPage({ params }: Props) {
  await connection();
  const { id } = await params;
  const p = await readReferPage(id);
  if (!p) notFound();
  return (
    <main className="dark min-h-dvh bg-background px-4 py-10 text-foreground sm:py-14">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="space-y-2">
          <p className="text-sm font-medium text-primary">Referral request</p>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Can you refer {p.name}?</h1>
          <p className="text-sm leading-relaxed text-muted-foreground">{p.intro}</p>
          <div className="flex flex-wrap gap-3 text-sm">
            {p.links.linkedin && <a className="text-primary hover:underline" href={p.links.linkedin} target="_blank" rel="noopener noreferrer">LinkedIn</a>}
            {p.links.resume && <a className="text-primary hover:underline" href={p.links.resume} target="_blank" rel="noopener noreferrer">Resume</a>}
          </div>
        </div>
        <ReferOfferForm id={id} jobs={p.jobs} companies={p.companies ?? []} name={p.name} />
        <p className="text-center text-xs text-muted-foreground">Shared with JobTracker. Your details go only to {p.name}.</p>
      </div>
    </main>
  );
}
