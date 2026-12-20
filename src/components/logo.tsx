import Link from "next/link";
import { JobTrackerMark } from "@/components/brand-icons";

/** JobTracker horizontal lockup from the brand pack (mark + outlined wordmark). */
export function Logo({ collapsed = false, href = "/" }: { collapsed?: boolean; href?: string }) {
  return (
    <Link href={href} className="flex items-center" aria-label="JobTracker home">
      {collapsed ? (
        <JobTrackerMark className="h-6 w-auto" />
      ) : (
        <>
          {/* Ink lockup on the light theme, white on dark (both from the brand pack's geometry). */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/jobtracker-logo-horizontal-tight-on-light.svg" alt="JobTracker" className="h-7 w-auto dark:hidden" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/jobtracker-logo-horizontal-tight.svg" alt="JobTracker" className="hidden h-7 w-auto dark:block" />
        </>
      )}
    </Link>
  );
}
