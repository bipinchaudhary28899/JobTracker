"use client";

import { useEffect, useRef, useState } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { PremiumBadge } from "@/components/premium-badge";
import { Button } from "@/components/ui/button";
import { premiumWelcomeShown } from "@/lib/billing-actions";

const STAR = "M9.94 15.5A2 2 0 0 0 8.5 14.06l-6.14-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.14a.5.5 0 0 1 .96 0l1.58 6.14a2 2 0 0 0 1.44 1.44l6.14 1.58a.5.5 0 0 1 0 .96l-6.14 1.58a2 2 0 0 0-1.44 1.44l-1.58 6.14a.5.5 0 0 1-.96 0z";
/** Sparks around the disc: angle, distance, size, colour and a small delay, the same every time. */
const SPARKS = Array.from({ length: 22 }, (_, i) => ({
  angle: i * 16.4 + (i % 2) * 5, far: 64 + ((i * 7) % 5) * 9, size: [0.95, 0.5, 0.68][i % 3], tone: i % 3, wait: (i % 4) * 45,
}));

/**
 * Plays once when someone gets Premium (`due`, from src/lib/premium-welcome.ts): the sparkle draws itself on a
 * violet disc, bursts, and the words rise in. It stays until closed. With reduced motion it is simply there.
 * The styles are the "Premium celebration" block in globals.css.
 */
export function PremiumWelcome({ due, name }: { due: boolean; name: string }) {
  const [open, setOpen] = useState(false);
  const started = useRef(false);
  const content = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!due || started.current) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Waits for the page to be looked at, so it never plays in a background tab.
    const start = () => {
      if (document.hidden || started.current) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (document.hidden) return;
        started.current = true;
        premiumWelcomeShown().catch(() => {});
        setOpen(true);
      }, 600);
    };
    start();
    document.addEventListener("visibilitychange", start);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", start); };
  }, [due]);

  const first = name.trim().split(/\s+/)[0];
  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-background/90 backdrop-blur-md duration-300 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
        <DialogPrimitive.Content
          ref={content}
          onOpenAutoFocus={(e) => { e.preventDefault(); content.current?.focus(); }}
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-50 grid place-items-center overflow-y-auto p-6 text-center outline-none duration-200 data-closed:animate-out data-closed:fade-out-0"
        >
          <div className="pw flex w-full max-w-sm flex-col items-center">
            <svg aria-hidden viewBox="-104 -104 208 208" className="size-72 overflow-visible">
              <circle className="pw-ring" r="36" />
              <circle className="pw-ring pw-ring-2" r="36" />
              {SPARKS.map((s) => (
                <g key={s.angle} transform={`rotate(${s.angle})`}>
                  <g className={`pw-spark pw-tone-${s.tone}`} style={{ "--far": `${-s.far}px`, "--wait": `${s.wait}ms` } as React.CSSProperties}>
                    <path d={STAR} transform={`scale(${s.size}) translate(-12 -12)`} />
                  </g>
                </g>
              ))}
              <circle className="pw-disc" r="36" />
              <g transform="scale(1.75) translate(-12 -12)">
                <path className="pw-star" d={STAR} pathLength={1} />
              </g>
            </svg>
            <DialogPrimitive.Title className="pw-rise text-2xl font-semibold tracking-tight" style={{ "--wait": "1.15s" } as React.CSSProperties}>
              You&rsquo;re Premium{first ? `, ${first}` : ""}
            </DialogPrimitive.Title>
            <DialogPrimitive.Description className="pw-rise mt-2 text-sm text-muted-foreground" style={{ "--wait": "1.3s" } as React.CSSProperties}>
              Thank you for being here. This label now sits beside your name.
            </DialogPrimitive.Description>
            <div className="pw-rise mt-4" style={{ "--wait": "1.45s" } as React.CSSProperties}><PremiumBadge className="h-6 px-2.5 text-sm" /></div>
            <div className="pw-rise mt-7" style={{ "--wait": "1.6s" } as React.CSSProperties}>
              <Button onClick={() => setOpen(false)}>Continue</Button>
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
