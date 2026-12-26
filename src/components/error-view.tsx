"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertTriangle, RotateCw } from "lucide-react";
import { JtLoader } from "@/components/jt-loader";
import { Button } from "@/components/ui/button";
import { countRetry, errorReference, isCutOff, mayRetry } from "@/lib/page-errors";

/**
 * What a page shows when it fails to render. Server errors reach the browser without their
 * message (Next.js hides it); `digest` matches the entry in the server logs, so show that instead.
 * A page whose data was cut off on the way is loaded again by itself first.
 */
export function ErrorView({ error, retry, home = "/" }: { error: unknown; retry: () => void; home?: string }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const reference = errorReference(error);
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  const [retrying] = useState(() => !offline && isCutOff(error) && mayRetry());
  useEffect(() => {
    if (!retrying) return;
    const t = setTimeout(() => { countRetry(); retry(); }, 800);
    return () => clearTimeout(t);
    // Once per error: `retry` is a new function on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retrying]);
  if (retrying) return <div className="flex justify-center py-20"><JtLoader size={36} label="Loading the page again" /></div>;
  return (
    <div role="alert" className="mx-auto flex max-w-md flex-col items-center px-6 py-20 text-center">
      <div className="grid size-12 place-items-center rounded-full bg-destructive/10 text-destructive">
        <AlertTriangle className="size-6" aria-hidden />
      </div>
      <h1 className="mt-5 text-xl font-semibold tracking-tight">{offline ? "You're offline" : "Something went wrong"}</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {offline
          ? "Check your connection, then try again. Nothing you saved is lost."
          : "This page didn't load. Your data is safe. Try again"}{!offline && (reference ? ", and if it keeps happening, let us know the reference below." : ".")}
      </p>
      {reference && <p className="mt-3 font-mono text-xs text-muted-foreground">Reference: {reference}</p>}
      <div className="mt-6 flex gap-2">
        <Button onClick={() => retry()}><RotateCw /> Try again</Button>
        <Button variant="outline" asChild><Link href={home}>Go to dashboard</Link></Button>
      </div>
    </div>
  );
}
