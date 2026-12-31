"use client";

import { Check, CircleAlert, Clock, Loader2, X } from "lucide-react";
import { JtLoader } from "@/components/jt-loader";
import { Button } from "@/components/ui/button";
import { describing, meanwhile, summary, type Live, type SiteState } from "@/lib/check-all";
import { cn } from "@/lib/utils";

const openings = (n: number) => `${n} new ${n === 1 ? "opening" : "openings"}`;

function Row({ s, checking }: { s: SiteState; checking: boolean }) {
  const [Icon, tone] = s.state === "read" ? [Check, "text-primary"] as const : s.state === "later" && checking ? [Clock, "text-muted-foreground"] as const : [CircleAlert, "text-muted-foreground"] as const;
  return (
    <li className="flex items-start gap-2.5 py-1.5 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1">
      <Icon aria-hidden className={cn("mt-0.5 size-4 shrink-0", tone)} />
      <span className="min-w-0 flex-1">
        {s.company}
        {s.state !== "read" && s.why && <span className="block text-xs text-muted-foreground">{s.why}{s.state === "later" && checking ? " Trying again soon." : ""}</span>}
      </span>
      <span className={cn("shrink-0 text-xs tabular-nums", s.found ? "font-medium text-primary" : "text-muted-foreground")}>
        {s.found ? openings(s.found) : s.state === "read" ? "Nothing new" : s.state === "later" && checking ? "Waiting" : "Not read"}
      </span>
    </li>
  );
}

/** The check as it happens: which companies are being read, which are done and what each one had. Stays afterwards until closed. */
export function CheckProgress({ live, checking, onClose }: { live: Live | null; checking: boolean; onClose: () => void }) {
  const box = "surface rounded-xl border border-border p-4 text-sm";
  if (!live) return <div className={box}><JtLoader size={36} label="Starting the check" /></div>;
  const { reading, finished, done, total, found, later, jobs } = summary(live);
  const waiting = total - done - later - reading.filter((s) => !s.settled).length;
  const allRead = checking && total > 0 && done === total;
  const title = !checking ? "Check finished" : allRead ? "Reading the job descriptions" : "Checking career sites";
  return (
    <section aria-label="Check for new openings" className={box}>
      <div className="flex items-center gap-2.5">
        {checking ? <Loader2 aria-hidden className="size-4 animate-spin text-primary" /> : <Check aria-hidden className="size-4 text-primary" />}
        <h2 role="status" className="font-medium">{title}</h2>
        <span className="ml-auto shrink-0 tabular-nums text-muted-foreground">{done} of {total}<span className="max-sm:sr-only"> companies</span></span>
        {!checking && <Button variant="ghost" size="icon" className="-my-2 -mr-2" onClick={onClose} aria-label="Close the check"><X /></Button>}
      </div>
      <div role="progressbar" aria-label="Companies checked" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        <span className={cn(found > 0 && "font-medium text-foreground")}>{openings(found)}{checking ? " so far" : ""}</span>
        {allRead ? <> · {describing(jobs)}</>
          : checking ? <>{waiting > 0 && ` · ${waiting} still to come`}{later > 0 && ` · ${later} to try again`} · This can take several minutes. Keep this page open.</> : null}
      </p>

      {checking && !allRead && (
        <div className="mt-4">
          <h3 className="text-xs text-muted-foreground">Checking now</h3>
          {reading.length ? (
            <ul className="mt-1.5 flex flex-wrap gap-1.5">
              {reading.map((s) => (
                <li key={s.id} className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-2.5 py-1 text-xs font-medium">
                  <Loader2 aria-hidden className="size-3 animate-spin" /> {s.company}
                </li>
              ))}
            </ul>
          ) : <p className="mt-1.5 text-xs">{meanwhile(live)}</p>}
        </div>
      )}

      {finished.length > 0 && (
        <div className="mt-4">
          <h3 className="text-xs text-muted-foreground">{checking ? "Checked" : "What was checked"}</h3>
          <ul tabIndex={0} aria-label="Companies checked" className="mt-1 max-h-64 divide-y divide-border overflow-y-auto overscroll-contain pr-2 scrollbar-thin">
            {finished.map((s) => <Row key={s.id} s={s} checking={checking} />)}
          </ul>
        </div>
      )}
    </section>
  );
}
