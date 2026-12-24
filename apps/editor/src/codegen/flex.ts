/**
 * Place de chaque élément, pour les technos dont les boîtes ne sont pas du
 * Flexbox (SwiftUI, Compose). `Ctx` suit ce que l'on sait de la place
 * disponible ; `place` en tire ce que le code doit demander.
 */
import { resolveSize } from "../model/tokens";
import { isContainer, type Container, type Element, type Tokens } from "../model/types";
import type { Dir } from "./common";

export interface Ctx {
  /** Sens du parent ; `null` : racine de l'écran. */
  dir: Dir | null;
  /** Les enfants d'une colonne sont étirés sur toute sa largeur. */
  stretch: boolean;
  /** Largeur prise au contenu, et non imposée par le parent. */
  shrink: boolean;
  /** La hauteur du parent est connue : ses enfants peuvent la partager. */
  tall: boolean;
  /** Zone qui défile sur le côté : pas de largeur maximale. */
  endless: boolean;
  /** Quelque part dans une telle zone, sans largeur donnée : rien à partager. */
  loose: boolean;
  /** Les enfants d'une ligne ont tous la hauteur du plus grand. */
  even: boolean;
  /** Couleur des icônes, en code. */
  ink: string;
  /** Départ de l'animation d'apparition, en millisecondes. */
  start: number;
  /** Écart avec l'élément d'avant dans une liste, en code. */
  separator?: string;
}
export const ROOT: Ctx = { dir: null, stretch: true, shrink: false, tall: true, endless: false, loose: false, even: false, ink: "c.text", start: 0 };

/** Types qui prennent toute la largeur qu'on leur laisse. */
const HUNGRY = new Set(["input", "chart", "table", "scene", "drawing", "diagram", "header", "tabbar"]);
const BOXY = new Set(["button", "image", "card", "list", ...HUNGRY]);
export const boxy = (el: Element): boolean => BOXY.has(el.type) || !!el.style?.bg || !!el.style?.borderWidth || (isContainer(el) && ((!!el.justify && el.justify !== "start") || el.children.some(boxy)));
const sized = (el: Element) => el.style?.width !== undefined && el.style.width !== "hug";
export const hungry = (el: Element): boolean => !sized(el) && (HUNGRY.has(el.type) || (isContainer(el) && !el.scroll && el.children.some(hungry)));
/** Longueur du plus long texte d'une ligne : celui qui passera à la ligne. */
export const reach = (el: Element): number => {
  if (sized(el)) return 0;
  if (el.type === "text") return el.content.length;
  if (el.type === "button") return el.label.length;
  if (!isContainer(el) || el.scroll) return 0;
  const all = el.children.map(reach);
  return el.type === "row" ? all.reduce((a, b) => a + b, 0) : Math.max(0, ...all);
};
export const scrolls = (el: Element): boolean => isContainer(el) && ((!!el.scroll && el.type !== "row") || el.children.some(scrolls));
/** Une ligne ne partage sa place qu'entre ceux qui le demandent. */
export const shares = (el: Element) => !!el.style?.flex || el.style?.width === "fill";
/** Quelque chose à toucher à l'intérieur. */
export const touchable = (el: Element): boolean => el.type === "button" || el.type === "input" || el.type === "header" || el.type === "tabbar" || ("action" in el && !!el.action) || (isContainer(el) && el.children.some(touchable));

export interface Place {
  /** Part de la place du parent, dans son sens ; 0 : taille naturelle. */
  part: number;
  /** Toute la largeur, ou toute la hauteur, qu'on lui laisse. */
  wide: boolean;
  high: boolean;
  /** Zone trop avide dans une ligne qui défile : largeur donnée. */
  capped: boolean;
  shrink: boolean;
  tall: boolean;
}

export function place(el: Element, ctx: Ctx, tokens: Tokens): Place {
  const s = el.style ?? {};
  const fill = s.width === "fill";
  const fixedWidth = sized(el) && !fill;
  const fixedHeight = s.height !== undefined && s.height !== "fill" && s.height !== "hug" && resolveSize(tokens, s.height) !== undefined;
  const capped = ctx.endless && hungry(el);
  const free = ctx.dir === "row" && !ctx.loose && !fixedWidth;
  const part = free ? (s.flex ?? (fill || hungry(el) ? 1 : 0)) : ctx.dir === "column" && ctx.tall ? (s.flex ?? (s.height === "fill" ? 1 : 0)) : 0;
  const block = isContainer(el) || boxy(el);
  const wide = ctx.dir === null || (!fixedWidth && !capped && s.width !== "hug" && (ctx.dir === "row" ? part > 0 && !ctx.shrink : fill || hungry(el) || (ctx.stretch && block)));
  const high = ctx.dir === null || (!fixedHeight && ((ctx.dir === "column" && part > 0) || (ctx.dir === "row" && ((ctx.even && block && s.height !== "hug") || (s.height === "fill" && ctx.tall)))));
  return { part, wide, high, capped, shrink: !fixedWidth && !capped && !wide, tall: ctx.dir === null || fixedHeight || (ctx.dir === "column" && part > 0) };
}

/** Ce qu'un conteneur dit à ses enfants. */
export function inside(el: Container, ctx: Ctx, tokens: Tokens) {
  const row = el.type === "row";
  const scroll = !!el.scroll;
  const filled = ctx.tall && !scroll;
  const kids = el.children;
  const align = el.align ?? "stretch";
  // Largeur prise au contenu et enfants étirés : il faut d'abord mesurer le plus large.
  const measure = !row && ctx.shrink && align === "stretch" && kids.some(boxy) && !kids.some(hungry);
  const stretch = !row && align === "stretch" && (!ctx.shrink || measure || kids.some(hungry));
  const fixed = el.style?.height !== undefined && resolveSize(tokens, el.style.height) !== undefined;
  const even = row && align === "stretch" && !scroll && (fixed || filled || (kids.length > 1 && kids.some(boxy)));
  const loose = (row && scroll) || (ctx.loose && !(ctx.endless && hungry(el)) && (!sized(el) || el.style?.width === "fill"));
  // Une ligne ne coupe pas ses textes toute seule : celui qui peut être long devient souple.
  const longest = row && !loose && !kids.some((k) => shares(k) || hungry(k)) ? kids.reduce<Element | null>((a, k) => (reach(k) > Math.max(12, a ? reach(a) : 0) ? k : a), null) : null;
  const own: Ctx = { dir: row ? "row" : "column", stretch, shrink: row ? ctx.shrink : !stretch, tall: filled, endless: row && scroll, loose, even, ink: ctx.ink, start: 0 };
  /** La ligne doit d'abord mesurer le plus haut. */
  return { own, measure, longest, even: even && !fixed && !filled };
}
