/**
 * Petit jeu d'icônes dessinées pour l'aperçu (traits simples, 24×24).
 * Le nom reste la vraie information : Claude Code le traduit vers la
 * bibliothèque d'icônes du projet. Un nom inconnu s'affiche comme une
 * pastille avec son initiale.
 */
import type { ReactElement } from "react";

const P: Record<string, ReactElement> = {
  home: <path d="M3 11 12 4l9 7M6 9.5V20h12V9.5" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4.5 4.5" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c1-4.5 4.5-6.5 8-6.5s7 2 8 6.5" />
    </>
  ),
  cart: (
    <>
      <path d="M3 4h2.5l2.2 11h10.6L20.5 7H6.6" />
      <circle cx="9.5" cy="19" r="1.4" />
      <circle cx="17" cy="19" r="1.4" />
    </>
  ),
  heart: <path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10Z" />,
  bookmark: <path d="M6.5 4h11v16L12 16l-5.5 4Z" />,
  bell: <path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15L6 17Zm4 3.5a2 2 0 0 0 4 0" />,
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" />
    </>
  ),
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  back: <path d="M15 5l-7 7 7 7" />,
  "arrow-left": <path d="M20 12H5m6-6-6 6 6 6" />,
  "arrow-right": <path d="M4 12h15m-6-6 6 6-6 6" />,
  "chevron-right": <path d="m9 5 7 7-7 7" />,
  "chevron-down": <path d="m5 9 7 7 7-7" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  trash: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  check: <path d="m5 12.5 4.5 4.5L19 7" />,
  star: <path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.8L12 3.5Z" />,
  inbox: <path d="M3.5 13.5 6 5h12l2.5 8.5V19h-17v-5.5h5l1 2h5l1-2h5" />,
  filter: <path d="M4 5h16l-6 7.5V19l-4-2v-4.5L4 5Z" />,
  share: (
    <>
      <circle cx="6" cy="12" r="2.5" />
      <circle cx="18" cy="6" r="2.5" />
      <circle cx="18" cy="18" r="2.5" />
      <path d="m8.2 10.8 7.6-3.6M8.2 13.2l7.6 3.6" />
    </>
  ),
  more: (
    <>
      <circle cx="5" cy="12" r="1.3" />
      <circle cx="12" cy="12" r="1.3" />
      <circle cx="19" cy="12" r="1.3" />
    </>
  ),
  image: (
    <>
      <rect x="3.5" y="5" width="17" height="14" rx="2" />
      <circle cx="9" cy="10" r="1.6" />
      <path d="m4 17 5-4.5 4 3.5 3-2.5 4 3.5" />
    </>
  ),
  mail: (
    <>
      <rect x="3" y="5.5" width="18" height="13" rx="2" />
      <path d="m3.5 7 8.5 6 8.5-6" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2" />
      <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
    </>
  ),
  calendar: (
    <>
      <rect x="4" y="5.5" width="16" height="15" rx="2" />
      <path d="M4 10h16M8.5 3v4M15.5 3v4" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  pin: (
    <>
      <path d="M12 21s-7-6-7-11.5a7 7 0 0 1 14 0C19 15 12 21 12 21Z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </>
  ),
  phone: <path d="M5 4h4l1.5 4.5L8 10.5a12 12 0 0 0 5.5 5.5l2-2.5L20 15v4a1.5 1.5 0 0 1-1.6 1.5C10.5 20 4 13.5 3.5 5.6A1.5 1.5 0 0 1 5 4Z" />,
  chat: <path d="M4 5h16v11h-8.5L7 20v-4H4V5Z" />,
  send: <path d="M20.5 3.5 3.5 10.5l6.5 3 3 6.5 7.5-16.5ZM10 13.5l4.5-4.5" />,
  play: <path d="M8 5v14l11-7L8 5Z" />,
  pause: <path d="M8.5 5v14M15.5 5v14" />,
  "skip-forward": <path d="M6 5v14l10-7L6 5ZM18.5 5v14" />,
  "skip-back": <path d="M18 5v14L8 12l10-7ZM5.5 5v14" />,
  music: (
    <>
      <path d="M9 18V5.5l10-2V16" />
      <circle cx="6.5" cy="18" r="2.5" />
      <circle cx="16.5" cy="16" r="2.5" />
    </>
  ),
  card: (
    <>
      <rect x="3" y="5.5" width="18" height="13" rx="2" />
      <path d="M3 10h18M6.5 15h4" />
    </>
  ),
  chart: <path d="M4 20h16M7 20v-7M12 20V6M17 20v-10" />,
  book: <path d="M12 6.5C10 5 7 4.5 4 5v13.5c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5ZM12 6.5V20" />,
  users: (
    <>
      <circle cx="9" cy="8.5" r="3.5" />
      <path d="M2.5 20c.7-4 3.3-5.8 6.5-5.8s5.8 1.8 6.5 5.8M15.5 5.3a3.5 3.5 0 0 1 0 6.4M18 14.8c2 .8 3.2 2.5 3.6 5.2" />
    </>
  ),
  truck: (
    <>
      <path d="M2.5 6h11v10.5h-11zM13.5 10h4l3.5 3.5v3h-7.5" />
      <circle cx="7" cy="17.5" r="2" />
      <circle cx="17" cy="17.5" r="2" />
    </>
  ),
  food: <path d="M6 3v5a2.5 2.5 0 0 0 5 0V3M8.5 3v18M17 21v-7h-2.5V7.5C14.5 5 15.5 3.5 17 3v18" />,
  sparkle: <path d="M11 4l1.8 5.2L18 11l-5.2 1.8L11 18l-1.8-5.2L4 11l5.2-1.8L11 4ZM18.5 16v5M16 18.5h5" />,
  "arrow-up": <path d="M12 20V5m-6 6 6-6 6 6" />,
  refresh: <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3L20 9.5M20 4.5v5h-5" />,
};

/** Alias usuels vers les dessins ci-dessus. */
const ALIASES: Record<string, string> = {
  profile: "user",
  account: "user",
  "shopping-cart": "cart",
  bag: "cart",
  favorite: "heart",
  notifications: "bell",
  gear: "settings",
  "chevron-left": "back",
  add: "plus",
  x: "close",
  email: "mail",
  "map-pin": "pin",
  "credit-card": "card",
  "check-circle": "check",
  // Noms souvent choisis par Claude et ChatGPT.
  utensils: "food",
  restaurant: "food",
  pizza: "food",
  soup: "food",
};

export const ICON_NAMES = Object.keys(P);

/** Le même dessin en un seul tracé SVG, pour le code écrit en Kotlin. */
export function iconPath(name: string): string | undefined {
  const key = Object.hasOwn(P, name) ? name : ALIASES[name];
  if (!key) return undefined;
  const read = (node: ReactElement): string[] => {
    const p = node.props as { children?: ReactElement | ReactElement[]; d?: string; cx?: string; cy?: string; r?: string; rx?: string; x?: string; y?: string; width?: string; height?: string };
    const [x, y, w, h, r] = [p.x, p.y, p.width, p.height, p.r ?? p.rx].map((v) => Number(v ?? 0));
    if (node.type === "path") return [p.d!];
    if (node.type === "circle") return [`M${Number(p.cx) - r} ${p.cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`];
    if (node.type === "rect") return [`M${x + r} ${y}h${w - 2 * r}${r ? `a${r} ${r} 0 0 1 ${r} ${r}` : ""}v${h - 2 * r}${r ? `a${r} ${r} 0 0 1 ${-r} ${r}` : ""}h${2 * r - w}${r ? `a${r} ${r} 0 0 1 ${-r} ${-r}` : ""}v${2 * r - h}${r ? `a${r} ${r} 0 0 1 ${r} ${-r}` : ""}Z`];
    return [p.children ?? []].flat().flatMap(read);
  };
  return read(P[key]).join("");
}

export function Icon({ name, size = 24, color = "currentColor", filled }: { name: string; size?: number; color?: string; filled?: boolean }) {
  const key = Object.hasOwn(P, name) ? name : ALIASES[name];
  if (!key) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" aria-label={name} role="img">
        <rect x="2" y="2" width="20" height="20" rx="6" fill="none" stroke={color} strokeWidth={1.6} />
        <text x="12" y="16" textAnchor="middle" fontSize="11" fontFamily="sans-serif" fill={color}>
          {name.slice(0, 1).toUpperCase()}
        </text>
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-label={name} role="img" fill={filled ? color : "none"} stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      {P[key]}
    </svg>
  );
}
