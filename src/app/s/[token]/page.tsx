import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ShareCard } from "@/components/share-card";
import { readShare } from "@/lib/share";
import { periodLabel, shareTitle, statPhrase } from "@/lib/share-types";

// A public "Share my journey" card. The link holds a signed snapshot the student chose to share;
// nothing else about them is read. Not indexed by search engines.
export const instant = false;

type Props = { params: Promise<{ token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  // Read at request time, never prerendered or cached: a link that was turned off must stop at once.
  await connection();
  const s = await readShare((await params).token);
  if (!s) return { title: "Link no longer shared", robots: { index: false } };
  const who = s.name ? `${s.name}: ` : "";
  const title = `${who}${shareTitle(s)}`;
  const description = s.stats.length
    ? `${s.stats.map((x) => statPhrase(x.key, x.value)).join(" · ")} · ${periodLabel(s)}. Tracked with JobTracker.`
    : "A job search tracked with JobTracker.";
  return {
    title,
    description,
    robots: { index: false, follow: false },
    openGraph: { title, description, type: "article", siteName: "JobTracker", url: `/s/${(await params).token}` },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function SharePage({ params }: Props) {
  await connection();
  const s = await readShare((await params).token);
  if (!s) notFound();
  return (
    <main className="dark min-h-dvh bg-background px-4 py-10 text-foreground sm:py-16">
      <div className="mx-auto max-w-2xl">
        <ShareCard s={s} />
        <div className="mt-8 flex flex-col items-center gap-3 text-center">
          <p className="text-sm text-muted-foreground">
            Every application, interview and offer in one place, with streaks that keep you going.
          </p>
          <Link href="/signup" className="rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90">
            Track your own job search with JobTracker
          </Link>
          <p className="text-xs text-muted-foreground">
            Shared by {s.name ?? "a JobTracker user"} on {new Date(s.on + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}.
            The numbers come from their tracker on that day.
          </p>
        </div>
      </div>
    </main>
  );
}
