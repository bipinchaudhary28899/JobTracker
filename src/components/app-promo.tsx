"use client";

import { useEffect, useState } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { BrandIcon } from "@/components/brand-icons";
import { CopySiteLink, IphoneSteps, isAppleMobile, isInstalledApp } from "@/components/iphone-install";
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
 * A pop-up inviting students to get the app: the APK on Android (the same link as Settings › Android
 * app), Add to Home Screen steps on iPhone/iPad, and both on a computer. Shows a few seconds after
 * opening the site, never inside the installed app; "Not now" waits a week, downloading or "Got it"
 * waits a month, "Don't show again" stops it on this browser.
 */
export function AppPromo() {
  const [open, setOpen] = useState(false);
  const [device, setDevice] = useState<"android" | "ios" | "computer">("computer");

  useEffect(() => {
    if (isInstalledApp() || !due()) return;
    const t = setTimeout(() => {
      if (document.querySelector("[data-celebration]")) return; // one pop-up at a time: this one waits for the next visit
      setDevice(isAppleMobile() ? "ios" : /Android/i.test(navigator.userAgent) ? "android" : "computer");
      setOpen(true);
    }, 4000);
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
            {device === "ios"
              ? "Your heatmap, applications, interview rounds and inbox, full screen from your Home Screen. Same account."
              : device === "android"
                ? "Your heatmap, applications, interview rounds, inbox and phone reminders, in your pocket. Same account, nothing to set up."
                : "Your heatmap, applications, interview rounds and inbox, in your pocket. Same account, nothing to set up."}
          </DialogDescription>
        </DialogHeader>
        {device === "ios" ? (
          <div className="space-y-4">
            <IphoneSteps />
            <Button className="w-full" size="lg" onClick={() => close(30)}>Got it</Button>
          </div>
        ) : (
          <div className="space-y-2">
            <Button asChild className="w-full" size="lg">
              <a href={ANDROID_APK_URL} target="_blank" rel="noopener noreferrer" onClick={() => close(30)}>
                <BrandIcon name="download" dot={false} /> Download for Android
              </a>
            </Button>
            {device === "computer" && (
              <div className="grid gap-2 sm:grid-cols-2">
                <Button
                  variant="outline"
                  onClick={() => navigator.clipboard.writeText(ANDROID_APK_URL).then(() => toast.success("Link copied. Open it on your Android phone."), () => {})}
                >
                  <Copy /> Copy link for Android
                </Button>
                <CopySiteLink />
              </div>
            )}
            <p className="text-center text-xs text-muted-foreground">
              {device === "android"
                ? "Open the downloaded file and allow installing from your browser when Android asks."
                : "Android: open the link on your phone, then the downloaded file. iPhone: open the link in Safari, then Share › Add to Home Screen."}
            </p>
          </div>
        )}
        <div className="flex justify-between gap-2 border-t border-border pt-3">
          <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => close("never")}>Don&rsquo;t show again</Button>
          <Button variant="ghost" size="sm" onClick={() => close(7)}>Not now</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
