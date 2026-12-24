/**
 * Historique et variantes (étape 8), partie logique : ce qui change entre
 * deux états d'un écran, et la reprise d'un ancien écran dans le design.
 *
 * Tout est pur (ni DOM ni réseau). La comparaison suit les **ids** : un
 * élément qui garde son id est le même élément, même déplacé ou retouché.
 */
import { pruneLinks, TRANSITIONS, type Action, type HeaderAction } from "./links";
import type { Note } from "./notes";
import { resolveColor } from "./tokens";
import { countElements, walk } from "./tree";
import { isContainer, type Design, type Element, type Screen, type Tokens } from "./types";

export type ChangeKind = "added" | "removed" | "changed" | "moved";

export interface ElementChange {
  id: string;
  type: Element["type"];
  kind: ChangeKind;
  /** Une phrase par changement. */
  texts: string[];
}

export interface TokenChange {
  /** `color.primary`, `space.4`, `font.family`... */
  token: string;
  from?: string;
  to?: string;
}

export interface ScreenDiff {
  /** Nom, appareil ou thème de l'écran. */
  screen: string[];
  elements: ElementChange[];
  /** Tokens dont l'un des deux écrans se sert, et dont la valeur a changé. */
  tokens: TokenChange[];
}

/** Un écran avec les tokens qui vont avec. */
export interface Snapshot {
  screen: Screen;
  tokens: Tokens;
}

const FIELDS: Record<string, string> = {
  type: "type",
  role: "rôle",
  content: "texte",
  label: "libellé",
  title: "titre",
  placeholder: "texte indicatif",
  variant: "variante",
  icon: "icône",
  name: "icône",
  size: "taille",
  kind: "sorte de champ",
  alt: "description",
  src: "source",
  fit: "cadrage",
  back: "bouton retour",
  actions: "actions",
  tabs: "onglets",
  active: "onglet actif",
  gap: "espace entre les enfants",
  align: "alignement",
  justify: "répartition",
  scroll: "défilement",
  motion: "animation",
  notes: "notes",
  action: "au toucher",
  bind: "donnée montrée",
  "style.bg": "fond",
  "style.color": "couleur",
  "style.radius": "arrondi",
  "style.padding": "marge intérieure",
  "style.margin": "marge extérieure",
  "style.width": "largeur",
  "style.height": "hauteur",
  "style.flex": "part de l'espace libre",
  "style.borderWidth": "bordure",
  "style.borderColor": "couleur de bordure",
  "style.opacity": "opacité",
  "style.shadow": "ombre",
};
const TEXTS = new Set(["role", "content", "label", "title", "placeholder", "alt"]);
const SIDES: Record<string, string> = { x: "côtés", y: "haut et bas", top: "haut", right: "droite", bottom: "bas", left: "gauche" };

/** Égalité de valeurs JSON, sans tenir compte de l'ordre des clés (PostgreSQL le change). */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const [x, y] = [a as Record<string, unknown>, b as Record<string, unknown>];
  const keys = Object.keys(x);
  return keys.length === Object.keys(y).length && keys.every((k) => Object.hasOwn(y, k) && same(x[k], y[k]));
}

function short(s: string): string {
  const line = s.replace(/\s+/g, " ");
  return line.length > 60 ? `${line.slice(0, 59)}…` : line;
}

function notesSummary(notes: Note[] = []): string {
  const done = notes.filter((n) => n.done).length;
  return [notes.length > done ? `${notes.length - done} à faire` : "", done ? `${done} réglée${done > 1 ? "s" : ""}` : ""].filter(Boolean).join(", ") || "aucune";
}

function show(field: string, v: unknown): string {
  if (field === "notes") return notesSummary(v as Note[] | undefined);
  if (v === undefined) return field === "action" ? "rien" : field === "bind" ? "aucune" : "aucun";
  if (typeof v === "boolean") return v ? "oui" : "non";
  if (typeof v === "string") return TEXTS.has(field) ? `«\u00a0${short(v)}\u00a0»` : short(v);
  if (typeof v === "number") return field === "active" ? String(v + 1) : String(v);
  if (field === "action") {
    const a = v as Action;
    return a.navigate ? `ouvre ${a.navigate} (${TRANSITIONS.find((t) => t.value === (a.transition ?? "push"))?.label})` : "écran précédent";
  }
  if (field === "bind") {
    const b = v as { field?: string; collection?: string; each?: boolean };
    return b.field ?? `${b.collection}${b.each ? " (un exemple par enfant)" : ""}`;
  }
  if (field === "actions") return (v as HeaderAction[]).map((a) => (typeof a === "string" ? a : `${a.icon} (${a.action.navigate ? `ouvre ${a.action.navigate}` : "écran précédent"})`)).join(", ") || "aucune";
  if (field === "tabs") return (v as { label: string }[]).map((t) => t.label).join(", ");
  if (field === "style.padding" || field === "style.margin") {
    return Object.entries(v as Record<string, unknown>)
      .map(([k, x]) => `${SIDES[k] ?? k} ${String(x)}`)
      .join(", ");
  }
  return "";
}

/** Champs propres d'un élément, à plat (`label`, `style.bg`...), sans son id ni ses enfants. */
export function flatFields(el: Element): Record<string, unknown> {
  const { id: _id, children: _children, style, ...rest } = el as Element & { children?: unknown };
  const out: Record<string, unknown> = { ...rest };
  for (const [k, v] of Object.entries(style ?? {})) out[`style.${k}`] = v;
  return out;
}

/** « fond : color.surface → color.primary ». */
export function fieldText(field: string, was: unknown, now: unknown): string {
  const [from, to] = [show(field, was), show(field, now)];
  // Valeurs trop riches pour une ligne, ou identiques une fois raccourcies.
  const detail = from && to && from !== to ? ` : ${from} → ${to}` : was === undefined ? " : ajout" : now === undefined ? " : retrait" : " : modification";
  return `${FIELDS[field] ?? field}${detail}`;
}

function fieldChanges(a: Element, b: Element): string[] {
  const [x, y] = [flatFields(a), flatFields(b)];
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].filter((k) => !same(x[k], y[k])).map((k) => fieldText(k, x[k], y[k]));
}

/** Ids à garder en place : la plus longue suite déjà dans le bon ordre. */
export function stable(before: string[], after: string[]): Set<string> {
  const at = new Map(before.map((id, i) => [id, i]));
  const seq = after.map((id) => at.get(id)!);
  // tails[n] : indice, dans `seq`, de la fin de la meilleure suite de longueur n + 1.
  const tails: number[] = [];
  const prev = new Array<number>(seq.length).fill(-1);
  seq.forEach((v, i) => {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (seq[tails[mid]] < v) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0) prev[i] = tails[lo - 1];
    tails[lo] = i;
  });
  const keep = new Set<string>();
  for (let i = tails.at(-1) ?? -1; i >= 0; i = prev[i]) keep.add(after[i]);
  return keep;
}

interface Node {
  el: Element;
  parent: string | null;
}

function index(root: Element, rename?: { from: string; to: string }): Map<string, Node> {
  const name = (id: string) => (rename && id === rename.from ? rename.to : id);
  const out = new Map<string, Node>();
  walk(root, (el, parent) => out.set(name(el.id), { el, parent: parent ? name(parent.id) : null }));
  return out;
}

function elementChanges(a: Element, b: Element): ElementChange[] {
  const after = index(b);
  // Deux racines sont toujours le même élément, même si l'id a changé.
  const renamedRoot = a.id !== b.id && !after.has(a.id) && !index(a).has(b.id);
  const before = index(a, renamedRoot ? { from: a.id, to: b.id } : undefined);
  const out: ElementChange[] = [];
  const count = (n: Element) => (countElements(n) > 1 ? ` (avec son contenu)` : "");

  const reordered = new Set<string>();
  for (const [id, { el }] of after) {
    const old = before.get(id)?.el;
    if (!old || !isContainer(el) || !isContainer(old)) continue;
    const [was, now] = [old.children.map((c) => c.id), el.children.map((c) => c.id)];
    const common = new Set(was.filter((c) => now.includes(c)));
    const next = now.filter((c) => common.has(c));
    const keep = stable(was.filter((c) => common.has(c)), next);
    for (const c of next) if (!keep.has(c)) reordered.add(c);
  }

  for (const [id, { el, parent }] of after) {
    const old = before.get(id);
    if (!old) {
      // Le contenu d'un élément ajouté n'est pas répété.
      if (parent === null || before.has(parent)) out.push({ id, type: el.type, kind: "added", texts: [`ajouté${parent ? ` dans ${parent}` : ""}${count(el)}`] });
      continue;
    }
    const texts = fieldChanges(old.el, el);
    if (renamedRoot && id === b.id) texts.unshift(`identifiant : ${a.id} → ${b.id}`);
    const kind: ChangeKind = texts.length ? "changed" : "moved";
    if (old.parent !== parent) texts.push(`déplacé de ${old.parent ?? "la racine"} vers ${parent ?? "la racine"}`);
    else if (reordered.has(id)) texts.push(`changé de place dans ${parent}`);
    if (texts.length) out.push({ id, type: el.type, kind, texts });
  }
  for (const [id, { el, parent }] of before) {
    if (!after.has(id) && (parent === null || after.has(parent))) out.push({ id, type: el.type, kind: "removed", texts: [`retiré${parent ? ` de ${parent}` : ""}${count(el)}`] });
  }
  return out;
}

/** Tokens que l'aperçu utilise sans qu'un élément les cite (fond de l'écran, boutons, barres). */
const IMPLICIT = ["background", "text", "surface", "border", "primary", "onPrimary", "muted"].map((c) => `color.${c}`).concat("radius.md", "font.body", "font.caption", "font.subtitle");

/** Références de tokens d'un écran. Les textes affichés n'en sont jamais. */
export function tokenRefs(root: Element): Set<string> {
  const refs = new Set<string>(IMPLICIT);
  const visit = (v: unknown): void => {
    if (typeof v === "string") {
      if (/^(color|space|radius|font|motion)\../.test(v)) refs.add(v);
    } else if (v && typeof v === "object") Object.values(v).forEach(visit);
  };
  walk(root, (el) => {
    const e = el as unknown as Record<string, unknown>;
    for (const k of ["style", "gap", "variant", "size", "motion"]) visit(e[k]);
  });
  return refs;
}

function tokenValue(t: Tokens, ref: string): unknown {
  const dot = ref.indexOf(".");
  const [group, key] = [ref.slice(0, dot), ref.slice(dot + 1)];
  if (group === "space") return t.space[Number(key)];
  const from: Record<string, unknown> | undefined = group === "color" ? t.color : group === "radius" ? t.radius : group === "font" ? t.font.variants : t.motion;
  return from && Object.hasOwn(from, key) ? from[key] : undefined;
}

function showToken(t: Tokens, ref: string): string | undefined {
  const v = tokenValue(t, ref);
  if (v === undefined) return undefined;
  if (ref.startsWith("color.")) {
    const dark = resolveColor(t, ref, "dark");
    return dark && dark !== v ? `${v} (sombre ${dark})` : String(v);
  }
  if (typeof v !== "object") return String(v);
  const o = v as Record<string, unknown>;
  return "duration" in o ? `${o.duration} ms, ${o.easing}` : `${o.size} / ${o.weight}${o.lineHeight ? ` / ${o.lineHeight}` : ""}`;
}

function tokenChanges(a: Snapshot, b: Snapshot): TokenChange[] {
  const out: TokenChange[] = [];
  const add = (token: string, from: string | undefined, to: string | undefined) => {
    if (from?.toLowerCase() !== to?.toLowerCase()) out.push({ token, from, to });
  };
  add("font.family", a.tokens.font.family, b.tokens.font.family);
  for (const ref of new Set([...tokenRefs(a.screen.root), ...tokenRefs(b.screen.root)])) add(ref, showToken(a.tokens, ref), showToken(b.tokens, ref));
  return out;
}

const THEMES: Record<string, string> = { light: "clair", dark: "sombre" };

/** Ce qui change en passant de `a` à `b`. */
export function diffScreens(a: Snapshot, b: Snapshot): ScreenDiff {
  const screen: string[] = [];
  const [x, y] = [a.screen, b.screen];
  if (x.name !== y.name) screen.push(`nom : « ${short(x.name)} » → « ${short(y.name)} »`);
  if (x.device !== y.device) screen.push(`appareil : ${x.device} → ${y.device}`);
  if (x.theme !== y.theme) screen.push(`thème : ${THEMES[x.theme ?? ""] ?? "celui de l'application"} → ${THEMES[y.theme ?? ""] ?? "celui de l'application"}`);
  return { screen, elements: elementChanges(x.root, y.root), tokens: tokenChanges(a, b) };
}

export function isSame(d: ScreenDiff): boolean {
  return !d.screen.length && !d.elements.length && !d.tokens.length;
}

/**
 * Reprend un ancien écran (ou une variante) à la place de l'écran `at`.
 *
 * Les tokens du design gardent leurs valeurs d'aujourd'hui : ils servent aux
 * autres écrans. Seuls ceux qui manquent, et dont l'écran repris a besoin,
 * reviennent ; `added` les nomme. Ses liens vers des écrans qui n'existent
 * plus sont retirés ; `cut` les compte.
 */
export function restoreScreen(design: Design, at: number, from: Snapshot): { design: Design; added: string[]; cut: number } {
  const current = design.screens[at];
  const now = design.tokens;
  const old = from.tokens;
  const missing = [...tokenRefs(from.screen.root)].filter((r) => tokenValue(now, r) === undefined && tokenValue(old, r) !== undefined);
  const tokens: Tokens = { ...now, color: { ...now.color }, radius: { ...now.radius }, font: { ...now.font, variants: { ...now.font.variants } } };
  let space = now.space.length;
  for (const ref of missing) {
    const [group, key] = [ref.slice(0, ref.indexOf(".")), ref.slice(ref.indexOf(".") + 1)];
    if (group === "color") {
      tokens.color[key] = old.color[key];
      const dark = old.dark && Object.hasOwn(old.dark.color, key) ? old.dark.color[key] : undefined;
      if (dark) tokens.dark = { ...tokens.dark, color: { ...tokens.dark?.color, [key]: dark } };
    } else if (group === "radius") tokens.radius[key] = old.radius[key];
    else if (group === "font") tokens.font.variants[key] = old.font.variants[key];
    else if (group === "motion") tokens.motion = { ...tokens.motion, [key]: old.motion![key] };
    else space = Math.max(space, Number(key) + 1);
  }
  // `space` est une liste : les positions manquantes reviennent dans l'ordre.
  if (space > now.space.length) tokens.space = [...now.space, ...old.space.slice(now.space.length, space)];
  // L'écran garde son id et son rang d'état (captures, Claude Code) ; son nom aussi s'il vient d'un autre écran.
  const { state: _, ...taken } = from.screen;
  const screen: Screen = { ...taken, ...(current.state ? { state: current.state } : {}), id: current.id, name: from.screen.id === current.id ? from.screen.name : current.name };
  const restored = pruneLinks({ ...design, tokens: missing.length ? tokens : now, screens: design.screens.map((s, i) => (i === at ? screen : s)) });
  return { ...restored, added: missing };
}

/** Le document d'une variante : les tokens et l'écran, sans le reste du design. */
export function variantDocument(design: Design, at: number): Design {
  return { version: design.version, project: design.project, tokens: design.tokens, screens: [design.screens[at]] };
}
