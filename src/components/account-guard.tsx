"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { RotateCw, TriangleAlert } from "lucide-react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { onRefused, pageOpenedFor } from "@/lib/account-guard";

const CHANNEL = "jt-account";
const reload = () => window.location.reload();

/**
 * Put on every signed-in page. Marks which account the page belongs to, so the server can refuse its
 * saves after the browser signs in to another one, and tells the student as soon as that happens in
 * another tab. "Not yet" leaves the page readable, to copy out anything typed.
 */
export function AccountGuard({ account, email }: { account: string; email: string }) {
  const [changed, setChanged] = useState(false);
  const [asked, setAsked] = useState(false);

  // Layout effect: set before anything on the page can be clicked.
  useLayoutEffect(() => pageOpenedFor(account), [account]);

  useEffect(() => {
    const warn = () => { setChanged(true); setAsked(true); };
    const stop = onRefused(warn);
    if (typeof BroadcastChannel === "undefined") return stop;
    // Opening a page announces its account to the other tabs. Signing back in as this one clears the warning.
    const channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = (e) => {
      if (e.data !== account) return warn();
      setChanged(false);
      setAsked(false);
    };
    channel.postMessage(account);
    return () => { stop(); channel.close(); };
  }, [account]);

  if (!changed) return null;
  return (
    <>
      <div role="status" className="sticky top-0 z-50 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 border-b border-destructive/40 bg-background px-4 py-2 text-sm">
        <TriangleAlert className="size-4 shrink-0 text-destructive" aria-hidden />
        <span>This page belongs to {email}, but you&rsquo;re signed in to another account. Nothing here will save.</span>
        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={reload}><RotateCw /> Reload</Button>
      </div>
      <AlertDialog open={asked} onOpenChange={setAsked}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>You&rsquo;re signed in to another account</AlertDialogTitle>
            <AlertDialogDescription>
              This page was opened as {email}. This browser has since signed in to a different account, so nothing on this page
              will save. Reload to continue in the account you&rsquo;re signed in to now.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Not yet</AlertDialogCancel>
            <AlertDialogAction onClick={reload}>Reload page</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
