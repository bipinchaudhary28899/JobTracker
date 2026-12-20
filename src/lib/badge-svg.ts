// The 3D achievement badge as a standalone SVG string (same drawing as the app's Badge3D), for
// server-rendered images such as the share card preview. The plate's number is left out: image
// renderers can't load fonts inside an embedded SVG, so callers draw it on top (see BADGE_PLATE).

export type Tier = "bronze" | "silver" | "gold" | "platinum" | "diamond";
export type BadgeShape = "hex" | "shield" | "round";
type Look = Tier | "locked";
const TIER_COLOR: Record<Tier, string> = {
  bronze: "#d08a4f", silver: "#c7d0da", gold: "#f2c230", platinum: "#b9d3ec", diamond: "#62d4ff",
};

/** Where the label plate sits, as fractions of the badge box (100×112 view box). */
export const BADGE_PLATE = { top: 83.2 / 112, height: 12.6 / 112, left: 25.5 / 100, width: 49 / 100 };

const PALETTE: Record<Look, { hi: string; mid: string; lo: string; face1: string; face2: string; ink: string; light: string }> = {
  bronze: { hi: "#ffd9b3", mid: "#c47a3f", lo: "#55290d", face1: "#f2b680", face2: "#94501f", ink: "#3f1c07", light: "#ffe8d1" },
  silver: { hi: "#ffffff", mid: "#b9c2cc", lo: "#4b545e", face1: "#f6f8fb", face2: "#8c97a3", ink: "#323a43", light: "#ffffff" },
  gold: { hi: "#fff7c7", mid: "#e8b422", lo: "#6a4500", face1: "#ffe684", face2: "#bd8705", ink: "#553600", light: "#fffbe0" },
  platinum: { hi: "#ffffff", mid: "#aac3dc", lo: "#2f455c", face1: "#eef8ff", face2: "#7b98b9", ink: "#1e3249", light: "#ffffff" },
  diamond: { hi: "#f2fdff", mid: "#5ccfff", lo: "#0b3a73", face1: "#d2f6ff", face2: "#2580d6", ink: "#062650", light: "#ffffff" },
  locked: { hi: "#5d636b", mid: "#34383e", lo: "#141619", face1: "#3b4047", face2: "#1d2024", ink: "#0c0d0f", light: "#737a83" },
};

const GLYPH: Record<string, string> = {
  applied: `<path d="M2.5 9L16.5 3L11 16.5L8.5 10.5Z"/>`,
  company: `<path d="M4 16V3H11V16M11 8H15.5V16M2.5 16H17M6.5 6.5H8.5M6.5 10H8.5"/>`,
  bolt: `<path d="M10.5 1.5L4 10.5H9.5L8.5 17.5L15 8.5H9.5Z"/>`,
  week: `<path d="M3 4.5H16V16H3ZM3 8.5H16M6.5 2.5V5.5M12.5 2.5V5.5M6 12.2H13"/>`,
  streak: `<path d="M9.5 2.5C10 6 13.5 7 13.5 11A4 4 0 0 1 5.5 11C5.5 9 6.5 8 7.5 7C7.5 9 8.5 10 9.5 10C9.5 7 8 5.5 9.5 2.5Z"/>`,
  weekday: `<path d="M3 4.5H16V16H3ZM3 8.5H16M6.5 2.5V5.5M12.5 2.5V5.5M6.5 12L8.7 14L12.5 10.3"/>`,
  calendar: `<path d="M3 4.5H16V16H3ZM3 8.5H16M6.5 2.5V5.5M12.5 2.5V5.5"/>`,
  activity: `<path d="M2 10H6L8 4.5L11 15.5L13 10H17"/>`,
  viewed: `<path d="M1.5 9.5C4.5 4.5 14.5 4.5 17.5 9.5C14.5 14.5 4.5 14.5 1.5 9.5Z"/><circle cx="9.5" cy="9.5" r="2.3"/>`,
  callback: `<path d="M4 2.5H7.5L9 6.5L7 8C8 10.5 9 11.5 11 12.5L12.5 10.5L16.5 12V15.5C10 16.5 3 9.5 4 2.5Z"/>`,
  rate: `<path d="M4 16V10M9.5 16V3.5M15 16V7"/>`,
  assessment: `<path d="M4.5 4H14.5V16.5H4.5ZM7.5 2.5H11.5V5.5H7.5ZM7 11L9 13L12.5 9"/>`,
  interview: `<path d="M3 4H16V13H9L5.5 16V13H3Z"/>`,
  cleared: `<path d="M3 10L7.5 14.5L16 5"/>`,
  prep: `<path d="M9.5 5C7.5 3.5 5 3.5 2.5 4V15C5 14.5 7.5 14.5 9.5 16C11.5 14.5 14 14.5 16.5 15V4C14 3.5 11.5 3.5 9.5 5ZM9.5 5V16"/>`,
  offer: `<path d="M5.5 2.5H13.5V7.5A4 4 0 0 1 5.5 7.5ZM5.5 4H3V6A2.6 2.6 0 0 0 5.6 8.6M13.5 4H16V6A2.6 2.6 0 0 1 13.4 8.6M9.5 11.5V14.5M6 16.5H13"/>`,
  outreach: `<path d="M2.5 4.5H16.5V14.5H2.5ZM2.5 5L9.5 10.5L16.5 5"/>`,
  portal: `<circle cx="9.5" cy="9.5" r="7"/><path d="M2.5 9.5H16.5M9.5 2.5C12 5 12 14 9.5 16.5C7 14 7 5 9.5 2.5Z"/>`,
};

const CX = 50;
const CY = 46;
const R = 40;
const FACE = 0.74;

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
  const w = r * 0.86;
  return `M${CX - w},${cy - r * 0.74} Q${CX},${cy - r * 1.06} ${CX + w},${cy - r * 0.74} L${CX + w},${cy + r * 0.08} Q${CX + w * 0.92},${cy + r * 0.7} ${CX},${cy + r * 1.02} Q${CX - w * 0.92},${cy + r * 0.7} ${CX - w},${cy + r * 0.08} Z`;
}

function facets() {
  const n = 10;
  let out = "";
  for (let i = 0; i < n; i++) {
    const a1 = (Math.PI * 2 * i) / n - Math.PI / 2;
    const a2 = (Math.PI * 2 * (i + 1)) / n - Math.PI / 2;
    const rr = R * 1.1;
    out += `<path d="M${CX},${CY}L${CX + rr * Math.cos(a1)},${CY + rr * Math.sin(a1)}L${CX + rr * Math.cos(a2)},${CY + rr * Math.sin(a2)}Z" fill="${i % 2 ? "#ffffff" : "#003a7a"}" opacity="${i % 2 ? 0.16 : 0.14}"/>`;
  }
  return out;
}

export function badgeSvg(o: { tier: Tier; shape: BadgeShape; icon: string; label: string; earned: boolean; progress?: number | null; padlock?: boolean; light?: boolean }) {
  const look: Look = o.earned ? o.tier : "locked";
  const p = PALETTE[look];
  const id = `${look}-${o.shape}`;
  const gs = o.shape === "shield" ? 1.45 : 1.55;
  const gx = CX - 9.5 * gs;
  const gy = CY - 9.5 * gs - (o.shape === "shield" ? 2 : 0);
  const glyph = GLYPH[o.icon] ?? GLYPH.applied;
  const rich = o.earned && (o.tier === "platinum" || o.tier === "diamond");
  const ring = typeof o.progress === "number" && !o.earned;
  const rc = R + 6.5;
  const circ = 2 * Math.PI * rc;
  return `<svg viewBox="0 0 100 112" xmlns="http://www.w3.org/2000/svg">
<defs>
  <linearGradient id="rim-${id}" x1="0.15" y1="0" x2="0.85" y2="1"><stop offset="0" stop-color="${p.hi}"/><stop offset="0.42" stop-color="${p.mid}"/><stop offset="0.58" stop-color="${p.mid}"/><stop offset="1" stop-color="${p.lo}"/></linearGradient>
  <linearGradient id="bev-${id}" x1="0.15" y1="0" x2="0.85" y2="1"><stop offset="0" stop-color="${p.lo}"/><stop offset="0.55" stop-color="${p.mid}"/><stop offset="1" stop-color="${p.hi}"/></linearGradient>
  <linearGradient id="side-${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.lo}"/><stop offset="1" stop-color="${o.light ? p.lo : "#000"}"/></linearGradient>
  <radialGradient id="face-${id}" cx="0.36" cy="0.3" r="0.85"><stop offset="0" stop-color="${p.face1}"/><stop offset="0.55" stop-color="${p.mid}"/><stop offset="1" stop-color="${p.face2}"/></radialGradient>
  <linearGradient id="gloss-${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <linearGradient id="iris-${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff9ad5" stop-opacity="0.28"/><stop offset="0.35" stop-color="#9ff7ff" stop-opacity="0.12"/><stop offset="0.7" stop-color="#c9a7ff" stop-opacity="0.24"/><stop offset="1" stop-color="#a6ffcf" stop-opacity="0.16"/></linearGradient>
  <radialGradient id="ground-${id}" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#000" stop-opacity="0.55"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
  <clipPath id="cf-${id}"><path d="${shapePath(o.shape, FACE)}"/></clipPath>
  <clipPath id="cr-${id}"><path d="${shapePath(o.shape, 1)}"/></clipPath>
</defs>
<ellipse cx="${CX}" cy="104" rx="30" ry="5" fill="url(#ground-${id})" opacity="${o.light ? (o.earned ? 0.16 : 0.08) : o.earned ? 0.9 : 0.5}"/>
${ring ? `<circle cx="${CX}" cy="${CY}" r="${rc}" fill="none" stroke="#ffffff" stroke-opacity="0.12" stroke-width="3"/>
<circle cx="${CX}" cy="${CY}" r="${rc}" fill="none" stroke="${TIER_COLOR[o.tier]}" stroke-width="3" stroke-linecap="round" stroke-dasharray="${Math.max(o.progress! * circ, 0.1)} ${circ}" transform="rotate(-90 ${CX} ${CY})"/>` : ""}
<path d="${shapePath(o.shape, 1, 4.5)}" fill="url(#side-${id})" stroke="url(#side-${id})" stroke-width="3" stroke-linejoin="round"/>
<path d="${shapePath(o.shape, 1)}" fill="url(#rim-${id})" stroke="url(#rim-${id})" stroke-width="3" stroke-linejoin="round"/>
${o.shape === "round" ? `<circle cx="${CX}" cy="${CY}" r="${R - 3.2}" fill="none" stroke="${p.lo}" stroke-opacity="0.45" stroke-width="2.4" stroke-dasharray="0.9 2.1"/>` : ""}
<path d="${shapePath(o.shape, 0.86)}" fill="url(#bev-${id})"/>
<path d="${shapePath(o.shape, FACE)}" fill="url(#face-${id})"/>
<g clip-path="url(#cf-${id})">
  ${o.earned && o.tier === "diamond" ? facets() : ""}
  ${rich ? `<path d="${shapePath(o.shape, FACE)}" fill="url(#iris-${id})"/>` : ""}
  <g transform="translate(${gx} ${gy}) scale(${gs})" fill="none" stroke-linecap="square">
    <g transform="translate(0.7 0.9)" stroke="${p.ink}" stroke-opacity="${o.earned ? 0.55 : 0.8}" stroke-width="2.4">${glyph}</g>
    <g stroke="${p.light}" stroke-opacity="${o.earned ? 0.95 : 0.45}" stroke-width="2">${glyph}</g>
  </g>
</g>
<g clip-path="url(#cr-${id})"><ellipse cx="${CX - 6}" cy="${CY - 24}" rx="34" ry="20" fill="url(#gloss-${id})" opacity="${o.earned ? 0.55 : 0.18}"/></g>

<rect x="23" y="84.5" width="54" height="17" rx="5" fill="url(#side-${id})"/>
<rect x="23" y="81" width="54" height="17" rx="5" fill="url(#rim-${id})"/>
<rect x="25.5" y="83.2" width="49" height="12.6" rx="3.6" fill="url(#face-${id})"/>
${o.padlock ? `<g transform="translate(${CX + 27} ${CY + 26})"><circle r="8.5" fill="#0d0f12" stroke="#ffffff" stroke-opacity="0.25"/><g transform="translate(0 -0.8)" fill="none" stroke="#e5e7eb" stroke-width="1.4"><path d="M-3.2 -0.5H3.2V4.5H-3.2ZM-1.9 -0.5V-2.3A1.9 1.9 0 0 1 1.9 -2.3V-0.5"/></g></g>` : ""}
</svg>`;
}

/** The label plate's text colour for a tier (same as on the app). */
export const badgeInk = (tier: Tier) => PALETTE[tier].ink;
