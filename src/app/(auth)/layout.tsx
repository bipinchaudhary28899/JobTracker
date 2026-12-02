import type { CSSProperties } from "react";
import Link from "next/link";
import { AnimatedLogo } from "@/components/animated-logo";
import { Logo } from "@/components/logo";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  // A decorative heatmap strip so the sign-in page previews the product.
  const cells = Array.from({ length: 7 * 26 }, (_, i) => {
    const v = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
    return v < 0.35 ? 0 : v < 0.55 ? 1 : v < 0.75 ? 2 : v < 0.9 ? 3 : 4;
  });
  // The logo plays its entry once per page load (the layout stays mounted between sign-in and
  // sign-up). Phones show it at the top; wider screens in the brand panel. The form never waits on it.
  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <div className="flex flex-col px-6 py-8 sm:px-10">
        <Link href="/" className="w-fit lg:hidden" aria-label="JobTracker home">
          <AnimatedLogo className="h-7 w-auto" />
        </Link>
        <div className="hidden lg:block"><Logo /></div>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="jt-after w-full max-w-sm" style={{ "--jt-delay": "0.1s" } as CSSProperties}>{children}</div>
        </div>
        <p className="text-xs text-muted-foreground">
          Your data is private to your account. <Link href="/privacy" className="underline underline-offset-4 hover:text-foreground">Privacy notice</Link>
        </p>
      </div>
      <div className="relative hidden overflow-hidden border-l border-border bg-sidebar lg:flex lg:flex-col lg:justify-center lg:px-14">
        <div className="pointer-events-none absolute -top-40 right-0 size-[520px] rounded-full bg-primary/10 blur-3xl" />
        <AnimatedLogo tagline className="-ml-6 h-auto w-80 max-w-full" />
        <h2 className="jt-after mt-8 max-w-md text-3xl font-bold tracking-tight text-balance" style={{ "--jt-delay": "1.45s" } as CSSProperties}>
          Every application, interview and offer in one place.
        </h2>
        <p className="jt-after mt-3 max-w-md text-muted-foreground" style={{ "--jt-delay": "1.55s" } as CSSProperties}>
          Log applications, portals and interview prep in seconds. Show up every day and watch the squares turn green.
        </p>
        <div className="mt-10 grid w-fit grid-flow-col grid-rows-7 gap-[3px]" aria-hidden>
          {cells.map((l, i) => (
            <div
              key={i}
              className={`heat-${l} jt-cell size-3 rounded-[3px]`}
              // Left-to-right wave, slightly staggered down each column.
              style={{ "--i": Math.floor(i / 7) + (i % 7) * 0.35 } as CSSProperties}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
