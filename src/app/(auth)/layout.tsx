import { Logo } from "@/components/logo";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  // A decorative heatmap strip so the sign-in page previews the product.
  const cells = Array.from({ length: 7 * 26 }, (_, i) => {
    const v = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
    return v < 0.35 ? 0 : v < 0.55 ? 1 : v < 0.75 ? 2 : v < 0.9 ? 3 : 4;
  });
  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <div className="flex flex-col px-6 py-8 sm:px-10">
        <Logo />
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-sm">{children}</div>
        </div>
        <p className="text-xs text-muted-foreground">Your data is private to your account.</p>
      </div>
      <div className="relative hidden overflow-hidden border-l border-border bg-sidebar lg:flex lg:flex-col lg:justify-center lg:px-14">
        <div className="pointer-events-none absolute -top-40 right-0 size-[520px] rounded-full bg-primary/10 blur-3xl" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/jobtracker-logo-tagline-on-dark.svg" alt="JobTracker — Manifest Your Next Job." className="-ml-6 w-80 max-w-full" />
        <h2 className="mt-8 max-w-md text-3xl font-bold tracking-tight text-balance">
          Every application, interview and offer in one place.
        </h2>
        <p className="mt-3 max-w-md text-muted-foreground">
          Log applications, portals and interview prep in seconds. Show up every day and watch the squares turn green.
        </p>
        <div className="mt-10 grid w-fit grid-flow-col grid-rows-7 gap-[3px]">
          {cells.map((l, i) => (
            <div key={i} className={`heat-${l} size-3 rounded-[3px]`} />
          ))}
        </div>
      </div>
    </div>
  );
}
