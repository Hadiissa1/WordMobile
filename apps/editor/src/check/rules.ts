/**
 * Les règles de vérification (étape 12) : à partir des mesures d'un écran, ce
 * qui se lit mal, ce qui déborde, ce qui est trop petit pour le doigt et ce
 * qu'un lecteur d'écran ne saurait pas dire.
 */
import { actionOf } from "../model/links";
import { resolveColor, resolveSize, type Theme } from "../model/tokens";
import { findById, walk } from "../model/tree";
import { isContainer, type Element, type Screen, type Tokens } from "../model/types";
import { contrast, darkColors, lightnessGap, missingDark, parseColor, partnerOf, readable, toHex } from "./color";
import type { Ink, Probe } from "./inspect";

/** Tailles vérifiées, du plus petit téléphone courant au plus grand (points). */
export const SIZES = [
  { id: "small", label: "Petit Android", width: 360, height: 640 },
  { id: "se", label: "iPhone SE", width: 375, height: 667 },
  { id: "iphone-15", label: "iPhone 15", width: 393, height: 852 },
  { id: "pixel-8", label: "Pixel 8", width: 412, height: 915 },
  { id: "max", label: "iPhone 16 Pro Max", width: 440, height: 956 },
] as const;
export type SizeId = (typeof SIZES)[number]["id"];

/** Agrandissement du texte réglé dans le téléphone. */
export const LARGE_TEXT = 1.3;
/** Côté minimal d'une zone à toucher (Apple ; Android demande 48, agrandi dans le code). */
export const TOUCH = 44;
const SMALL_TEXT = 11;

export interface Setup {
  size: SizeId;
  theme: Theme;
  large: boolean;
}

export type Fix =
  | { do: "color"; theme: Theme; token: string; from: string; to: string }
  | { do: "dark"; colors: Record<string, string> }
  | { do: "touch"; id: string }
  | { do: "scroll"; id: string }
  | { do: "fill"; id: string };

export type Kind = "contrast" | "cut" | "touch" | "reader" | "small" | "dark";

export interface Finding {
  key: string;
  kind: Kind;
  /** `bad` : à corriger. `hint` : à regarder. */
  level: "bad" | "hint";
  /** Éléments concernés ; vide pour un constat sur le thème. */
  ids: string[];
  text: string;
  /** Où le problème se voit ; absent : partout. */
  theme?: Theme;
  setups?: Setup[];
  fix?: Fix;
}

/** Thèmes à vérifier : celui que l'écran impose, sinon le clair, et le sombre s'il existe. */
export function themesOf(screen: Screen, tokens: Tokens): Theme[] {
  if (screen.theme) return [screen.theme];
  return tokens.dark ? ["light", "dark"] : ["light"];
}

/** Affichages à mesurer : la mise en page sur chaque taille, puis les couleurs de l'autre thème. */
export function setupsOf(screen: Screen, tokens: Tokens): Setup[] {
  const [theme, other] = themesOf(screen, tokens);
  const sizes: Setup[] = SIZES.map((s) => ({ size: s.id, theme, large: false }));
  const large: Setup[] = (["small", "iphone-15"] as const).map((size) => ({ size, theme, large: true }));
  return [...sizes, ...large, ...(other ? [{ size: "iphone-15" as const, theme: other, large: false }] : [])];
}

/** Tokens avec le texte agrandi, comme le fait le téléphone. */
export function enlarged(tokens: Tokens): Tokens {
  const variants = Object.fromEntries(Object.entries(tokens.font.variants).map(([n, v]) => [n, { ...v, size: v.size * LARGE_TEXT, ...(v.lineHeight ? { lineHeight: v.lineHeight * LARGE_TEXT } : {}) }]));
  return { ...tokens, font: { ...tokens.font, variants } };
}

const number = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 1 });
/** Arrondi vers le bas : 4,49 ne doit pas s'afficher « 4,5 pour 4,5 ». */
const ratioText = (n: number) => (Math.floor(n * 10) / 10).toLocaleString("fr-FR");

/** Grand texte au sens de WCAG : 24 px, ou 18,66 px en gras. */
function needed(ink: Ink): number {
  return ink.kind === "icon" || ink.size >= 24 || (ink.size >= 18.66 && ink.weight >= 700) ? 3 : 4.5;
}

/** Le token qui a cette valeur dans ce thème : un des `likely`, sinon le seul possible. */
function tokenFor(tokens: Tokens, theme: Theme, rgb: string | null, likely: (string | undefined)[]): string | null {
  const hex = rgb && toHex(parseColor(rgb)!);
  if (!hex) return null;
  const names = Object.keys(tokens.color).filter((n) => {
    const c = parseColor(resolveColor(tokens, `color.${n}`, theme)!)!;
    return c[3] === 1 && toHex(c) === hex;
  });
  return likely.find((n): n is string => !!n && names.includes(n)) ?? (names.length === 1 ? names[0] : null);
}

/** Les tokens d'un texte et de son fond, quand on peut les reconnaître. */
function tokensOf(tokens: Tokens, theme: Theme, ink: Ink, root: Element): { own: string | null; over: string | null } {
  const style = findById(root, ink.id)?.style;
  const named = (ref: string | undefined) => ref?.replace(/^color\./, "");
  const over = tokenFor(tokens, theme, ink.under, [named(style?.bg)]);
  // Une couleur écrite en dur dans l'élément ne suit pas le thème.
  if (style?.color?.startsWith("#")) return { own: null, over };
  // Blanc sur la couleur de marque : `onPrimary`, même si une surface est blanche aussi.
  const partner = Object.keys(tokens.color).find((n) => over !== null && partnerOf(n) === over);
  return { own: tokenFor(tokens, theme, ink.own, [named(style?.color), partner, "text"]), over };
}

/**
 * Le token à régler : celui du texte, ou celui du fond pour un texte posé sur
 * la couleur de marque. On garde ce qui laisse le moins de textes illisibles
 * sur l'écran, puis ce qui change le moins la couleur ; rien si cela ne ferait
 * que déplacer le problème.
 */
function colorFix(tokens: Tokens, theme: Theme, ink: Ink, min: number, inks: Ink[], root: Element): Fix | undefined {
  const known = inks.map((i) => ({ ink: i, ...tokensOf(tokens, theme, i, root) }));
  const unreadable = (token?: string, hex?: string) => {
    const color = hex ? parseColor(hex)! : null;
    return known.filter((k) => contrast(color && k.own === token ? color : k.ink.fg, color && k.over === token ? color : k.ink.bg) < needed(k.ink)).length;
  };
  const before = unreadable();
  const { own, over } = tokensOf(tokens, theme, ink, root);
  const [fg, bg] = [toHex(ink.fg), toHex(ink.bg)];
  const choices = [
    { token: own, from: fg, against: bg },
    { token: own !== null && partnerOf(own) !== null ? over : null, from: bg, against: fg },
  ].flatMap(({ token, from, against }) => {
    const to = token && readable(from, against, min);
    return token && to ? [{ token, from, to, left: unreadable(token, to), gap: lightnessGap(from, to) }] : [];
  });
  const best = choices.filter((c) => c.left < before).sort((a, b) => a.left - b.left || a.gap - b.gap)[0];
  return best && { do: "color", theme, token: best.token, from: best.from, to: best.to };
}

function contrastFindings(screen: Screen, tokens: Tokens, theme: Theme, probe: Probe): Finding[] {
  const groups = new Map<string, { ink: Ink; min: number; ratio: number; ids: Set<string> }>();
  for (const ink of probe.inks) {
    const min = needed(ink);
    const ratio = contrast(ink.fg, ink.bg);
    if (ratio >= min) continue;
    const key = [theme, toHex(ink.fg), toHex(ink.bg), min, ink.kind].join(" ");
    const g = groups.get(key) ?? { ink, min, ratio, ids: new Set<string>() };
    g.ids.add(ink.id);
    groups.set(key, g);
  }
  return [...groups].map(([key, { ink, min, ratio, ids }]) => ({
    key: `contrast ${key}`,
    kind: "contrast",
    level: "bad",
    ids: [...ids],
    theme,
    text: `${ink.kind === "icon" ? "Icône" : "Texte"} peu lisible en ${theme === "dark" ? "sombre" : "clair"} : contraste de ${ratioText(ratio)}, il en faut ${number(min)} (${toHex(ink.fg)} sur ${toHex(ink.bg)}).`,
    fix: colorFix(tokens, theme, ink, min, probe.inks, screen.root),
  }));
}

const isScroller = (el: Element | null, axis: "x" | "y") => !!el && isContainer(el) && !!el.scroll && (axis === "x") === (el.type === "row");

function cutFix(parent: Element, child: Element, axis: "x" | "y"): Fix | undefined {
  if (!isContainer(parent)) return undefined;
  if (axis === "x" && parent.type !== "row") return child.style?.width !== undefined && child.style.width !== "fill" ? { do: "fill", id: child.id } : undefined;
  if (axis === "y" && (parent.type === "row" || parent.type === "card")) return undefined;
  // Une barre de titre ou d'onglets ne doit pas partir avec le contenu.
  if (parent.children.some((c) => c.type === "header" || c.type === "tabbar")) return undefined;
  return { do: "scroll", id: parent.id };
}

/** Ce qui sort de son conteneur (le plus grand est l'écran) sans pouvoir défiler. */
function cuts(root: Element, probe: Probe): { key: string; id: string; what: "x" | "y" | "text"; fix?: Fix }[] {
  const byId = new Map(probe.boxes.map((b) => [b.id, b]));
  const worst = new Map<string, { id: string; over: number; axis: "x" | "y"; parent: Element }>();
  const out: ReturnType<typeof cuts> = [];
  for (const b of probe.boxes) {
    if (b.spills) out.push({ key: `text ${b.id}`, id: b.id, what: "text" });
    const parent = b.parent ? byId.get(b.parent) : undefined;
    if (!parent) continue;
    const parentEl = findById(root, parent.id);
    if (!parentEl) continue;
    for (const axis of ["x", "y"] as const) {
      const over = axis === "x" ? b.x + b.w - (parent.x + parent.w) : b.y + b.h - (parent.y + parent.h);
      if (over <= 1.5 || isScroller(parentEl, axis)) continue;
      // Un seul constat par conteneur : l'enfant qui dépasse le plus.
      const key = `${axis} ${parent.id}`;
      if (over > (worst.get(key)?.over ?? 0)) worst.set(key, { id: b.id, over, axis, parent: parentEl });
    }
  }
  for (const [key, w] of worst) out.push({ key, id: w.id, what: w.axis, fix: cutFix(w.parent, findById(root, w.id)!, w.axis) });
  return out;
}

function setupNames(setups: Setup[]): string {
  const label = (s: Setup) => SIZES.find((x) => x.id === s.size)!.label;
  const normal = setups.filter((s) => !s.large);
  if (!normal.length) return "avec le texte agrandi";
  if (normal.length === SIZES.length) return "sur toutes les tailles";
  return `sur ${normal.map(label).join(", ")}`;
}

function cutFindings(screen: Screen, probes: { setup: Setup; probe: Probe }[]): Finding[] {
  const found = new Map<string, { cut: ReturnType<typeof cuts>[number]; setups: Setup[]; ids: Set<string> }>();
  for (const { setup, probe } of probes)
    for (const cut of cuts(screen.root, probe)) {
      const f = found.get(cut.key) ?? { cut, setups: [], ids: new Set<string>() };
      f.setups.push(setup);
      f.ids.add(cut.id);
      found.set(cut.key, f);
    }
  return [...found].map(([key, { cut, setups, ids }]) => ({
    key: `cut ${key}`,
    kind: "cut",
    level: "bad",
    ids: [...ids],
    setups,
    text: `${cut.what === "text" ? "Texte trop grand pour sa place" : cut.what === "x" ? "Dépasse à droite de son conteneur" : "Dépasse en bas de son conteneur, sans pouvoir défiler"}, ${setupNames(setups)}.`,
    fix: cut.fix,
  }));
}

/** Côtés fixés trop courts dans le design. */
export function shortSides(el: Element, tokens: Tokens): ("width" | "height")[] {
  return (["width", "height"] as const).filter((side) => {
    const v = el.style?.[side];
    return v !== undefined && v !== "fill" && v !== "hug" && (resolveSize(tokens, v) ?? TOUCH) < TOUCH;
  });
}

/** Côté réglé dans le design : l'aperçu ne descend pas sous 44, le vrai bouton si. */
function touchSize(el: Element, tokens: Tokens, box: { w: number; h: number }): { w: number; h: number } {
  const set = (v: unknown, measured: number) => (v === undefined || v === "fill" || v === "hug" ? measured : Math.min(measured, resolveSize(tokens, v as string | number) ?? measured));
  return { w: set(el.style?.width, box.w), h: set(el.style?.height, box.h) };
}

function elementFindings(screen: Screen, tokens: Tokens, probe: Probe): Finding[] {
  const out: Finding[] = [];
  const boxes = new Map(probe.boxes.map((b) => [b.id, b]));
  const reader = (el: Element, text: string) => out.push({ key: `reader ${el.id}`, kind: "reader", level: "hint", ids: [el.id], text });
  walk(screen.root, (el) => {
    const box = boxes.get(el.id);
    const touched = el.type === "button" || el.type === "input" || !!actionOf(el);
    if (touched && box && box.w > 0 && box.h > 0) {
      const { w, h } = touchSize(el, tokens, box);
      // Une demi-unité de marge : les mesures du navigateur sont arrondies.
      if (Math.min(w, h) < TOUCH - 0.5) {
        const fixable = ((el.type === "button" || el.type === "input") && shortSides(el, tokens).length > 0) || (el.type === "icon" && typeof el.style?.padding !== "object");
        out.push({ key: `touch ${el.id}`, kind: "touch", level: "bad", ids: [el.id], text: `Trop petit pour le doigt : ${number(w)} × ${number(h)}, il faut au moins ${TOUCH} × ${TOUCH}.`, fix: fixable ? { do: "touch", id: el.id } : undefined });
      }
    }
    if ("alt" in el && !el.alt.trim()) reader(el, "Image sans description : un lecteur d'écran ne dira rien.");
    else if (el.type === "button" && !el.label.trim() && !el.role) reader(el, "Bouton sans texte ni rôle : un lecteur d'écran ne saura pas quoi dire.");
    else if (el.type === "icon" && actionOf(el) && !el.role) reader(el, "Icône qui se touche, sans rôle : dites à quoi elle sert (« ouvrir le panier »).");
    else if (el.type === "input" && !el.label && el.kind !== "search") reader(el, "Champ sans étiquette : l'exemple disparaît dès qu'on écrit.");
  });
  const small = new Map<number, Set<string>>();
  for (const ink of probe.inks) if (ink.kind === "text" && ink.size < SMALL_TEXT) small.set(ink.size, (small.get(ink.size) ?? new Set()).add(ink.id));
  for (const [size, ids] of small) out.push({ key: `small ${size}`, kind: "small", level: "hint", ids: [...ids], text: `Texte de ${number(size)} points : difficile à lire sous ${SMALL_TEXT}.` });
  return out;
}

/** Tout ce qui est à dire d'un écran. `probes` : une mesure par affichage de `setupsOf`. */
export function checkScreen(screen: Screen, tokens: Tokens, probes: { setup: Setup; probe: Probe }[]): Finding[] {
  const base = (theme: Theme) => probes.find((p) => p.setup.theme === theme && p.setup.size === "iphone-15" && !p.setup.large);
  const themes = themesOf(screen, tokens);
  const main = base(themes[0]);
  return [
    ...themes.flatMap((t) => {
      const p = base(t);
      return p ? contrastFindings(screen, tokens, t, p.probe) : [];
    }),
    ...cutFindings(screen, probes.filter((p) => p.setup.theme === themes[0])),
    ...(main ? elementFindings(screen, tokens, main.probe) : []),
  ];
}

/** Constats sur le thème, communs à tous les écrans. */
export function checkTheme(tokens: Tokens): Finding[] {
  const only = missingDark(tokens);
  if (tokens.dark && !only.length) return [];
  const colors = darkColors(tokens);
  const text = tokens.dark
    ? `${only.length > 1 ? "Ces couleurs restent les mêmes" : "Cette couleur reste la même"} en sombre, alors qu'${only.length > 1 ? "elles ne vont" : "elle ne va"} qu'au mode clair : ${only.join(", ")}.`
    : "Ce design n'a pas encore de couleurs sombres : seul le mode clair est vérifié.";
  return [{ key: "dark", kind: "dark", level: "hint", ids: [], text, ...(Object.keys(colors).length ? { fix: { do: "dark" as const, colors } } : {}) }];
}

/** Ce constat se voit-il dans cet affichage ? */
export function visibleIn(f: Finding, setup: Setup): boolean {
  if (f.theme && f.theme !== setup.theme) return false;
  return !f.setups || f.setups.some((s) => s.size === setup.size && s.large === setup.large);
}

