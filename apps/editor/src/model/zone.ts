/**
 * Choisir une partie de l'écran : un élément à modifier, ou une place vide
 * où ajouter. Le canevas mesure les éléments affichés ; tout le reste se
 * décide ici, sans navigateur.
 */
import { findById, findParent } from "./tree";
import { isContainer, type Element } from "./types";

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Un élément tel qu'il est affiché, en points de l'écran. */
export interface Box {
  id: string;
  parent: string | null;
  container: boolean;
  /** Ses enfants sont côte à côte. */
  row: boolean;
  rect: Rect;
}

/**
 * Une place vide, désignée par l'élément qui la précède : elle reste juste
 * même si le design bouge pendant que l'IA travaille.
 */
export interface Place {
  parentId: string;
  /** Voisin d'avant ; `null` : en premier. */
  afterId: string | null;
  /** Taille de la zone entourée, en points. */
  width?: number;
  height?: number;
}

export type Zone = { kind: "element"; id: string } | { kind: "place"; place: Place };

const area = (r: Rect) => Math.max(0, r.width) * Math.max(0, r.height);

function overlap(a: Rect, b: Rect): number {
  const w = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left);
  const h = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
  return w > 0 && h > 0 ? w * h : 0;
}

function holds(r: Rect, x: number, y: number): boolean {
  return x >= r.left && x <= r.left + r.width && y >= r.top && y <= r.top + r.height;
}

/** Place la plus proche du point dans un conteneur : après le dernier enfant déjà dépassé. */
export function placeIn(boxes: readonly Box[], parentId: string, x: number, y: number): Place {
  const row = boxes.find((b) => b.id === parentId)?.row ?? false;
  let afterId: string | null = null;
  for (const b of boxes) {
    if (b.parent !== parentId) continue;
    const middle = row ? b.rect.left + b.rect.width / 2 : b.rect.top + b.rect.height / 2;
    if (middle <= (row ? x : y)) afterId = b.id;
  }
  return { parentId, afterId };
}

/** Une zone entourée doit couvrir au moins cette part d'un élément pour le choisir. */
const COVERED = 0.6;

/**
 * Ce que désigne un rectangle tracé sur l'écran. `boxes` est dans l'ordre de
 * l'arbre (un parent avant ses enfants), la racine en premier.
 */
export function zoneOf(boxes: readonly Box[], drawn: Rect): Zone | null {
  const root = boxes[0];
  if (!root) return null;
  const byId = new Map(boxes.map((b) => [b.id, b]));
  const inside = (b: Box, ids: ReadonlySet<string>): boolean => b.parent !== null && (ids.has(b.parent) || inside(byId.get(b.parent)!, ids));
  const covered = new Set<string>();
  for (const b of boxes) {
    if (b !== root && area(b.rect) > 0 && overlap(b.rect, drawn) >= COVERED * area(b.rect) && !inside(b, covered)) covered.add(b.id);
  }
  const size = { width: Math.round(drawn.width), height: Math.round(drawn.height) };
  const hasChildren = (id: string) => boxes.some((b) => b.parent === id);
  if (covered.size === 1) {
    const [id] = covered;
    // Un conteneur encore vide est une place vide.
    if (byId.get(id)!.container && !hasChildren(id)) return { kind: "place", place: { parentId: id, afterId: null, ...size } };
    return { kind: "element", id };
  }
  if (covered.size > 1) {
    // Plusieurs éléments : le plus petit conteneur qui les contient tous.
    const up = (id: string): string[] => {
      const parent = byId.get(id)!.parent;
      return parent === null ? [] : [parent, ...up(parent)];
    };
    const [first, ...rest] = [...covered].map(up);
    return { kind: "element", id: first.find((id) => rest.every((r) => r.includes(id)))! };
  }
  // Un rectangle tracé dans un élément simple désigne cet élément.
  const leaf = boxes.find((b) => !b.container && overlap(b.rect, drawn) >= 0.9 * area(drawn));
  if (leaf) return { kind: "element", id: leaf.id };
  const [x, y] = [drawn.left + drawn.width / 2, drawn.top + drawn.height / 2];
  const parent = boxes.filter((b) => b.container && holds(b.rect, x, y)).at(-1) ?? root;
  const place: Place = { ...placeIn(boxes, parent.id, x, y), height: size.height };
  // Presque toute la largeur : l'élément s'étire, comme les autres.
  if (parent.row || size.width < 0.85 * parent.rect.width) place.width = size.width;
  return { kind: "place", place };
}

/** Place voisine d'un élément : dedans à la fin pour un conteneur, juste après sinon. */
export function placeNear(root: Element, id: string): Place | null {
  const el = findById(root, id);
  if (!el) return null;
  if (isContainer(el)) return { parentId: el.id, afterId: el.children.at(-1)?.id ?? null };
  const loc = findParent(root, id);
  return loc && { parentId: loc.parent.id, afterId: id };
}

/** Position dans le conteneur ; voisin disparu : à la fin. `null` si le conteneur n'existe plus. */
export function placeIndex(root: Element, place: Pick<Place, "parentId" | "afterId">): number | null {
  const parent = findById(root, place.parentId);
  if (!parent || !isContainer(parent)) return null;
  if (place.afterId === null) return 0;
  const at = parent.children.findIndex((c) => c.id === place.afterId);
  return at < 0 ? parent.children.length : at + 1;
}

/** Éléments qui remplissent volontiers une zone ; les autres gardent leur taille naturelle. */
const SIZED = new Set<Element["type"]>(["drawing", "scene", "chart", "diagram", "image"]);
const MIN_SIDE = 40;

/** Donne à un nouvel élément la taille de la zone entourée. */
export function fitTo(el: Element, place: Place): Element {
  if (!SIZED.has(el.type)) return el;
  const side = (n: number | undefined) => (n === undefined ? undefined : Math.max(MIN_SIDE, n));
  const [width, height] = [side(place.width), side(place.height)];
  if (width === undefined && height === undefined) return el;
  return { ...el, style: { ...el.style, ...(width === undefined ? {} : { width }), ...(height === undefined ? {} : { height }) } } as Element;
}
