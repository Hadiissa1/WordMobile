import { Design, type Screen } from "./design.js";
import type { Element } from "./elements.js";
import type { Tokens } from "./tokens.js";

export interface Issue {
  path: string;
  message: string;
}

export type ValidationResult =
  | { ok: true; design: Design; issues: [] }
  | { ok: false; design?: undefined; issues: Issue[] };

/** Parcourt un arbre d'éléments en profondeur, avec le chemin JSON de chaque nœud. */
export function walk(el: Element, visit: (el: Element, path: string) => void, path = "root"): void {
  visit(el, path);
  if ("children" in el) el.children.forEach((c, i) => walk(c, visit, `${path}.children[${i}]`));
}

const TOKEN_RE = /^(color|space|radius|font)\.([A-Za-z0-9_-]+)$/;

function tokenExists(tokens: Tokens, ref: string): boolean {
  const m = TOKEN_RE.exec(ref);
  if (!m) return true; // pas une référence (valeur littérale)
  const [, group, key] = m;
  switch (group) {
    case "color":
      return key in tokens.color;
    case "radius":
      return key in tokens.radius;
    case "font":
      return key in tokens.font.variants;
    case "space": {
      const i = Number(key);
      return Number.isInteger(i) && i >= 0 && i < tokens.space.length;
    }
  }
  return false;
}

/** Collecte toutes les chaînes d'un objet avec leur chemin (pour vérifier les références de tokens). */
function strings(value: unknown, path: string, out: Array<[string, string]>): void {
  if (typeof value === "string") out.push([path, value]);
  else if (Array.isArray(value)) value.forEach((v, i) => strings(v, `${path}[${i}]`, out));
  else if (value && typeof value === "object")
    for (const [k, v] of Object.entries(value)) if (k !== "children") strings(v, `${path}.${k}`, out);
}

function checkScreen(screen: Screen, si: number, tokens: Tokens, issues: Issue[]): void {
  const seen = new Set<string>();
  walk(screen.root, (el, p) => {
    const path = `screens[${si}].${p}`;
    if (seen.has(el.id)) issues.push({ path: `${path}.id`, message: `id en double dans l'écran "${screen.id}" : ${el.id}` });
    seen.add(el.id);

    const refs: Array<[string, string]> = [];
    const { id: _id, role: _role, ...rest } = el as Element & { role?: string };
    strings(rest, path, refs);
    for (const [p2, s] of refs)
      if (TOKEN_RE.test(s) && !tokenExists(tokens, s)) issues.push({ path: p2, message: `token inconnu : ${s}` });

    if (el.type === "tabbar" && el.active !== undefined && el.active >= el.tabs.length)
      issues.push({ path: `${path}.active`, message: `onglet actif ${el.active} hors limites (${el.tabs.length} onglets)` });
  });
}

/**
 * Valide un design : structure (schéma Zod) puis cohérence
 * (ids uniques, références de tokens résolues).
 */
export function validateDesign(input: unknown): ValidationResult {
  const parsed = Design.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((i) => ({ path: i.path.map(String).join(".") || "(racine)", message: i.message })),
    };
  }
  const design = parsed.data;
  const issues: Issue[] = [];
  const screenIds = new Set<string>();
  design.screens.forEach((s, i) => {
    if (screenIds.has(s.id)) issues.push({ path: `screens[${i}].id`, message: `id d'écran en double : ${s.id}` });
    screenIds.add(s.id);
    checkScreen(s, i, design.tokens, issues);
  });
  return issues.length ? { ok: false, issues } : { ok: true, design, issues: [] };
}
