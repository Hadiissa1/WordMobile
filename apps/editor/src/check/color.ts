/** Calculs de couleur des vérifications (étape 12) : contraste WCAG et version sombre d'un thème. */
import type { Tokens } from "../model/types";

export type Rgb = [number, number, number];
export type Rgba = [number, number, number, number];

/** `#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb(...)` ou `rgba(...)` ; `null` si illisible. */
export function parseColor(value: string): Rgba | null {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(value)?.[1];
  if (hex) {
    const full = hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex;
    const at = (i: number) => parseInt(full.slice(i, i + 2), 16);
    return [at(0), at(2), at(4), full.length === 8 ? at(6) / 255 : 1];
  }
  const parts = /^rgba?\(([^)]+)\)$/.exec(value)?.[1].split(/[\s,/]+/).map(Number);
  if (!parts || parts.length < 3 || parts.some(Number.isNaN)) return null;
  return [parts[0], parts[1], parts[2], parts[3] ?? 1];
}

export function toHex(c: readonly number[]): string {
  return `#${c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

/** `top` posé sur `under`, avec cette opacité. */
export function mix(under: Rgb, top: readonly number[], alpha: number): Rgb {
  return [0, 1, 2].map((i) => under[i] * (1 - alpha) + top[i] * alpha) as Rgb;
}

function luminance(c: readonly number[]): number {
  const [r, g, b] = c.map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Rapport de contraste WCAG, de 1 à 21. */
export function contrast(a: readonly number[], b: readonly number[]): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

export function toHsl(c: readonly number[]): [number, number, number] {
  const [r, g, b] = c.map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return [0, 0, l];
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, d / (1 - Math.abs(2 * l - 1)), l];
}

export function fromHsl(h: number, s: number, l: number): Rgb {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return [f(0), f(8), f(4)];
}

/**
 * La couleur la plus proche de `color` (même teinte, luminosité changée) assez
 * contrastée avec `against` ; `null` si aucune ne l'est.
 */
export function readable(color: string, against: string, min: number): string | null {
  const c = parseColor(color);
  const other = parseColor(against);
  if (!c || !other) return null;
  if (contrast(c, other) >= min) return toHex(c);
  const [h, s, l] = toHsl(c);
  for (let d = 0.01; d <= 1; d += 0.01) {
    for (const next of [l - d, l + d]) {
      if (next < 0 || next > 1) continue;
      const hex = toHex(fromHsl(h, s, next));
      if (contrast(parseColor(hex)!, other) >= min) return hex;
    }
  }
  return null;
}

/** Écart de luminosité entre deux couleurs, de 0 à 1. */
export function lightnessGap(a: string, b: string): number {
  return Math.abs(toHsl(parseColor(a)!)[2] - toHsl(parseColor(b)!)[2]);
}

const LINE = /border|line|divider|outline|separator/i;
const INK = /text|muted|ink|caption|subtle/i;
const ACCENT = /primary|accent|brand/i;
/** `onPrimary` se lit sur `primary` : `primary`. */
export function partnerOf(name: string): string | null {
  const m = /^on([A-Z].*)$/.exec(name);
  return m ? m[1][0].toLowerCase() + m[1].slice(1) : null;
}

/**
 * Très clair ou très foncé : pensé pour un seul thème. Une couleur vive
 * (marque, succès, erreur) va souvent dans les deux.
 */
function oneTheme(hex: string): boolean {
  const l = toHsl(parseColor(hex)!)[2];
  return l > 0.85 || l < 0.25;
}

/** Couleurs que le mode sombre garde telles quelles alors qu'elles ne vont qu'au mode clair. */
export function missingDark(tokens: Tokens): string[] {
  const dark = tokens.dark?.color ?? {};
  return Object.keys(tokens.color).filter((n) => !Object.hasOwn(dark, n) && partnerOf(n) === null && oneTheme(tokens.color[n]));
}

/**
 * Propose une version sombre pour les couleurs qui n'en ont pas. Les valeurs
 * déjà choisies ne changent jamais. Point de départ à régler, sans IA :
 * fonds et textes échangent leur luminosité, les couleurs vives restent, et
 * chaque texte est ajusté jusqu'à être lisible.
 */
export function darkColors(tokens: Tokens): Record<string, string> {
  const kept = tokens.dark?.color ?? {};
  const out: Record<string, string> = {};
  const now = (n: string) => out[n] ?? kept[n] ?? tokens.color[n];
  const light = (hex: string) => toHsl(parseColor(hex)!)[2];
  const todo = Object.keys(tokens.color).filter((n) => !Object.hasOwn(kept, n));
  const flip = (hex: string) => {
    const [h, s, l] = toHsl(parseColor(hex)!);
    return toHex(fromHsl(h, l > 0.85 ? Math.min(s, 0.35) : s, 0.07 + (1 - l) * 0.88));
  };
  const withLight = (hex: string, l: number) => {
    const [h, s] = toHsl(parseColor(hex)!);
    return toHex(fromHsl(h, Math.min(s, 0.35), Math.min(1, l)));
  };

  for (const n of todo) if (partnerOf(n) === null && oneTheme(tokens.color[n])) out[n] = flip(tokens.color[n]);
  // En sombre, ce qui est posé dessus est plus clair que le fond.
  if (out.surface && tokens.color.background && light(now("surface")) < light(now("background")) + 0.04) out.surface = withLight(out.surface, light(now("background")) + 0.05);
  else if (out.background && tokens.color.surface && light(now("background")) > light(now("surface")) - 0.04) out.background = withLight(out.background, Math.max(0.03, light(now("surface")) - 0.05));
  const base = Object.hasOwn(tokens.color, "surface") ? now("surface") : Object.hasOwn(tokens.color, "background") ? now("background") : "#111827";
  for (const n of todo) {
    if (partnerOf(n) !== null) continue;
    if (LINE.test(n)) out[n] = withLight(now(n), Math.max(light(now(n)), light(base) + 0.12));
    else if (INK.test(n)) out[n] = readable(now(n), base, 4.5) ?? now(n);
    else if (ACCENT.test(n)) out[n] = readable(now(n), base, 3) ?? now(n);
  }
  for (const n of todo) {
    const partner = partnerOf(n);
    if (partner && Object.hasOwn(tokens.color, partner)) {
      const under = now(partner);
      // Un thème clair déjà peu contrasté (blanc sur orange) n'est pas changé ici : c'est un choix de marque.
      const before = contrast(parseColor(tokens.color[n])!, parseColor(tokens.color[partner])!);
      if (contrast(parseColor(now(n))!, parseColor(under)!) < Math.min(4.5, before)) out[n] = readable(now(n), under, 4.5) ?? now(n);
    }
  }
  return Object.fromEntries(Object.entries(out).filter(([n, v]) => v.toLowerCase() !== toHex(parseColor(tokens.color[n])!).toLowerCase()));
}
