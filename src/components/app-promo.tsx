"use client";

import { useEffect, useState } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { BrandIcon } from "@/components/brand-icons";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ANDROID_APK_URL } from "@/lib/app-links";

const KEY = "jt-app-promo";
const DAY = 86_400_000;

/** When the pop-up may show again: never after "Don't show again", else a while after the last answer. */
function due(): boolean {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "never") return false;
    return !v || Date.now() >= Number(v);
  } catch {
    return false;
  }
}
function snooze(days: number | "never") {
  try { localStorage.setItem(KEY, days === "never" ? "never" : String(Date.now() + days * DAY)); } catch {}
}

/**
 * A pop-up inviting students to get the Android app (the same APK link as Settings › Android app).
 * Shows a few seconds after opening the site, not on iPhone/iPad (no APK there); "Not now" waits a
 * week, downloading waits a month, "Don't show again" stops it on this browser.
 */
export function AppPromo() {
  const [open, setOpen] = useState(false);
  const [android, setAndroid] = useState(false);

  useEffect(() => {
    const ua = navigator.userAgent;
    if (/iPhone|iPad|iPod/i.test(ua) || !due()) return;
    const t = setTimeout(() => { setAndroid(/Android/i.test(ua)); setOpen(true); }, 4000);
    return () => clearTimeout(t);
  }, []);

  const close = (days: number | "never") => { snooze(days); setOpen(false); };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) close(7); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader className="items-center text-center sm:text-center">
          <div className="mb-2 grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary">
            <BrandIcon name="download" className="size-7" />
          </div>
          <DialogTitle>Get the JobTracker app</DialogTitle>
          <DialogDescription>
            Your heatmap, applications, interview rounds, inbox and phone reminders, in your pocket. Same account, nothing to set up.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Button asChild className="w-full" size="lg">
            <a href={ANDROID_APK_URL} target="_blank" rel="noopener noreferrer" onClick={() => close(30)}>
              <BrandIcon name="download" dot={false} /> Download for Android
            </a>
          </Button>
          {!android && (
            <Button
              variant="outline" className="w-full"
              onClick={() => navigator.clipboard.writeText(ANDROID_APK_URL).then(() => toast.success("Link copied. Open it on your Android phone."), () => {})}
            >
              <Copy /> Copy link for your phone
            </Button>
          )}
          <p className="text-center text-xs text-muted-foreground">
            {android
              ? "Open the downloaded file and allow installing from your browser when Android asks."
              : "Open the link on your Android phone, then open the downloaded file to install."}
          </p>
        </div>
        <div className="flex justify-between gap-2 border-t border-border pt-3">
          <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => close("never")}>Don&rsquo;t show again</Button>
          <Button variant="ghost" size="sm" onClick={() => close(7)}>Not now</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
