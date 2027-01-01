// JobTracker product icons: 24×24, 2px square-cap strokes plus the small Signal dot.
// Same drawings as the web app's brand-icons.tsx. Strokes take `color`; the dot takes `dot`
// (pass "transparent" to hide it).
import { SvgXml } from "react-native-svg";
import { C } from "../theme";

const BODY = {
  saved: `<path d="M5 3H14V16L9.5 12.5L5 16Z"/>`,
  applied: `<path d="M2.5 9L16.5 3L11 16.5L8.5 10.5Z"/>`,
  interview: `<path d="M3 4H16V13H9L5.5 16V13H3Z"/>`,
  offer: `<circle cx="9.5" cy="9.5" r="6.5"/><polyline points="6.4,9.6 8.7,11.9 12.8,7.4"/>`,
  rejected: `<circle cx="9.5" cy="9.5" r="6.5"/><path d="M7 7L12 12M12 7L7 12"/>`,
  reminder: `<path d="M5 13V8.5A4.5 4.5 0 0 1 14 8.5V13M3 13H16M8 16H11"/>`,
  resume: `<path d="M4.5 3H14.5V16H4.5ZM7 7H12M7 10H12M7 13H10"/>`,
  company: `<path d="M4 16V3H11V16M11 8H15.5V16M2.5 16H17M6.5 6.5H8.5M6.5 10H8.5"/>`,
  search: `<circle cx="8.5" cy="8.5" r="5"/><path d="M12.2 12.2L16.5 16.5"/>`,
  notes: `<path d="M3.5 15.5L4.5 11.5L12.5 3.5L15.5 6.5L7.5 14.5Z"/>`,
  "job-link": `<path d="M8 4.5H3.5V15.5H14.5V11M10.5 3.5H15.5V8.5M15.5 3.5L8.5 10.5"/>`,
  salary: `<rect x="2.5" y="5" width="14" height="9"/><circle cx="9.5" cy="9.5" r="2"/>`,
  location: `<path d="M9.5 16.5L4.8 10A5.6 5.6 0 1 1 14.2 10Z"/><circle cx="9.5" cy="7.4" r="1.7" fill="{c}" stroke="none"/>`,
  calendar: `<path d="M3 4.5H16V16H3ZM3 8.5H16M6.5 2.5V5.5M12.5 2.5V5.5"/>`,
  stats: `<path d="M4 16V10M9.5 16V3.5M15 16V7" stroke-width="2.6"/>`,
  settings: `<path d="M3 6H16M3 13H16"/><circle cx="7" cy="6" r="3" fill="{c}" stroke="none"/><circle cx="12" cy="13" r="3" fill="{c}" stroke="none"/>`,
  // Same style, for screens the brand pack doesn't cover.
  dashboard: `<path d="M3 3H9V9H3ZM11 3H17V7H11ZM11 9H17V17H11ZM3 11H9V17H3Z"/>`,
  activity: `<path d="M2 10H6L8 4.5L11 15.5L13 10H17"/>`,
  streak: `<path d="M9.5 2.5C10 6 13.5 7 13.5 11A4 4 0 0 1 5.5 11C5.5 9 6.5 8 7.5 7C7.5 9 8.5 10 9.5 10C9.5 7 8 5.5 9.5 2.5Z"/>`,
  target: `<circle cx="9.5" cy="9.5" r="6.5"/><circle cx="9.5" cy="9.5" r="2.5"/>`,
  menu: `<path d="M3 5H16M3 9.5H16M3 14H16"/>`,
  lock: `<path d="M4.5 9H14.5V16.5H4.5ZM6.5 9V6.5A3 3 0 0 1 12.5 6.5V9"/>`,
  eye: `<path d="M1.5 9.5C4.5 4.5 14.5 4.5 17.5 9.5C14.5 14.5 4.5 14.5 1.5 9.5Z"/><circle cx="9.5" cy="9.5" r="2.3"/>`,
  star: `<path d="M9.5 2.5L11.6 7L16.5 7.5L12.8 10.8L13.9 15.7L9.5 13.2L5.1 15.7L6.2 10.8L2.5 7.5L7.4 7Z"/>`,
  shield: `<path d="M9.5 2.5L16 5V9.5C16 13 13.2 15.6 9.5 16.8C5.8 15.6 3 13 3 9.5V5Z"/>`,
  upload: `<path d="M9.5 13V4M5.5 7.5L9.5 3.5L13.5 7.5M3.5 16H15.5"/>`,
  bolt: `<path d="M10.5 1.5L4 10.5H9.5L8.5 17.5L15 8.5H9.5Z"/>`,
  trophy: `<path d="M5.5 2.5H13.5V7.5A4 4 0 0 1 5.5 7.5ZM5.5 4H3V6A2.6 2.6 0 0 0 5.6 8.6M13.5 4H16V6A2.6 2.6 0 0 1 13.4 8.6M9.5 11.5V14.5M6 16.5H13"/>`,
  inbox: `<path d="M3 3.5H16V15.5H3ZM3 10H7L8 12H11L12 10H16"/>`,
  plus: `<path d="M9.5 3.5V15.5M3.5 9.5H15.5"/>`,
  key: `<circle cx="6.5" cy="12.5" r="3.5"/><path d="M9 10L16 3M13 6L15 8"/>`,
  trash: `<path d="M3 5H16M7.5 5V3H11.5V5M5 5L6 16.5H13L14 5"/>`,
  logout: `<path d="M8 3H3V16H8M11 6L14.5 9.5L11 13M14.5 9.5H7"/>`,
  globe: `<circle cx="9.5" cy="9.5" r="7"/><path d="M2.5 9.5H16.5M9.5 2.5C7.3 5 7.3 14 9.5 16.5M9.5 2.5C11.7 5 11.7 14 9.5 16.5"/>`,
  close: `<path d="M4 4L15 15M15 4L4 15"/>`,
  chevron: `<path d="M7 4L12.5 9.5L7 15"/>`,
  download: `<path d="M9.5 2.5V12M5.5 8L9.5 12L13.5 8M3 16H16"/>`,
  profile: `<circle cx="9.5" cy="6.5" r="3.5"/><path d="M3 16.5C3.6 13 6.1 11 9.5 11C12.9 11 15.4 13 16 16.5Z"/>`,
  copy: `<path d="M7 7H16V16H7ZM4 12V4H12"/>`,
  alert: `<path d="M9.5 3L16.8 15.8H2.2ZM9.5 8V10.4M9.5 13H9.51"/>`,
  info: `<circle cx="9.5" cy="9.5" r="6.5"/><path d="M9.5 9.6V12.4M9.5 6.6H9.51"/>`,
  help: `<circle cx="9.5" cy="9.5" r="6.5"/><path d="M7.6 7.5A1.95 1.95 0 0 1 11.4 8.2C11.4 9.4 9.5 9.6 9.5 10.3M9.5 12.7H9.51"/>`,
} as const;

export type IconName = keyof typeof BODY;

export function BrandIcon({
  name, size = 22, color: colorProp, dot: dotProp, strokeWidth = 2,
}: { name: IconName; size?: number; color?: string; dot?: string; strokeWidth?: number }) {
  // Defaults come from the live palette (text colour, Signal/Emerald dot) so icons follow the theme.
  const color = colorProp ?? C.text;
  const dot = dotProp ?? C.primary;
  const body = BODY[name].replace(/\{c\}/g, color);
  // The drawings leave the bottom right corner for the dot. Without one, centre them instead.
  const view = dot === "transparent" ? "-2.5 -2.5 24 24" : "0 0 24 24";
  const xml =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}">` +
    `<g fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="square">${body}</g>` +
    (dot === "transparent" ? "" : `<circle cx="20" cy="20" r="2.6" fill="${dot}"/>`) +
    `</svg>`;
  return <SvgXml xml={xml} width={size} height={size} />;
}
