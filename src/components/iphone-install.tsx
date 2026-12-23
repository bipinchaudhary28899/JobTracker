"use client";

import { Copy, Share, SquarePlus } from "lucide-react";
import { toast } from "sonner";
import { Section } from "@/components/settings-form";
import { Button } from "@/components/ui/button";

/** iPhone, iPod or iPad. iPadOS Safari calls itself a Mac, so a "Mac" with a touch screen is an iPad. */
export function isAppleMobile(): boolean {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

/** Already running from the Home Screen (no browser bars), so there is nothing to install. */
export function isInstalledApp(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

const strong = "font-medium text-foreground";

/**
 * Apple doesn't let a website hand out an installable file like the Android APK (that needs the App
 * Store or TestFlight), so iPhones install the site itself: Share › Add to Home Screen.
 */
export function IphoneSteps() {
  return (
    <ol className="list-decimal space-y-1.5 pl-5 text-sm text-muted-foreground">
      <li>Open this site in <span className={strong}>Safari</span>.</li>
      <li>
        Tap <Share className="inline size-4 align-text-bottom text-foreground" aria-hidden /> <span className={strong}>Share</span>.
        If you don&rsquo;t see it, tap <span className={strong}>•••</span> first.
      </li>
      <li>
        Scroll down and tap <SquarePlus className="inline size-4 align-text-bottom text-foreground" aria-hidden />{" "}
        <span className={strong}>Add to Home Screen</span>. If there&rsquo;s an <span className={strong}>Open as Web App</span> switch, keep it on.
      </li>
      <li>Tap <span className={strong}>Add</span>, open JobTracker from your Home Screen and sign in with this same account.</li>
    </ol>
  );
}

export function CopySiteLink({ className, size }: { className?: string; size?: "sm" }) {
  return (
    <Button
      variant="outline" size={size} className={className}
      onClick={() => navigator.clipboard.writeText(window.location.origin).then(
        () => toast.success("Link copied. Open it in Safari on your iPhone."),
        () => toast.error("Couldn't copy the link"),
      )}
    >
      <Copy /> Copy link for iPhone
    </Button>
  );
}

export function IphoneCard() {
  return (
    <Section id="iphone" title="iPhone and iPad app">
      <div className="space-y-3 text-sm text-muted-foreground">
        <p>
          Install JobTracker from Safari. It gets its own icon and opens full screen, with this same account. There is no
          file to download, and it&rsquo;s always the latest version.
        </p>
        <CopySiteLink size="sm" />
        <IphoneSteps />
        <p>It needs an internet connection. Phone notifications are only in the Android app for now; your inbox works on both.</p>
      </div>
    </Section>
  );
}
