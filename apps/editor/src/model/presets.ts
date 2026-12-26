/**
 * Préréglages de style (docs/13, « Préréglages de style proposés »).
 * Chaque préréglage est un jeu de tokens complet, avec les mêmes noms
 * (primary, surface, text...), pour que les éléments déjà posés changent
 * d'apparence sans être touchés. Valeurs écrites pour WordMobile.
 */
import { mix, parseColor, toHex } from "../check/color";
import type { Tokens } from "./types";

export interface StylePreset {
  id: string;
  name: string;
  /** Direction en une phrase (servira aussi de contexte à l'IA, étape 4). */
  direction: string;
  tokens: Tokens;
}

const SPACE = [0, 4, 8, 12, 16, 24, 32, 48];

function fonts(family: string, title: number, weight: 600 | 700 | 800 = 700) {
  return {
    family,
    variants: {
      title: { size: title, weight, lineHeight: Math.round(title * 1.25) },
      subtitle: { size: 17, weight: 600 as const },
      body: { size: 15, weight: 400 as const, lineHeight: 22 },
      caption: { size: 12, weight: 500 as const },
    },
  };
}

export const PRESETS: StylePreset[] = [
  {
    id: "minimal",
    name: "Minimal clair",
    direction: "Beaucoup de blanc, une seule couleur d'accent, typographie nette.",
    tokens: {
      color: {
        primary: "#2563EB",
        onPrimary: "#FFFFFF",
        surface: "#FFFFFF",
        background: "#F8FAFC",
        text: "#0F172A",
        muted: "#64748B",
        border: "#E2E8F0",
      },
      space: SPACE,
      radius: { sm: 8, md: 12, lg: 16, full: 999 },
      font: fonts("Inter", 26),
      dark: { color: { surface: "#1E293B", background: "#0F172A", text: "#F1F5F9", muted: "#94A3B8", border: "#334155" } },
    },
  },
  {
    id: "dark-premium",
    name: "Sombre premium",
    direction: "Fond presque noir, accent lumineux, profondeur par surfaces étagées.",
    tokens: {
      color: {
        primary: "#A78BFA",
        onPrimary: "#130F1F",
        surface: "#1B1A22",
        background: "#0E0E12",
        text: "#F4F4F6",
        muted: "#9A98A6",
        border: "#2A2933",
      },
      space: SPACE,
      radius: { sm: 10, md: 14, lg: 22, full: 999 },
      font: fonts("Inter", 28),
    },
  },
  {
    id: "neubrutal",
    name: "Néo-brutal",
    direction: "Bordures noires épaisses, couleurs franches, angles peu arrondis.",
    tokens: {
      color: {
        primary: "#FFD23F",
        onPrimary: "#111111",
        surface: "#FFFFFF",
        background: "#FFF6E5",
        text: "#111111",
        muted: "#4B4B4B",
        border: "#111111",
      },
      space: SPACE,
      radius: { sm: 2, md: 4, lg: 6, full: 999 },
      font: fonts("Space Grotesk", 30, 800),
    },
  },
  {
    id: "soft",
    name: "Doux arrondi",
    direction: "Formes rondes et généreuses, couleurs pastel, ton ludique.",
    tokens: {
      color: {
        primary: "#F472B6",
        onPrimary: "#FFFFFF",
        surface: "#FFFFFF",
        background: "#FDF2F8",
        text: "#3B0764",
        muted: "#8B5CF6",
        border: "#FBCFE8",
      },
      space: SPACE,
      radius: { sm: 14, md: 20, lg: 28, full: 999 },
      font: fonts("Nunito", 28, 800),
      dark: { color: { surface: "#2E1065", background: "#1E0B3B", text: "#FCE7F3", border: "#4C1D95" } },
    },
  },
  {
    id: "ocean",
    name: "Océan",
    direction: "Bleus profonds et blanc, calme et sérieux.",
    tokens: {
      color: {
        primary: "#0B6E8F",
        onPrimary: "#FFFFFF",
        tint: "#DDF1F6",
        surface: "#FFFFFF",
        background: "#F3F9FB",
        text: "#0C2530",
        muted: "#4B6570",
        border: "#D3E5EB",
      },
      space: SPACE,
      radius: { sm: 8, md: 14, lg: 20, full: 999 },
      font: fonts("Inter", 27, 700),
      dark: { color: { primary: "#5CC8E6", onPrimary: "#04222D", tint: "#123845", surface: "#12262F", background: "#0A1A21", text: "#E8F5F9", muted: "#9DB8C2", border: "#24404B" } },
    },
  },
  {
    id: "foret",
    name: "Forêt",
    direction: "Verts naturels sur fond crème, ambiance artisanale.",
    tokens: {
      color: {
        primary: "#2F6B3C",
        onPrimary: "#FFFFFF",
        tint: "#E2EFDD",
        surface: "#FFFFFF",
        background: "#FAF8F1",
        text: "#1E2A1F",
        muted: "#586553",
        border: "#E3E2D3",
      },
      space: SPACE,
      radius: { sm: 8, md: 12, lg: 18, full: 999 },
      font: fonts("Inter", 27, 700),
      dark: { color: { primary: "#8FD39A", onPrimary: "#0E2413", tint: "#203A25", surface: "#1A241B", background: "#111812", text: "#EEF4EB", muted: "#A9B8A6", border: "#334235" } },
    },
  },
  {
    id: "couchant",
    name: "Soleil couchant",
    direction: "Orange et rose chauds, énergie et bonne humeur.",
    tokens: {
      color: {
        primary: "#B53A08",
        onPrimary: "#FFFFFF",
        tint: "#FFE6D8",
        surface: "#FFFFFF",
        background: "#FFF9F5",
        text: "#2B1712",
        muted: "#7A5A50",
        border: "#F3DDD1",
      },
      space: SPACE,
      radius: { sm: 12, md: 18, lg: 26, full: 999 },
      font: fonts("Inter", 28, 800),
      dark: { color: { primary: "#FF9A6B", onPrimary: "#3A1505", tint: "#4A2415", surface: "#2A1A15", background: "#1B100C", text: "#FFF1EA", muted: "#CBAA9E", border: "#4A322A" } },
    },
  },
  {
    id: "encre",
    name: "Encre",
    direction: "Noir, blanc et rien d'autre : tout passe par le texte.",
    tokens: {
      color: {
        primary: "#111111",
        onPrimary: "#FFFFFF",
        tint: "#EDEDED",
        surface: "#FFFFFF",
        background: "#FFFFFF",
        text: "#111111",
        muted: "#5C5C5C",
        border: "#D9D9D9",
      },
      space: SPACE,
      radius: { sm: 0, md: 0, lg: 2, full: 999 },
      font: fonts("Inter", 32, 800),
      dark: { color: { primary: "#FFFFFF", onPrimary: "#111111", tint: "#2A2A2A", surface: "#171717", background: "#0A0A0A", text: "#FFFFFF", muted: "#A8A8A8", border: "#3A3A3A" } },
    },
  },
  {
    id: "lavande",
    name: "Lavande",
    direction: "Violets doux et coins ronds, apaisant.",
    tokens: {
      color: {
        primary: "#6D4BC3",
        onPrimary: "#FFFFFF",
        tint: "#ECE5FB",
        surface: "#FFFFFF",
        background: "#F9F7FE",
        text: "#241B3A",
        muted: "#655C7D",
        border: "#E2DAF3",
      },
      space: SPACE,
      radius: { sm: 12, md: 18, lg: 28, full: 999 },
      font: fonts("Nunito", 28, 800),
      dark: { color: { primary: "#C0A9FF", onPrimary: "#221447", tint: "#35285A", surface: "#221C33", background: "#16111F", text: "#F4F0FD", muted: "#B3A8CC", border: "#3D3457" } },
    },
  },
  {
    id: "cafe",
    name: "Café",
    direction: "Bruns et crème, chaleureux comme une petite adresse.",
    tokens: {
      color: {
        primary: "#7A4A2B",
        onPrimary: "#FFFFFF",
        tint: "#F1E4D8",
        surface: "#FFFFFF",
        background: "#FBF7F2",
        text: "#2C1E15",
        muted: "#75614F",
        border: "#E8DBCD",
      },
      space: SPACE,
      radius: { sm: 6, md: 10, lg: 16, full: 999 },
      font: fonts("Inter", 28, 700),
      dark: { color: { primary: "#E0AE86", onPrimary: "#2E190B", tint: "#43301F", surface: "#261D16", background: "#18120D", text: "#F8F0E8", muted: "#BFAC9B", border: "#453729" } },
    },
  },
  {
    id: "menthe",
    name: "Menthe",
    direction: "Vert d'eau frais et lumineux, idéal santé et bien-être.",
    tokens: {
      color: {
        primary: "#0A7466",
        onPrimary: "#FFFFFF",
        tint: "#D7F3EC",
        surface: "#FFFFFF",
        background: "#F4FCFA",
        text: "#0E2A27",
        muted: "#4C6965",
        border: "#CFE8E3",
      },
      space: SPACE,
      radius: { sm: 14, md: 20, lg: 28, full: 999 },
      font: fonts("Nunito", 27, 800),
      dark: { color: { primary: "#6FE0CB", onPrimary: "#04241F", tint: "#14413A", surface: "#12282A", background: "#0B1A1B", text: "#E9FBF7", muted: "#9CBDB8", border: "#254548" } },
    },
  },
  {
    id: "neon",
    name: "Nuit électrique",
    direction: "Fond noir et vert citron : jeux, sport, musique.",
    tokens: {
      color: {
        primary: "#C6FF3D",
        onPrimary: "#121A00",
        tint: "#29330F",
        surface: "#15191E",
        background: "#0B0D10",
        text: "#F5F8F2",
        muted: "#A0A9A0",
        border: "#2A3038",
      },
      space: SPACE,
      radius: { sm: 6, md: 12, lg: 20, full: 999 },
      font: fonts("Space Grotesk", 30, 800),
    },
  },
  {
    id: "corail",
    name: "Corail",
    direction: "Rose corail et marine, moderne et chaleureux.",
    tokens: {
      color: {
        primary: "#BC2A47",
        onPrimary: "#FFFFFF",
        tint: "#FDE3E7",
        surface: "#FFFFFF",
        background: "#FFF8F8",
        text: "#1C2340",
        muted: "#5F6480",
        border: "#F0DADF",
      },
      space: SPACE,
      radius: { sm: 10, md: 16, lg: 24, full: 999 },
      font: fonts("Inter", 28, 800),
      dark: { color: { primary: "#FF93A6", onPrimary: "#410713", tint: "#4A1E2A", surface: "#1D2236", background: "#121627", text: "#F6F4FA", muted: "#ABB0C8", border: "#363D58" } },
    },
  },
  {
    id: "or",
    name: "Or et nuit",
    direction: "Bleu nuit et doré, pour une marque de luxe.",
    tokens: {
      color: {
        primary: "#E3BC6A",
        onPrimary: "#241A05",
        tint: "#33301F",
        surface: "#171E33",
        background: "#0D1222",
        text: "#F7F2E6",
        muted: "#AEB1BF",
        border: "#2C3550",
      },
      space: SPACE,
      radius: { sm: 2, md: 4, lg: 8, full: 999 },
      font: fonts("Inter", 30, 700),
    },
  },
];

/** La couleur principale, à 14 % sur le fond des cartes. */
function tinted(primary: string, surface: string): string {
  const [a, b] = [parseColor(surface), parseColor(primary)];
  return a && b ? toHex(mix([a[0], a[1], a[2]], b, 0.14)) : surface;
}

/**
 * Applique un préréglage : ses tokens remplacent ceux du même nom, les
 * autres tokens du design sont gardés (rien de ce qui est posé ne casse).
 */
export function applyPreset(current: Tokens, preset: StylePreset): Tokens {
  const p = preset.tokens;
  const space = current.space.length > p.space.length ? [...p.space, ...current.space.slice(p.space.length)] : [...p.space];
  const darkColors = { ...(current.dark?.color ?? {}), ...(p.dark?.color ?? {}) };
  if (!p.dark) for (const k of Object.keys(p.color)) delete darkColors[k];
  // Un style sans fond doux ou sans version sombre de sa couleur ne garde pas ceux de l'ancien.
  const soft = (c: Record<string, string>) => ({ tint: tinted(c.primary ?? p.color.primary, c.surface ?? p.color.surface) });
  const color = { ...current.color, ...(Object.hasOwn(current.color, "tint") ? soft(p.color) : {}), ...p.color };
  if (p.dark && !p.dark.color.primary) {
    for (const k of ["primary", "onPrimary"]) delete darkColors[k];
    if (Object.hasOwn(color, "tint")) darkColors.tint = soft({ ...p.color, ...p.dark.color }).tint;
  }
  const next: Tokens = {
    color,
    space,
    radius: { ...current.radius, ...p.radius },
    font: { family: p.font.family, variants: { ...current.font.variants, ...p.font.variants } },
  };
  if (Object.keys(darkColors).length) next.dark = { color: darkColors };
  // Les préréglages ne touchent pas aux animations.
  if (current.motion) next.motion = current.motion;
  return next;
}
