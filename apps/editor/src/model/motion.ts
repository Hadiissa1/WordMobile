/**
 * Animations (format 0.2) : tokens de mouvement, effets nommés et passage
 * d'un design 0.1 en 0.2. Mêmes règles que le validateur Rust
 * (`motion_fields`, `ENTER_EFFECTS`...) : c'est lui qui a le dernier mot.
 */
import type { Design, Element, Tokens } from "./types";

export const SCHEMA_VERSION = "0.2";

export type Easing = "linear" | "ease-in" | "ease-out" | "ease-in-out" | "spring";
export type EnterEffect = "fade" | "fadeUp" | "slideUp" | "scaleIn" | "slideLeft" | "slideRight" | "dropIn" | "flipIn" | "countUp";
export type LoopEffect = "pulse" | "float";
export type MotionField = "enter" | "press" | "stagger" | "loop";
export type MotionTokens = NonNullable<Tokens["motion"]>;

/** Rythmes proposés par défaut : courts, pour ne jamais faire attendre. */
export const DEFAULT_MOTION: MotionTokens = {
  fast: { duration: 150, easing: "ease-out" },
  normal: { duration: 250, easing: "ease-out" },
  slow: { duration: 400, easing: "ease-in-out" },
  bouncy: { duration: 350, easing: "spring" },
};

export const EASINGS: { value: Easing; label: string }[] = [
  { value: "ease-out", label: "ralentit à la fin (ease-out)" },
  { value: "ease-in-out", label: "doux des deux côtés (ease-in-out)" },
  { value: "ease-in", label: "accélère (ease-in)" },
  { value: "linear", label: "constant (linear)" },
  { value: "spring", label: "ressort (spring)" },
];

export const ENTER_EFFECTS: { value: EnterEffect; label: string }[] = [
  { value: "fade", label: "fondu" },
  { value: "fadeUp", label: "fondu en montant" },
  { value: "slideUp", label: "arrive du bas" },
  { value: "scaleIn", label: "grandit" },
  { value: "slideLeft", label: "vient de la droite" },
  { value: "slideRight", label: "vient de la gauche" },
  { value: "dropIn", label: "tombe d'en haut" },
  { value: "flipIn", label: "bascule" },
  { value: "countUp", label: "le nombre défile depuis 0" },
];

/** Effets d'apparition permis : seul un texte a un nombre à faire défiler. */
export function enterEffects(type: string) {
  return ENTER_EFFECTS.filter((e) => e.value !== "countUp" || type === "text");
}

export const LOOP_EFFECTS: { value: LoopEffect; label: string }[] = [
  { value: "pulse", label: "pulse (chargement)" },
  { value: "float", label: "flotte doucement" },
];

export const MAX_MOTION_MS = 2000;
export const MAX_STAGGER_MS = 500;

/** `press` sur ce qu'on touche, `stagger` et `loop` sur les conteneurs. */
export function motionFields(type: string): readonly MotionField[] {
  if (type === "row" || type === "card") return ["enter", "press", "stagger", "loop"];
  if (type === "column" || type === "list") return ["enter", "stagger", "loop"];
  if (type === "button" || type === "image" || type === "icon") return ["enter", "press"];
  return ["enter"];
}

/** La boucle d'un élément : seuls les conteneurs en ont une. */
export function loopOf(el: Element) {
  return el.motion && "loop" in el.motion ? el.motion.loop : undefined;
}

export function motionRefs(tokens: Tokens): string[] {
  return Object.keys(tokens.motion ?? {}).map((k) => `motion.${k}`);
}

export function resolveMotion(tokens: Tokens, ref: string | undefined): { duration: number; easing: Easing } | undefined {
  const m = ref ? /^motion\.(.+)$/.exec(ref) : null;
  if (!m || !tokens.motion || !Object.hasOwn(tokens.motion, m[1])) return undefined;
  return tokens.motion[m[1]];
}

/** Courbe CSS de l'aperçu. Le ressort est approché par un léger dépassement. */
export function cssEasing(e: Easing): string {
  return e === "spring" ? "cubic-bezier(0.34, 1.56, 0.64, 1)" : e;
}

/** Ajoute les rythmes par défaut qui manquent, sans toucher aux autres. */
export function withDefaultMotion(tokens: Tokens): Tokens {
  return { ...tokens, motion: { ...DEFAULT_MOTION, ...(tokens.motion ?? {}) } };
}

/**
 * Un design 0.1 devient 0.2 : seul le numéro change (la 0.2 n'ajoute que des
 * champs facultatifs). Tout autre design est rendu tel quel.
 */
export function upgradeDesign(design: Design): Design {
  return (design.version as string) === "0.1" ? { ...design, version: SCHEMA_VERSION as Design["version"] } : design;
}
