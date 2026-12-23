"use client";

import Image from "next/image";
import type { CSSProperties, PointerEvent } from "react";
import { badgeArt, type Tier } from "@/lib/achievements";
import { cn } from "@/lib/utils";

const turn = (el: HTMLElement, x: number, y: number) => {
  el.style.setProperty("--mx", x.toFixed(3));
  el.style.setProperty("--my", y.toFixed(3));
};

/**
 * One achievement badge: a 3D render (public/badges, made by scripts/badges) that turns toward the
 * pointer while the light moves across it. A level that isn't reached yet shows as a dark blank of
 * the same badge. Size it with a class ("size-24"); `large` loads the sharper file for 130 px and up.
 */
export function Badge3D({ badge, tier, reached = true, large, eager, alt = "", className }: {
  /** The badge's key in SERIES ("applications"). */
  badge: string;
  tier: Tier;
  reached?: boolean;
  large?: boolean;
  /** On screen as soon as the page opens, so don't wait to load it. */
  eager?: boolean;
  /** Leave empty when the badge's name is written next to it. */
  alt?: string;
  className?: string;
}) {
  const px = large ? 512 : 256;
  const src = badgeArt(badge, tier, px);
  const onMove = (e: PointerEvent<HTMLSpanElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    turn(e.currentTarget, ((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1);
  };
  return (
    <span
      className={cn("bd size-24", !reached && "bd-off", className)}
      style={{ "--bd-art": `url(${src})` } as CSSProperties}
      onPointerMove={reached ? onMove : undefined}
      onPointerLeave={(e) => turn(e.currentTarget, 0, 0)}
    >
      <span className="bd-turn">
        <Image src={src} alt={alt} width={px} height={px} loading={eager ? "eager" : "lazy"} unoptimized draggable={false} />
        {reached && <span className="bd-light" />}
      </span>
    </span>
  );
}
