import { Design, type Screen } from "./design.js";
import { type Action, type Element, hasAction, motionFields, VISUAL_TYPES } from "./elements.js";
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

const TOKEN_RE = /^(color|space|radius|font|motion)\.([A-Za-z0-9_-]+)$/;

function tokenExists(tokens: Tokens, ref: string): boolean {
  const m = TOKEN_RE.exec(ref);
  if (!m) return true; // pas une référence (valeur littérale ou mot-clé fill/hug)
  const [, group, key] = m;
  switch (group) {
    case "color":
      return Object.hasOwn(tokens.color, key);
    case "radius":
      return Object.hasOwn(tokens.radius, key);
    case "font":
      return Object.hasOwn(tokens.font.variants, key);
    case "motion":
      return tokens.motion !== undefined && Object.hasOwn(tokens.motion, key);
    case "space":
      // Index canonique uniquement : "0", "4", "12" (pas "04" ni "1e1").
      return /^(0|[1-9][0-9]*)$/.test(key) && Number(key) < tokens.space.length;
  }
  return false;
}

/**
 * Collecte les valeurs qui peuvent être des références de token, et seulement
 * elles : styles, gap, variante de texte, taille d'icône. Le texte affiché
 * (content, label, role...) n'est jamais pris pour un token (docs/07, problème 1).
 */
function tokenFields(el: Element, path: string): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  const add = (p: string, v: unknown) => {
    if (typeof v === "string") out.push([p, v]);
  };
  const style = el.style;
  if (style) {
    for (const k of ["bg", "color", "borderColor", "radius", "width", "height"] as const) add(`${path}.style.${k}`, style[k]);
    for (const k of ["padding", "margin"] as const) {
      const sp = style[k];
      if (sp && typeof sp === "object") for (const [side, v] of Object.entries(sp)) add(`${path}.style.${k}.${side}`, v);
      else add(`${path}.style.${k}`, sp);
    }
  }
  if ("gap" in el) add(`${path}.gap`, el.gap);
  if (el.type === "text") add(`${path}.variant`, el.variant);
  if (el.type === "icon") add(`${path}.size`, el.size);
  if (el.type === "drawing")
    el.shapes.forEach((sh, i) => {
      add(`${path}.shapes[${i}].fill`, sh.fill);
      add(`${path}.shapes[${i}].stroke`, sh.stroke);
    });
  if (el.type === "scene") el.objects.forEach((o, i) => add(`${path}.objects[${i}].color`, o.color));
  if (el.type === "chart") el.data.forEach((d, i) => add(`${path}.data[${i}].color`, d.color));
  if (el.type === "diagram") el.nodes.forEach((n, i) => add(`${path}.nodes[${i}].color`, n.color));
  if (el.motion?.enter) add(`${path}.motion.enter.timing`, el.motion.enter.timing);
  if (el.motion && "press" in el.motion && el.motion.press) add(`${path}.motion.press.timing`, el.motion.press.timing);
  if (el.motion && "loop" in el.motion && el.motion.loop) add(`${path}.motion.loop.timing`, el.motion.loop.timing);
  return out;
}

/** Les liens d'un élément, avec leur chemin (un par onglet ou par icône de barre de titre reliés). */
function actionsOf(el: Element, path: string): Array<[string, Action]> {
  if (el.type === "tabbar") return el.tabs.flatMap((t, i) => (t.action ? [[`${path}.tabs[${i}].action`, t.action] as [string, Action]] : []));
  if (el.type === "header") return (el.actions ?? []).flatMap((a, i) => (typeof a === "string" ? [] : [[`${path}.actions[${i}].action`, a.action] as [string, Action]]));
  return "action" in el && el.action ? [[`${path}.action`, el.action]] : [];
}

function checkAction(el: Element, path: string, a: Action, screenIds: ReadonlySet<string>, v01: boolean, issues: Issue[]): void {
  if (v01 && el.type === "header") {
    issues.push({ path: path.replace(/\.action$/, ""), message: "texte attendu (les liens arrivent avec le format 0.2)" });
  } else if (v01 || (el.type !== "tabbar" && el.type !== "header" && !hasAction(el.type))) {
    issues.push({ path, message: `champ inconnu : "action" (${v01 ? "les liens arrivent avec le format 0.2" : "permis sur ce qu'on touche"})` });
  } else if (a.back) {
    for (const k of ["navigate", "transition"] as const) if (a[k] !== undefined) issues.push({ path: `${path}.${k}`, message: `« ${k} » ne va pas avec « back »` });
  } else if (a.navigate === undefined) issues.push({ path: `${path}.navigate`, message: "champ obligatoire manquant : navigate" });
  else if (!screenIds.has(a.navigate)) issues.push({ path: `${path}.navigate`, message: `écran inconnu : ${a.navigate}` });
}

/** Cohérence d'un tableau (une cellule par colonne) et d'un diagramme (nœuds uniques, liens connus). */
function checkVisual(el: Element, path: string, issues: Issue[]): void {
  if (el.type === "table")
    el.rows.forEach((r, i) => {
      if (r.length !== el.columns.length) issues.push({ path: `${path}.rows[${i}]`, message: `${el.columns.length} cellules attendues (une par colonne), reçu : ${r.length}` });
    });
  if (el.type !== "diagram") return;
  const ids = new Set<string>();
  const before = issues.length;
  el.nodes.forEach((n, i) => {
    if (ids.has(n.id)) issues.push({ path: `${path}.nodes[${i}].id`, message: `id de nœud en double : ${n.id}` });
    ids.add(n.id);
  });
  if (issues.length > before) return;
  el.links.forEach((l, i) => {
    for (const k of ["from", "to"] as const) if (!ids.has(l[k])) issues.push({ path: `${path}.links[${i}].${k}`, message: `nœud inconnu : ${l[k]} (absent de nodes)` });
  });
}

function checkScreen(screen: Screen, si: number, tokens: Tokens, allScreens: ReadonlySet<string>, v01: boolean, issues: Issue[]): void {
  const seen = new Set<string>();
  walk(screen.root, (el, p) => {
    const path = `screens[${si}].${p}`;
    if (seen.has(el.id)) issues.push({ path: `${path}.id`, message: `id en double dans l'écran "${screen.id}" : ${el.id}` });
    seen.add(el.id);

    if (v01 && (VISUAL_TYPES as readonly string[]).includes(el.type)) {
      issues.push({ path: `${path}.type`, message: `type d'élément inconnu : "${el.type}" (les éléments visuels arrivent avec le format 0.2)` });
      return;
    }
    checkVisual(el, path, issues);

    for (const [p2, s] of tokenFields(el, path))
      if (!tokenExists(tokens, s)) issues.push({ path: p2, message: `token inconnu : ${s}` });

    for (const [p2, a] of actionsOf(el, path)) checkAction(el, p2, a, allScreens, v01, issues);
    if (el.notes && v01) issues.push({ path: `${path}.notes`, message: `champ inconnu : "notes" (les notes arrivent avec le format 0.2)` });
    if ("bind" in el && el.bind && v01) issues.push({ path: `${path}.bind`, message: `champ inconnu : "bind" (les données arrivent avec le format 0.2)` });
    if (el.motion) {
      if (v01) issues.push({ path: `${path}.motion`, message: `champ inconnu : "motion" (les animations arrivent avec le format 0.2)` });
      else
        for (const k of Object.keys(el.motion))
          if (!motionFields(el.type).includes(k as never))
            issues.push({ path: `${path}.motion.${k}`, message: `champ inconnu : "${k}" (permis pour ${el.type} : ${motionFields(el.type).join(", ")})` });
    }

    if (el.motion?.enter?.effect === "countUp" && el.type !== "text") issues.push({ path: `${path}.motion.enter.effect`, message: `« countUp » fait défiler un nombre : seulement sur un texte` });

    if (el.type === "tabbar" && el.active !== undefined && el.active >= el.tabs.length)
      issues.push({ path: `${path}.active`, message: `onglet actif ${el.active} hors limites (${el.tabs.length} onglets)` });
  });
}

/** Un état appartient à un écran normal, qui n'en a qu'un de chaque sorte. */
function checkStates(screens: Screen[], allScreens: ReadonlySet<string>, v01: boolean, issues: Issue[]): void {
  const states = new Set(screens.flatMap((s) => (s.state ? [s.id] : [])));
  const seen = new Set<string>();
  screens.forEach(({ state }, i) => {
    if (!state) return;
    const path = `screens[${i}].state`;
    if (v01) return void issues.push({ path, message: `champ inconnu : "state" (les états arrivent avec le format 0.2)` });
    if (!allScreens.has(state.of)) issues.push({ path: `${path}.of`, message: `écran inconnu : ${state.of}` });
    if (states.has(state.of)) issues.push({ path: `${path}.of`, message: `« ${state.of} » est lui-même un état : viser l'écran normal` });
    const key = `${state.of} ${state.kind}`;
    if (seen.has(key)) issues.push({ path: `${path}.kind`, message: `l'écran « ${state.of} » a déjà un état « ${state.kind} »` });
    seen.add(key);
  });
}

/** Chemin Zod (["screens", 1, "root"]) → chemin lisible ("screens[1].root"), comme le validateur Rust. */
function formatPath(parts: ReadonlyArray<PropertyKey>): string {
  let out = "";
  for (const p of parts) {
    if (typeof p === "number") out += `[${p}]`;
    else if (/^[A-Za-z0-9_-]+$/.test(String(p))) out += out ? `.${String(p)}` : String(p);
    else out += `[${JSON.stringify(String(p))}]`;
  }
  return out || "(racine)";
}

/**
 * Valide un design : structure (schéma Zod) puis cohérence
 * (ids uniques, références de tokens résolues, couleurs sombres reliées aux claires).
 * Référence de parité pour le validateur Rust (crates/validator), qui le remplacera.
 */
export function validateDesign(input: unknown): ValidationResult {
  const parsed = Design.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.flatMap((i) =>
        // Champ inconnu : un problème par champ, situé sur le champ lui-même.
        i.code === "unrecognized_keys"
          ? i.keys.map((k) => ({ path: formatPath([...i.path, k]), message: `champ inconnu : "${k}"` }))
          : [{ path: formatPath(i.path), message: i.message }],
      ),
    };
  }
  const design = parsed.data;
  const issues: Issue[] = [];
  const screenIds = new Set<string>();
  const v01 = design.version === "0.1";
  if (v01 && design.tokens.motion) issues.push({ path: "tokens.motion", message: `champ inconnu : "motion" (les animations arrivent avec le format 0.2)` });
  if (v01 && design.target !== undefined) issues.push({ path: "target", message: `champ inconnu : "target" (la techno arrive avec le format 0.2)` });
  if (v01 && design.services !== undefined) issues.push({ path: "services", message: `champ inconnu : "services" (la base et l'hébergement arrivent avec le format 0.2)` });
  if (design.tokens.dark)
    for (const k of Object.keys(design.tokens.dark.color))
      if (!Object.hasOwn(design.tokens.color, k))
        issues.push({ path: `tokens.dark.color.${k}`, message: `couleur sombre sans couleur claire correspondante : ${k}` });
  // Un lien peut mener à un écran écrit plus loin.
  const allScreens = new Set(design.screens.map((s) => s.id));
  design.screens.forEach((s, i) => {
    if (screenIds.has(s.id)) issues.push({ path: `screens[${i}].id`, message: `id d'écran en double : ${s.id}` });
    screenIds.add(s.id);
    checkScreen(s, i, design.tokens, allScreens, v01, issues);
  });
  checkStates(design.screens, allScreens, v01, issues);
  return issues.length ? { ok: false, issues } : { ok: true, design, issues: [] };
}
