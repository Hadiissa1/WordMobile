/** Logo et icônes de l'interface (traits simples, 24 × 24). */
import type { ReactElement } from "react";

export function Brand() {
  return (
    <span className="brand">
      <svg viewBox="0 0 40 40" aria-hidden="true">
        <rect width="40" height="40" rx="11" fill="#191b29" />
        <path d="M8 12l6 16 6-13 6 13 6-16" fill="none" stroke="#c3aeff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span>WordMobile</span>
    </span>
  );
}

/** Le logo, qui ramène à la page d'accueil. Le design en cours reste gardé dans le navigateur. */
export function HomeLink() {
  return (
    <a className="home-link" href="/accueil" aria-label="WordMobile, accueil">
      <Brand />
    </a>
  );
}

const PATHS = {
  code: "M8.5 7 3.5 12l5 5M15.5 7l5 5-5 5M13.5 4.5l-3 15",
  download: "M12 4v11M7 10.5l5 5 5-5M5 19.5h14",
  undo: "M9 7 4.5 11.5 9 16M5 11.5h9a5 5 0 0 1 0 10h-2",
  redo: "M15 7l4.5 4.5L15 16M19 11.5h-9a5 5 0 0 0 0 10h2",
  play: "M8 5.5v13l10.5-6.5z",
  mic: "M12 3.5a2.8 2.8 0 0 1 2.8 2.8v5.4a2.8 2.8 0 0 1-5.6 0V6.3A2.8 2.8 0 0 1 12 3.5zM5.8 11.5a6.2 6.2 0 0 0 12.4 0M12 17.7v3",
  send: "M12 19V5M6 11l6-6 6 6",
  spark: "M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z",
  flow: "M4 4h6v7H4zM14 13h6v7h-6zM10 7.5h4a3 3 0 0 1 3 3V13",
  states: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM16.5 13.5v3.5l2 1.5",
  note: "M5 4h14v11H12l-4.5 4.5V15H5z",
  project: "M3.5 6.5h6l2 2.5h9v10h-17z",
  check: "M4 12.5l5 5L20 6.5",
  review: "M9 6h11M9 12h11M9 18h6M3.5 6l1.2 1.2L7 5M3.5 12l1.2 1.2L7 11M4 17l2.5 2.5M6.5 17L4 19.5",
  data: "M12 4c4.4 0 7.5 1.2 7.5 2.8S16.4 9.6 12 9.6 4.5 8.4 4.5 6.8 7.6 4 12 4zM4.5 6.8v10.4c0 1.6 3.1 2.8 7.5 2.8s7.5-1.2 7.5-2.8V6.8M4.5 12c0 1.6 3.1 2.8 7.5 2.8s7.5-1.2 7.5-2.8",
  compare: "M4 5h6.5v14H4zM13.5 5H20v14h-6.5z",
  contract: "M12 3.5l7.5 3v5c0 4.4-3 7.7-7.5 9-4.5-1.3-7.5-4.6-7.5-9v-5zM8.5 12l2.5 2.5 4.5-5",
  history: "M4.5 12a7.5 7.5 0 1 0 2.4-5.5M4.5 4v4h4M12 8v4.5l3 2",
  more: "M4.5 12h1M11.5 12h1M18.5 12h1",
  phone: "M7.5 3h9a1.5 1.5 0 0 1 1.5 1.5v15a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 19.5v-15A1.5 1.5 0 0 1 7.5 3zM10.5 18h3",
  copy: "M9 9h10v11H9zM15 9V4H5v11h4",
  trash: "M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7M10.2 10.5v5.5M13.8 10.5v5.5",
  pages: "M4 4h7v13H4zM14 7h6v13h-6z",
  plus: "M12 5v14M5 12h14",
  layers: "M12 4l8.5 4.5L12 13 3.5 8.5zM3.5 12.5L12 17l8.5-4.5",
  sun: "M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM12 3v1.5M12 19.5V21M3 12h1.5M19.5 12H21M5.6 5.6l1.1 1.1M17.3 17.3l1.1 1.1M5.6 18.4l1.1-1.1M17.3 6.7l1.1-1.1",
  moon: "M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z",
  search: "M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM15.5 15.5L20 20",
  plug: "M9 3.5V8M15 3.5V8M6 8h12v3.5a6 6 0 0 1-12 0zM12 17.5v3",
  file: "M6 3.5h8l4 4v13H6zM14 3.5v4h4",
  team: "M9 5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7zM2.5 19.5c.5-3.3 3-5 6.5-5s6 1.7 6.5 5M15.5 5.4a3.5 3.5 0 0 1 0 6.3M18 15c2 .7 3.2 2.2 3.5 4.5",
  user: "M12 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM4.5 20c.6-4 3.6-6 7.5-6s6.9 2 7.5 6",
  replay: "M5 12a7 7 0 1 0 2.2-5.1M5 4.5v3.8h3.8",
  // Types d'éléments, dans les calques.
  column: "M5 4h14v4H5zM5 10h14v4H5zM5 16h14v4H5z",
  row: "M4 6h4v12H4zM10 6h4v12h-4zM16 6h4v12h-4z",
  card: "M4 6h16v12H4zM8 11h8",
  list: "M9 7h11M9 12h11M9 17h11M4.5 7h.01M4.5 12h.01M4.5 17h.01",
  text: "M5 7V5h14v2M12 5v14M9.5 19h5",
  button: "M4 8h16v8H4zM9 12h6",
  input: "M4 7h16v10H4zM8 10v4",
  image: "M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9h.01",
  icon: "M12 4l2.4 5 5.6.7-4 3.9 1 5.4-5-2.7-5 2.7 1-5.4-4-3.9 5.6-.7z",
  header: "M4 5h16v14H4zM4 10h16",
  tabbar: "M4 5h16v14H4zM4 15h16",
  drawing: "M5 19l1-4L16 5l3 3L9 18z",
  scene: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9",
  chart: "M5 20v-7M10 20V6M15 20v-10M20 20V4",
  table: "M4 5h16v14H4zM4 10h16M10 5v14",
  diagram: "M9 4h6v5H9zM3 15h6v5H3zM15 15h6v5h-6zM12 9v3M6 15v-3h12v3",
} as const;

export type UiIconName = keyof typeof PATHS;

export function UiIcon({ name, size = 20 }: { name: UiIconName; size?: number }): ReactElement {
  return (
    <svg className="ui-icon" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={PATHS[name]} />
    </svg>
  );
}
