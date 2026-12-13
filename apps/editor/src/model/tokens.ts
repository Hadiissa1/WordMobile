/** Lecture des tokens : transforme `color.primary` en vraie valeur pour l'aperçu. */
import type { Tokens } from "./types";

export type Theme = "light" | "dark";

export function resolveColor(tokens: Tokens, value: string | undefined, theme: Theme): string | undefined {
  if (value === undefined) return undefined;
  if (value.startsWith("#")) return value;
  const m = /^color\.(.+)$/.exec(value);
  if (!m) return undefined;
  const name = m[1];
  if (theme === "dark" && tokens.dark && Object.hasOwn(tokens.dark.color, name)) return tokens.dark.color[name];
  return Object.hasOwn(tokens.color, name) ? tokens.color[name] : undefined;
}

export function resolveSize(tokens: Tokens, value: string | number | undefined): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value === "number") return value;
  let m = /^space\.(0|[1-9][0-9]*)$/.exec(value);
  if (m) return tokens.space[Number(m[1])];
  m = /^radius\.(.+)$/.exec(value);
  if (m && Object.hasOwn(tokens.radius, m[1])) return tokens.radius[m[1]];
  return undefined;
}

export function resolveFont(tokens: Tokens, value: string | undefined): { size: number; weight: number; lineHeight?: number } | undefined {
  if (!value) return undefined;
  const m = /^font\.(.+)$/.exec(value);
  if (!m || !Object.hasOwn(tokens.font.variants, m[1])) return undefined;
  return tokens.font.variants[m[1]];
}

/** Toutes les références d'un groupe, pour les listes de choix. */
export function colorRefs(tokens: Tokens): string[] {
  return Object.keys(tokens.color).map((k) => `color.${k}`);
}
export function sizeRefs(tokens: Tokens): string[] {
  return [...tokens.space.map((_, i) => `space.${i}`), ...Object.keys(tokens.radius).map((k) => `radius.${k}`)];
}
export function fontRefs(tokens: Tokens): string[] {
  return Object.keys(tokens.font.variants).map((k) => `font.${k}`);
}

/** Nombre de fois qu'une référence de token est utilisée dans le design. */
export function countRefs(json: unknown, ref: string): number {
  let n = 0;
  const visit = (v: unknown) => {
    if (typeof v === "string") {
      if (v === ref) n++;
    } else if (Array.isArray(v)) v.forEach(visit);
    else if (v && typeof v === "object") Object.values(v).forEach(visit);
  };
  visit(json);
  return n;
}
