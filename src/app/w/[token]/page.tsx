import type { Metadata } from "next";
import { connection } from "next/server";
import { WrapEmpty } from "@/components/wrap/wrap-empty";
import { WrapView } from "@/components/wrap/wrap-view";
import { readWrapLink } from "@/lib/wrap-link";
import { getWrap } from "@/lib/wrap-server";

// The year wrap opened from the Android app (see src/lib/wrap-link.ts). Shows the wrap and nothing else.
export const instant = false;
export const metadata: Metadata = { title: "Year wrap", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function WrapLinkPage({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const userId = await readWrapLink((await params).token);
  // No profile: the account was deleted after the link was made.
  const result = userId ? await getWrap(userId).catch(() => null) : null;
  return (
    <main className="min-h-dvh px-4 py-6">
      {!result ? (
        <div className="mx-auto max-w-md py-16 text-center">
          <h1 className="text-2xl font-semibold tracking-tight">This link has ended</h1>
          <p className="mt-2 text-sm text-muted-foreground">Open your wrap from the JobTracker app again. It&rsquo;s there from 25 to 31 December.</p>
        </div>
      ) : result.wrap ? <WrapView data={result.wrap} /> : <WrapEmpty year={result.year} />}
    </main>
  );
}
