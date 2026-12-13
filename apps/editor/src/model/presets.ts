/**
 * Préréglages de style (docs/13, « Préréglages de style proposés »).
 * Chaque préréglage est un jeu de tokens complet, avec les mêmes noms
 * (primary, surface, text...), pour que les éléments déjà posés changent
 * d'apparence sans être touchés. Valeurs écrites pour WordMobile.
 */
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
];

/**
 * Applique un préréglage : ses tokens remplacent ceux du même nom, les
 * autres tokens du design sont gardés (rien de ce qui est posé ne casse).
 */
export function applyPreset(current: Tokens, preset: StylePreset): Tokens {
  const p = preset.tokens;
  const space = current.space.length > p.space.length ? [...p.space, ...current.space.slice(p.space.length)] : [...p.space];
  const darkColors = { ...(current.dark?.color ?? {}), ...(p.dark?.color ?? {}) };
  if (!p.dark) for (const k of Object.keys(p.color)) delete darkColors[k];
  const next: Tokens = {
    color: { ...current.color, ...p.color },
    space,
    radius: { ...current.radius, ...p.radius },
    font: { family: p.font.family, variants: { ...current.font.variants, ...p.font.variants } },
  };
  if (Object.keys(darkColors).length) next.dark = { color: darkColors };
  // Les préréglages ne touchent pas aux animations.
  if (current.motion) next.motion = current.motion;
  return next;
}
