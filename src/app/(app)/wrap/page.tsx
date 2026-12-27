import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { WrapEmpty } from "@/components/wrap/wrap-empty";
import { WrapView } from "@/components/wrap/wrap-view";
import { requireUser } from "@/lib/auth/session";
import { getWrap } from "@/lib/wrap-server";

export const metadata = { title: "Year wrap" };

// Per-student data: render on request.
export const instant = false;

export default async function WrapPage() {
  const { userId } = await requireUser();
  const result = await getWrap(userId);
  if (!result) notFound(); // up from 25 to 31 December only
  if (!result.wrap) {
    return (
      <WrapEmpty year={result.year}>
        <Button asChild className="mt-5"><Link href="/applications">Go to Applications</Link></Button>
      </WrapEmpty>
    );
  }
  return <WrapView data={result.wrap} />;
}
