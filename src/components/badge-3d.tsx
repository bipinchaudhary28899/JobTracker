"use client";

import { type CSSProperties, type PointerEvent, type ReactNode, useRef } from "react";
import { type BadgeIcon, type BadgeShape, type Tier, TIER_COLOR } from "@/lib/achievements";
import { cn } from "@/lib/utils";

// A 3D achievement badge drawn in SVG: an extruded edge, a metallic rim, an inset bevel, a lit face,
// an embossed glyph, a gloss highlight and a label plate. Gradients and clip paths are shared through
// <BadgeDefs /> (render it once per page). The wrapper tilts toward the pointer for real depth.

type Look = Tier | "locked";

const PALETTE: Record<Look, { hi: string; mid: string; lo: string; face1: string; face2: string; ink: string; light: string }> = {
  bronze: { hi: "#ffd9b3", mid: "#c47a3f", lo: "#55290d", face1: "#f2b680", face2: "#94501f", ink: "#3f1c07", light: "#ffe8d1" },
  silver: { hi: "#ffffff", mid: "#b9c2cc", lo: "#4b545e", face1: "#f6f8fb", face2: "#8c97a3", ink: "#323a43", light: "#ffffff" },
  gold: { hi: "#fff7c7", mid: "#e8b422", lo: "#6a4500", face1: "#ffe684", face2: "#bd8705", ink: "#553600", light: "#fffbe0" },
  platinum: { hi: "#ffffff", mid: "#aac3dc", lo: "#2f455c", face1: "#eef8ff", face2: "#7b98b9", ink: "#1e3249", light: "#ffffff" },
  diamond: { hi: "#f2fdff", mid: "#5ccfff", lo: "#0b3a73", face1: "#d2f6ff", face2: "#2580d6", ink: "#062650", light: "#ffffff" },
  locked: { hi: "#5d636b", mid: "#34383e", lo: "#141619", face1: "#3b4047", face2: "#1d2024", ink: "#0c0d0f", light: "#737a83" },
};
const LOOKS = Object.keys(PALETTE) as Look[];


// Geometry, in a 100×112 view box: medallion centred at (50, 46), radius 40; plate below.
const CX = 50;
const CY = 46;
const R = 40;

function shapePath(shape: BadgeShape, s: number, dy = 0) {
  const r = R * s;
  const cy = CY + dy;
  if (shape === "round") return `M${CX - r},${cy}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0Z`;
  if (shape === "hex") {
    const pts = Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI / 3) * i - Math.PI / 2;
      return `${(CX + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`;
    });
    return `M${pts.join("L")}Z`;
  }
  // shield
  const w = r * 0.86;
  return [
    `M${CX - w},${cy - r * 0.74}`,
    `Q${CX},${cy - r * 1.06} ${CX + w},${cy - r * 0.74}`,
    `L${CX + w},${cy + r * 0.08}`,
    `Q${CX + w * 0.92},${cy + r * 0.7} ${CX},${cy + r * 1.02}`,
    `Q${CX - w * 0.92},${cy + r * 0.7} ${CX - w},${cy + r * 0.08}`,
    "Z",
  ].join(" ");
}

const SHAPES: BadgeShape[] = ["hex", "shield", "round"];
const FACE = 0.74;

/** Glyphs in a 19×19 box (same stroke style as the brand icons). */
const GLYPH: Record<BadgeIcon, ReactNode> = {
  applied: <path d="M2.5 9L16.5 3L11 16.5L8.5 10.5Z" />,
  company: <path d="M4 16V3H11V16M11 8H15.5V16M2.5 16H17M6.5 6.5H8.5M6.5 10H8.5" />,
  bolt: <path d="M10.5 1.5L4 10.5H9.5L8.5 17.5L15 8.5H9.5Z" />,
  week: <path d="M3 4.5H16V16H3ZM3 8.5H16M6.5 2.5V5.5M12.5 2.5V5.5M6 12.2H13" />,
  streak: <path d="M9.5 2.5C10 6 13.5 7 13.5 11A4 4 0 0 1 5.5 11C5.5 9 6.5 8 7.5 7C7.5 9 8.5 10 9.5 10C9.5 7 8 5.5 9.5 2.5Z" />,
  weekday: <path d="M3 4.5H16V16H3ZM3 8.5H16M6.5 2.5V5.5M12.5 2.5V5.5M6.5 12L8.7 14L12.5 10.3" />,
  calendar: <path d="M3 4.5H16V16H3ZM3 8.5H16M6.5 2.5V5.5M12.5 2.5V5.5" />,
  activity: <path d="M2 10H6L8 4.5L11 15.5L13 10H17" />,
  viewed: <><path d="M1.5 9.5C4.5 4.5 14.5 4.5 17.5 9.5C14.5 14.5 4.5 14.5 1.5 9.5Z" /><circle cx="9.5" cy="9.5" r="2.3" /></>,
  callback: <path d="M4 2.5H7.5L9 6.5L7 8C8 10.5 9 11.5 11 12.5L12.5 10.5L16.5 12V15.5C10 16.5 3 9.5 4 2.5Z" />,
  rate: <path d="M4 16V10M9.5 16V3.5M15 16V7" />,
  assessment: <path d="M4.5 4H14.5V16.5H4.5ZM7.5 2.5H11.5V5.5H7.5ZM7 11L9 13L12.5 9" />,
  interview: <path d="M3 4H16V13H9L5.5 16V13H3Z" />,
  cleared: <path d="M3 10L7.5 14.5L16 5" />,
  prep: <path d="M9.5 5C7.5 3.5 5 3.5 2.5 4V15C5 14.5 7.5 14.5 9.5 16C11.5 14.5 14 14.5 16.5 15V4C14 3.5 11.5 3.5 9.5 5ZM9.5 5V16" />,
  offer: <path d="M5.5 2.5H13.5V7.5A4 4 0 0 1 5.5 7.5ZM5.5 4H3V6A2.6 2.6 0 0 0 5.6 8.6M13.5 4H16V6A2.6 2.6 0 0 1 13.4 8.6M9.5 11.5V14.5M6 16.5H13" />,
  outreach: <path d="M2.5 4.5H16.5V14.5H2.5ZM2.5 5L9.5 10.5L16.5 5" />,
  portal: <><circle cx="9.5" cy="9.5" r="7" /><path d="M2.5 9.5H16.5M9.5 2.5C12 5 12 14 9.5 16.5C7 14 7 5 9.5 2.5Z" /></>,
};

const LOCK = <path d="M-3.2 -0.5H3.2V4.5H-3.2ZM-1.9 -0.5V-2.3A1.9 1.9 0 0 1 1.9 -2.3V-0.5" />;

/** Shared gradients, clip paths and filters. Render once on any page that shows badges. */
export function BadgeDefs() {
  return (
    <svg width="0" height="0" aria-hidden className="absolute" style={{ position: "absolute" }}>
      <defs>
        {LOOKS.map((t) => {
          const p = PALETTE[t];
          return (
            <g key={t}>
              <linearGradient id={`bd-${t}-rim`} x1="0.15" y1="0" x2="0.85" y2="1">
                <stop offset="0" stopColor={p.hi} />
                <stop offset="0.42" stopColor={p.mid} />
                <stop offset="0.58" stopColor={p.mid} />
                <stop offset="1" stopColor={p.lo} />
              </linearGradient>
              <linearGradient id={`bd-${t}-bevel`} x1="0.15" y1="0" x2="0.85" y2="1">
                <stop offset="0" stopColor={p.lo} />
                <stop offset="0.55" stopColor={p.mid} />
                <stop offset="1" stopColor={p.hi} />
              </linearGradient>
              <linearGradient id={`bd-${t}-side`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor={p.lo} />
                {/* Black on dark; on the light theme (globals.css) it ends in the metal's own dark tone. */}
                <stop offset="1" stopColor="#000" className="bd-side-end" style={{ "--bd-lo": p.lo } as React.CSSProperties} />
              </linearGradient>
              <radialGradient id={`bd-${t}-face`} cx="0.36" cy="0.3" r="0.85">
                <stop offset="0" stopColor={p.face1} />
                <stop offset="0.55" stopColor={p.mid} />
                <stop offset="1" stopColor={p.face2} />
              </radialGradient>
            </g>
          );
        })}
        <linearGradient id="bd-gloss" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.75" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="bd-sheen" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0.3" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="0.7" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="bd-iris" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ff9ad5" stopOpacity="0.35" />
          <stop offset="0.35" stopColor="#9ff7ff" stopOpacity="0.15" />
          <stop offset="0.7" stopColor="#c9a7ff" stopOpacity="0.3" />
          <stop offset="1" stopColor="#a6ffcf" stopOpacity="0.2" />
        </linearGradient>
        <radialGradient id="bd-ground" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#000" stopOpacity="0.55" />
          <stop offset="1" stopColor="#000" stopOpacity="0" />
        </radialGradient>
        {SHAPES.map((s) => (
          <g key={s}>
            <clipPath id={`bd-clip-face-${s}`}><path d={shapePath(s, FACE)} /></clipPath>
            <clipPath id={`bd-clip-rim-${s}`}><path d={shapePath(s, 1)} /></clipPath>
          </g>
        ))}
      </defs>
    </svg>
  );
}

/** Crystal facets for diamond badges: triangles fanning out from the centre. */
function Facets() {
  const n = 10;
  return (
    <g>
      {Array.from({ length: n }, (_, i) => {
        const a1 = (Math.PI * 2 * i) / n - Math.PI / 2;
        const a2 = (Math.PI * 2 * (i + 1)) / n - Math.PI / 2;
        const rr = R * 1.1;
        const d = `M${CX},${CY}L${CX + rr * Math.cos(a1)},${CY + rr * Math.sin(a1)}L${CX + rr * Math.cos(a2)},${CY + rr * Math.sin(a2)}Z`;
        return <path key={i} d={d} fill={i % 2 ? "#ffffff" : "#003a7a"} opacity={i % 2 ? 0.16 : 0.14} />;
      })}
      <path d={shapePath("round", 0.34)} fill="#fff" opacity="0.1" />
    </g>
  );
}

function Sparkle({ x, y, s, delay }: { x: number; y: number; s: number; delay: string }) {
  return (
    <path
      className="bd-twinkle"
      style={{ animationDelay: delay }}
      d={`M${x},${y - s}Q${x},${y} ${x + s},${y}Q${x},${y} ${x},${y + s}Q${x},${y} ${x - s},${y}Q${x},${y} ${x},${y - s}Z`}
      fill="#fff"
    />
  );
}

export type Badge3DProps = {
  tier: Tier;
  shape: BadgeShape;
  icon: BadgeIcon;
  label: string;
  earned: boolean;
  /** 0..1: draws a progress ring (for the next badge to earn). */
  progress?: number | null;
  /** The feature itself is locked (free plan): shows a padlock. */
  padlock?: boolean;
  size?: number;
  title?: string;
  className?: string;
};

export function Badge3D({ tier, shape, icon, label, earned, progress, padlock, size = 88, title, className }: Badge3DProps) {
  const look: Look = earned ? tier : "locked";
  const p = PALETTE[look];
  const ref = useRef<HTMLDivElement>(null);
  const glyphScale = shape === "shield" ? 1.45 : 1.55;
  const gx = CX - 9.5 * glyphScale;
  const gy = CY - 9.5 * glyphScale - (shape === "shield" ? 2 : 0);

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    const b = el.getBoundingClientRect();
    el.style.setProperty("--mx", (((e.clientX - b.left) / b.width) * 2 - 1).toFixed(3));
    el.style.setProperty("--my", (((e.clientY - b.top) / b.height) * 2 - 1).toFixed(3));
  };
  const onLeave = () => {
    ref.current?.style.setProperty("--mx", "0");
    ref.current?.style.setProperty("--my", "0");
  };

  const ring = typeof progress === "number" && !earned;
  return (
    <div
      ref={ref}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      role="img"
      aria-label={title ?? label}
      title={title}
      className={cn("bd-badge relative shrink-0", earned ? "bd-earned" : "bd-locked", `bd-${look}`, className)}
      style={{ width: size, height: size * 1.12, "--mx": 0, "--my": 0 } as CSSProperties}
    >
      <div className="bd-tilt size-full">
        <svg viewBox="0 0 100 112" className="size-full overflow-visible" aria-hidden>
          {/* ground shadow */}
          <ellipse className="bd-ground" cx={CX} cy={104} rx={30} ry={5} fill="url(#bd-ground)" opacity={earned ? 0.9 : 0.5} />

          {ring && (
            <g>
              <circle cx={CX} cy={CY} r={R + 6.5} fill="none" stroke="currentColor" strokeOpacity={0.12} strokeWidth={3} />
              <circle
                cx={CX} cy={CY} r={R + 6.5} fill="none" stroke={TIER_COLOR[tier]} strokeWidth={3} strokeLinecap="round"
                pathLength={100} strokeDasharray={`${Math.max(progress! * 100, 0.01)} 100`}
                transform={`rotate(-90 ${CX} ${CY})`}
                style={{ filter: `drop-shadow(0 0 3px ${TIER_COLOR[tier]})` }}
              />
            </g>
          )}

          {/* extruded edge, rim, bevel, face */}
          <path d={shapePath(shape, 1, 4.5)} fill={`url(#bd-${look}-side)`} stroke={`url(#bd-${look}-side)`} strokeWidth={3} strokeLinejoin="round" />
          <path d={shapePath(shape, 1)} fill={`url(#bd-${look}-rim)`} stroke={`url(#bd-${look}-rim)`} strokeWidth={3} strokeLinejoin="round" />
          {shape === "round" && (
            <circle cx={CX} cy={CY} r={R - 3.2} fill="none" stroke={p.lo} strokeOpacity={0.45} strokeWidth={2.4} strokeDasharray="0.9 2.1" />
          )}
          <path d={shapePath(shape, 0.86)} fill={`url(#bd-${look}-bevel)`} />
          <path d={shapePath(shape, FACE)} fill={`url(#bd-${look}-face)`} />

          <g clipPath={`url(#bd-clip-face-${shape})`}>
            {earned && tier === "diamond" && <Facets />}
            {earned && (tier === "platinum" || tier === "diamond") && <path d={shapePath(shape, FACE)} fill="url(#bd-iris)" style={{ mixBlendMode: "screen" }} />}
            {/* embossed glyph: dark recess offset down-right, light top edge */}
            <g transform={`translate(${gx} ${gy}) scale(${glyphScale})`} fill="none" strokeLinecap="square" strokeLinejoin="miter">
              <g transform="translate(0.7 0.9)" stroke={p.ink} strokeOpacity={earned ? 0.55 : 0.8} strokeWidth={2.4}>{GLYPH[icon]}</g>
              <g stroke={p.light} strokeOpacity={earned ? 0.95 : 0.45} strokeWidth={2}>{GLYPH[icon]}</g>
            </g>
          </g>

          {/* gloss + moving sheen */}
          <g clipPath={`url(#bd-clip-rim-${shape})`} pointerEvents="none">
            <ellipse cx={CX - 6} cy={CY - 24} rx={34} ry={20} fill="url(#bd-gloss)" opacity={earned ? 0.55 : 0.18} />
            {earned && (
              <g className="bd-sheen-move">
                <rect className="bd-sheen" x={-30} y={-10} width={60} height={130} fill="url(#bd-sheen)" transform="rotate(20 50 46)" />
              </g>
            )}
          </g>

          {earned && (tier === "platinum" || tier === "diamond" || tier === "gold") && (
            <g pointerEvents="none">
              <Sparkle x={78} y={14} s={4.2} delay="0s" />
              <Sparkle x={22} y={70} s={3} delay="1.3s" />
              {tier === "diamond" && <Sparkle x={84} y={58} s={2.6} delay="2.1s" />}
            </g>
          )}

          {/* label plate */}
          <g>
            <rect x={23} y={84.5} width={54} height={17} rx={5} fill={`url(#bd-${look}-side)`} />
            <rect x={23} y={81} width={54} height={17} rx={5} fill={`url(#bd-${look}-rim)`} />
            <rect x={25.5} y={83.2} width={49} height={12.6} rx={3.6} fill={`url(#bd-${look}-face)`} />
            <text
              x={CX} y={92.6} textAnchor="middle" fontSize={label.length > 4 ? 8.6 : 10} fontWeight={800}
              fill={earned ? p.ink : p.light} fillOpacity={earned ? 0.9 : 0.85} style={{ fontVariantNumeric: "tabular-nums", letterSpacing: "0.02em" }}
            >
              {label}
            </text>
          </g>

          {padlock && (
            <g transform={`translate(${CX + 27} ${CY + 26})`}>
              <circle r={8.5} fill="#0d0f12" stroke="#ffffff" strokeOpacity={0.25} />
              <g transform="translate(0 -0.8)" fill="none" stroke="#e5e7eb" strokeWidth={1.4}>{LOCK}</g>
            </g>
          )}
        </svg>
      </div>
    </div>
  );
}
