/**
 * Mémoire du style (étape 15) : ce qu'un « Accepter » ou un « Refuser » dit
 * du goût de la personne.
 *
 * On retient ce qui vaut d'un projet à l'autre : « bouton, coins en pilule »,
 * jamais un texte, une couleur exacte ou un nom de token. La valeur est celle
 * d'arrivée et non le sens du changement (« plus rond »), sinon l'IA irait
 * toujours plus loin. Les familles et les traits sont une liste fermée,
 * partagée avec le serveur (`conformance/style-traits.json`).
 */
import type { AiProposal } from "../api/client";
import { parseColor, toHsl } from "../check/color";
import { addTokens } from "./ai";
import { resolveColor, resolveFont, resolveSize } from "./tokens";
import { findById } from "./tree";
import type { Review, Unit } from "./review";
import type { Element, Tokens } from "./types";

export interface Lesson {
  family: string;
  trait: string;
  accepted: boolean;
}

/** Un clic dans l'onglet Relire. L'annuler efface ses leçons. */
export interface Decision {
  id: string;
  reviewId: string;
  lessons: Lesson[];
}

/** Le premier palier dont `n` ne dépasse pas la limite. */
function step(n: number, steps: [limit: number, name: string][]): string {
  return steps.find(([limit]) => n <= limit)![1];
}

/** Taille d'une marge ; la moyenne des côtés si elle en a plusieurs. */
function spacing(tokens: Tokens, v: unknown): number | undefined {
  if (v === undefined || typeof v !== "object" || v === null) return resolveSize(tokens, v as string | number | undefined);
  const sides = Object.values(v).flatMap((s) => resolveSize(tokens, s as string | number) ?? []);
  return sides.length ? sides.reduce((a, b) => a + b, 0) / sides.length : undefined;
}

function tone(hex: string | undefined): string | undefined {
  const c = hex && parseColor(hex);
  if (!c || c[3] < 0.5) return undefined;
  const [, s, l] = toHsl(c);
  if (s >= 0.45 && l > 0.25 && l < 0.75) return "vivid";
  return l >= 0.7 ? "pale" : l <= 0.3 ? "dark" : undefined;
}

const TITLE_SIZE = 20;

function familyOf(el: Element, tokens: Tokens): string {
  switch (el.type) {
    case "button":
    case "card":
    case "input":
    case "icon":
      return el.type;
    case "text":
      return (resolveFont(tokens, el.variant)?.size ?? 0) >= TITLE_SIZE ? "title" : "text";
    case "column":
    case "row":
    case "list":
      return "zone";
    case "header":
    case "tabbar":
      return "nav";
    default:
      return "visual";
  }
}

/** Les traits visibles d'un élément, par champ du design qui les porte. */
function traitsOf(el: Element, tokens: Tokens): Record<string, (string | undefined)[]> {
  const style = el.style ?? {};
  const out: Record<string, (string | undefined)[]> = {};
  const radius = resolveSize(tokens, style.radius);
  if (radius !== undefined) out["style.radius"] = [`radius-${step(radius, [[2, "square"], [12, "soft"], [28, "round"], [Infinity, "pill"]])}`];
  const padding = spacing(tokens, style.padding);
  if (padding !== undefined) out["style.padding"] = [`padding-${step(padding, [[8, "tight"], [16, "medium"], [Infinity, "airy"]])}`];
  out["style.shadow"] = [`shadow-${{ none: "none", sm: "light", md: "strong", lg: "strong" }[style.shadow ?? "none"]}`];
  out["style.borderWidth"] = [`border-${step(style.borderWidth ?? 0, [[0, "none"], [1.5, "thin"], [Infinity, "thick"]])}`];
  const fill = tone(resolveColor(tokens, style.bg, "light"));
  if (fill) out["style.bg"] = [`fill-${fill}`];
  const enter = el.motion?.enter?.effect;
  // Un nombre qui défile dépend du contenu, pas du goût.
  const motion = [enter === "countUp" ? undefined : `enter-${enter ?? "none"}`];
  if (["button", "image", "icon", "card", "row"].includes(el.type)) motion.push(`press-${el.motion && "press" in el.motion && el.motion.press ? "scale" : "none"}`);
  out.motion = motion;
  if (el.type === "column" || el.type === "row" || el.type === "card" || el.type === "list") {
    const gap = resolveSize(tokens, el.gap);
    if (gap !== undefined) out.gap = [`gap-${step(gap, [[6, "tight"], [14, "medium"], [Infinity, "airy"]])}`];
    // Dans une ligne, l'alignement est vertical.
    if (el.type !== "row" && (el.align === "start" || el.align === "center")) out.align = [`align-${el.align}`];
  }
  if (el.type === "button" && el.variant) out.variant = [`variant-${el.variant}`];
  const font = el.type === "text" ? resolveFont(tokens, el.variant) : undefined;
  // La taille d'un texte courant dépend de son rôle ; celle d'un titre est un choix.
  if (font && font.size >= TITLE_SIZE) out.variant = [`size-${step(font.size, [[23, "medium"], [31, "large"], [Infinity, "huge"]])}`, `weight-${step(font.weight, [[500, "regular"], [600, "semibold"], [Infinity, "bold"]])}`];
  return out;
}

const ADDED = new Set(["image", "icon", "drawing", "scene", "chart"]);

/** Ce qu'apprend un clic sur ces changements. `root` : l'écran actuel. */
export function lessonsOf(review: Review, root: Element, tokens: Tokens, units: Unit[], accepted: boolean): Lesson[] {
  const all = addTokens(tokens, review.tokens as AiProposal["tokens"]);
  const seen = new Map<string, Lesson>();
  const learn = (family: string, trait: string) => seen.set(`${family} ${trait}`, { family, trait, accepted });
  for (const unit of units) {
    const now = findById(review.after, unit.id);
    const was = findById(root, unit.id);
    if (!now) continue;
    if (unit.on === "element" && !was && ADDED.has(now.type)) learn("screen", `add-${now.type}`);
    if (unit.on !== "field" || !was || was.type !== now.type) continue;
    const before = traitsOf(was, all)[unit.field] ?? [];
    for (const trait of traitsOf(now, all)[unit.field] ?? []) if (trait && !before.includes(trait)) learn(familyOf(now, all), trait);
  }
  return [...seen.values()];
}
