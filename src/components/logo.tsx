import Link from "next/link";
import { JobTrackerMark } from "@/components/brand-icons";

/** JobTracker horizontal lockup from the brand pack (mark + outlined wordmark). */
export function Logo({ collapsed = false, href = "/" }: { collapsed?: boolean; href?: string }) {
  return (
    <Link href={href} className="flex items-center" aria-label="JobTracker home">
      {collapsed ? (
        <JobTrackerMark className="h-6 w-auto" />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src="/brand/jobtracker-logo-horizontal-tight.svg" alt="JobTracker" className="h-7 w-auto" />
      )}
    </Link>
  );
}
