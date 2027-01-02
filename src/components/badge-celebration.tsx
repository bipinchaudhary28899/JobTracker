"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { Button } from "@/components/ui/button";
import { badgeArt, TIER_COLOR, TIER_LABEL } from "@/lib/achievements";
import { badgesCelebrated } from "@/lib/badge-actions";
import { type BadgeCelebration as Badge, type DueBadges, NOTHING_DUE } from "@/lib/badge-celebration";
import { cn } from "@/lib/utils";

/** Each badge's outline, in a box from -100 to 100, for the rings that burst out of it. */
const OUTLINE: Record<Badge["shape"], string> = {
  hex: "M0-68 59-34V34L0 68-59 34V-34Z",
  round: "M0-62A62 62 0 1 1 0 62 62 62 0 1 1 0-62Z",
  crest: "M0-64A64 64 0 1 1 0 64 64 64 0 1 1 0-64Z",
  shield: "M0-66C18-54 38-50 56-50V-4C56 32 32 54 0 68-32 54-56 32-56-4V-50C-38-50-18-54 0-66Z",
};
/** Sparks around the badge, cut like its facets, and the flakes of old metal. The same every time. */
const SPARKS = Array.from({ length: 26 }, (_, i) => ({
  angle: i * 13.85 + (i % 2) * 4, far: 84 + ((i * 7) % 5) * 9, size: [1, 0.55, 0.75][i % 3], tone: i % 3, wait: (i % 4) * 45,
}));
const CHIPS = Array.from({ length: 16 }, (_, i) => {
  const up = i / 16; // from the bottom of the badge to the top, just behind the line
  return {
    x: 12 + ((i * 37) % 76), y: 86 - up * 74, size: 5 + ((i * 5) % 4) * 2,
    dx: (((i * 29) % 11) - 5) * 9, turn: 160 + ((i * 53) % 7) * 60, wait: 1450 + up * 850,
  };
});

const load = (src: string) => { const img = new Image(); img.src = src; return img.decode().catch(() => {}); };
const art = (b: Badge, tier: Badge["to"]["tier"]) => badgeArt(b.key, tier, 512);

/**
 * Plays when a badge is earned or levels up (`due`, from src/lib/badge-celebration.ts): the new metal rises
 * through the badge and its colour, number and level change as it passes. Several play one after another.
 * With reduced motion the new badge is simply there. The styles are the "Badge celebration" block in globals.css.
 */
export function BadgeCelebration({ due }: { due: DueBadges }) {
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(NOTHING_DUE);
  const [i, setI] = useState(0);
  const played = useRef(new Set<string>()); // `due` stays as it was until the page's next refresh
  const content = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const id = (b: Badge) => `${b.key}:${b.to.at}`;
    const show = due.show.filter((b) => !played.current.has(id(b)));
    if (open || !show.length) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let gone = false;
    // Waits for the page to be looked at, so it never plays in a background tab, and for both pictures.
    const start = () => {
      if (document.hidden) return;
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const pictures = show.slice(0, 1).flatMap((b) => [load(art(b, b.to.tier)), b.from && load(art(b, b.from.tier))]);
        await Promise.race([Promise.all(pictures), new Promise((ok) => setTimeout(ok, 4000))]);
        if (gone || document.hidden || played.current.has(id(show[0]))) return;
        show.forEach((b) => played.current.add(id(b)));
        badgesCelebrated(due.levels).catch(() => {});
        setNow({ ...due, show });
        setI(0);
        setOpen(true);
      }, 500);
    };
    start();
    document.addEventListener("visibilitychange", start);
    return () => { gone = true; clearTimeout(timer); document.removeEventListener("visibilitychange", start); };
  }, [due, open]);

  const b = now.show[i];
  const upcoming = now.show[i + 1];
  useEffect(() => {
    if (open && upcoming) { load(art(upcoming, upcoming.to.tier)); if (upcoming.from) load(art(upcoming, upcoming.from.tier)); }
  }, [open, upcoming]);

  const next = () => (upcoming ? setI(i + 1) : setOpen(false));
  return (
    <DialogPrimitive.Root open={open && !!b} onOpenChange={setOpen}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-background/90 backdrop-blur-md duration-300 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
        <DialogPrimitive.Content
          ref={content}
          data-celebration
          onOpenAutoFocus={(e) => { e.preventDefault(); content.current?.focus(); }}
          className="fixed inset-0 z-50 grid place-items-center overflow-x-hidden overflow-y-auto p-6 text-center outline-none duration-200 data-closed:animate-out data-closed:fade-out-0"
        >
          {b && <Moment key={`${b.key}:${b.to.at}`} b={b} last={!upcoming} more={now.more} count={now.show.length > 1 ? `${i + 1} of ${now.show.length}` : null} onNext={next} onClose={() => setOpen(false)} />}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function Moment({ b, last, more, count, onNext, onClose }: { b: Badge; last: boolean; more: number; count: string | null; onNext: () => void; onClose: () => void }) {
  const to = TIER_COLOR[b.to.tier];
  const from = b.from ? TIER_COLOR[b.from.tier] : "#8a8c93";
  const art512 = art(b, b.to.tier);
  const at = b.tiers.indexOf(b.to.tier);
  const was = b.from ? b.tiers.indexOf(b.from.tier) : -1;
  const wait = (s: number) => ({ "--wait": `${s}s` }) as CSSProperties;
  return (
    <div className="flex w-full max-w-sm flex-col items-center" style={{ "--from": from, "--to": to, "--bd-art": `url(${art512})` } as CSSProperties}>
      <div className="bc-stage size-72" aria-hidden>
        <span className="bc-glow bc-glow-old" />
        <span className="bc-glow bc-glow-new" />
        <svg viewBox="-100 -100 200 200" className="bc-burst">
          <path className="bc-ring" d={OUTLINE[b.shape]} />
          <path className="bc-ring bc-ring-2" d={OUTLINE[b.shape]} />
          {SPARKS.map((s) => (
            <g key={s.angle} transform={`rotate(${s.angle})`}>
              <g className={`bc-spark bc-tone-${s.tone}`} style={{ "--far": `${-s.far}px`, "--wait": `${s.wait}ms` } as CSSProperties}>
                <path d="M0-7 3.5 0 0 7-3.5 0Z" transform={`scale(${s.size})`} />
              </g>
            </g>
          ))}
        </svg>
        <div className="bc-badge bc-pop">
          <div className="bc-layer bc-heat">
            <div className="bc-tilt">
              {/* eslint-disable-next-line @next/next/no-img-element -- both are loaded before this opens */}
              <img className={cn("bc-old", !b.from && "bc-blank")} src={art(b, b.from?.tier ?? b.to.tier)} alt="" draggable={false} />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="bc-new" src={art512} alt="" draggable={false} />
              <span className="bc-cut"><span className="bc-line" /><span className="bc-shine" /></span>
            </div>
          </div>
          {CHIPS.map((c) => (
            <span key={c.wait} className="bc-chip" style={{ "--x": `${c.x}%`, "--y": `${c.y}%`, "--size": `${c.size}px`, "--dx": `${c.dx}px`, "--turn": `${c.turn}deg`, "--wait": `${c.wait}ms` } as CSSProperties} />
          ))}
        </div>
      </div>
      {/* In front of the burst, so the words stay readable. */}
      <div className="relative flex flex-col items-center">
        <p className="text-sm text-muted-foreground" aria-hidden>{b.from ? "Level up" : "New badge"}{count && ` · ${count}`}</p>
        <DialogPrimitive.Title className="mt-1 text-xl font-semibold tracking-tight">
          {b.name}<span className="sr-only">{b.from ? `, now ${b.word}` : b.tiers.length ? `, ${b.word} earned` : ", earned"}</span>
        </DialogPrimitive.Title>
        <p className="bc-word mt-1 text-3xl font-bold tracking-tight" aria-hidden>
          <span className="bc-word-old status-ink" style={{ "--status": from } as CSSProperties}>{b.from ? TIER_LABEL[b.from.tier] : "Not earned"}</span>
          <span className="bc-word-new status-ink" style={{ "--status": to } as CSSProperties}>{b.word}</span>
        </p>
        {b.tiers.length > 0 && (
          <div className="mt-4 flex w-56 gap-1" aria-hidden>
            {b.tiers.map((t, n) => (
              <span key={t} className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                {n <= at && <span className={cn("status-fill block h-full rounded-full", n > was && "bc-step")} style={{ "--status": TIER_COLOR[t] } as CSSProperties} />}
              </span>
            ))}
          </div>
        )}
        <DialogPrimitive.Description className="bc-rise mt-4 text-sm text-balance text-muted-foreground" style={wait(2.6)}>
          {b.detail}{last && more > 0 && ` You also earned ${more} more.`}
        </DialogPrimitive.Description>
        <div className="bc-rise mt-6 flex items-center gap-2" style={wait(2.8)}>
          {last
            ? <Button variant="outline" asChild><Link href={more ? "/achievements" : `/achievements#${b.key}`} onClick={onClose}>See badges</Link></Button>
            : <Button variant="outline" onClick={onClose}>Skip</Button>}
          <Button onClick={onNext}>{last ? "Continue" : "Next badge"}</Button>
        </div>
      </div>
    </div>
  );
}
