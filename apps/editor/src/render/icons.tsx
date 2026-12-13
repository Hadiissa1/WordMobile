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
};

export const ICON_NAMES = Object.keys(P);

export function Icon({ name, size = 24, color = "currentColor" }: { name: string; size?: number; color?: string }) {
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
    <svg width={size} height={size} viewBox="0 0 24 24" aria-label={name} role="img" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      {P[key]}
    </svg>
  );
}
