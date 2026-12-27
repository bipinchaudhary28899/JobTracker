/** Shown when there is nothing to make a video from. */
export function WrapEmpty({ year, children }: { year: number; children?: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">Nothing to wrap up yet</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Your {year} video is made from the applications you sent this year, and there are none in your tracker.
        Add them with the dates you applied and it will be here until 31 December.
      </p>
      {children}
    </div>
  );
}
