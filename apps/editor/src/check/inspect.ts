/**
 * Relève ce qu'il faut pour vérifier un écran (étape 12) : l'écran est affiché
 * hors de la vue par le même aperçu que l'éditeur, puis mesuré. Les couleurs et
 * les tailles par défaut d'un bouton ou d'un champ sont donc les vraies.
 */
import { mix, parseColor, type Rgb } from "./color";

/** Un texte ou une icône, avec sa couleur et celle qui est dessous. */
export interface Ink {
  id: string;
  kind: "text" | "icon";
  size: number;
  weight: number;
  /** Couleur écrite, avant les transparences ; `null` si une transparence la change. */
  own: string | null;
  under: string | null;
  fg: Rgb;
  bg: Rgb;
}

export interface Box {
  id: string;
  parent: string | null;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Texte plus grand que la boîte qui le contient. */
  spills: boolean;
}

export interface Probe {
  inks: Ink[];
  boxes: Box[];
}

/** Au-delà d'arrondis et d'un interligne serré. */
const SPILL = 6;

interface Look {
  color: string;
  background: string;
  opacity: number;
  size: number;
  weight: number;
}

/** Styles calculés, lus une seule fois par nœud : les textes d'un écran partagent leurs parents. */
function styleReader(): (node: HTMLElement) => Look {
  const known = new Map<HTMLElement, Look>();
  return (node) => {
    const old = known.get(node);
    if (old) return old;
    const css = getComputedStyle(node);
    const look = { color: css.color, background: css.backgroundColor, opacity: css.opacity === "" ? 1 : Number(css.opacity), size: parseFloat(css.fontSize) || 16, weight: Number(css.fontWeight) || 400 };
    known.set(node, look);
    return look;
  };
}

/** Couleurs vraiment affichées à cet endroit, fonds et opacités compris. */
function colorsAt(node: HTMLElement, screen: HTMLElement, read: (node: HTMLElement) => Look): Pick<Ink, "own" | "under" | "fg" | "bg"> | null {
  const chain: HTMLElement[] = [];
  for (let e: HTMLElement | null = node; e; e = e === screen ? null : e.parentElement) chain.unshift(e);
  let bg: Rgb = [255, 255, 255];
  let plain = true;
  const groups: { behind: Rgb; opacity: number }[] = [];
  for (const e of chain) {
    const { opacity, background } = read(e);
    if (opacity < 1) groups.push({ behind: bg, opacity });
    const c = parseColor(background);
    if (!c || c[3] === 0) continue;
    if (c[3] < 1) plain = false;
    else plain = true;
    bg = mix(bg, c, c[3]);
  }
  const ink = parseColor(read(node).color);
  if (!ink) return null;
  const hex = (v: readonly number[]) => `rgb(${v.slice(0, 3).map(Math.round).join(", ")})`;
  const own = ink[3] === 1 && !groups.length ? hex(ink) : null;
  const under = plain && !groups.length ? hex(bg) : null;
  let fg = mix(bg, ink, ink[3]);
  for (const g of groups.reverse()) {
    fg = mix(g.behind, fg, g.opacity);
    bg = mix(g.behind, bg, g.opacity);
  }
  return { own, under, fg, bg };
}

function idOf(node: Element): string | null {
  return node.closest<HTMLElement>("[data-wm-id]")?.dataset.wmId ?? null;
}

/** Lit un écran affiché à sa taille réelle (l'élément `.wm-screen`). */
export function inspect(screen: HTMLElement): Probe {
  const inks: Ink[] = [];
  const read = styleReader();
  const add = (node: HTMLElement, kind: Ink["kind"]) => {
    const id = idOf(node);
    const colors = id && colorsAt(node, screen, read);
    if (!id || !colors) return;
    const { size, weight } = read(node);
    inks.push({ id, kind, size, weight, ...colors });
  };

  const texts = document.createTreeWalker(screen, NodeFilter.SHOW_TEXT);
  const seen = new Set<HTMLElement>();
  while (texts.nextNode()) {
    const node = texts.currentNode.parentElement;
    // Un texte dessiné (SVG) est posé sur des formes : son fond n'est pas connu.
    if (!node || !texts.currentNode.nodeValue?.trim() || seen.has(node) || node.closest("svg, .wm-empty-container, .wm-image-ph, .wm-notes")) continue;
    seen.add(node);
    add(node, "text");
  }
  // Les autres icônes sont à côté d'un texte de la même couleur.
  for (const svg of screen.querySelectorAll('[data-wm-type="icon"] > svg, [data-wm-icon] > svg')) add(svg.parentElement!, "icon");

  const origin = screen.getBoundingClientRect();
  const boxes = [...screen.querySelectorAll<HTMLElement>("[data-wm-id]")].map((e): Box => {
    const r = e.getBoundingClientRect();
    const type = e.dataset.wmType;
    const holdsText = type === "text" || type === "button" || type === "header" || type === "input";
    return {
      id: e.dataset.wmId!,
      parent: e.parentElement ? idOf(e.parentElement) : null,
      x: r.left - origin.left,
      y: r.top - origin.top,
      w: r.width,
      h: r.height,
      spills: holdsText && (e.scrollWidth > e.clientWidth + 2 || e.scrollHeight > e.clientHeight + SPILL),
    };
  });
  return { inks, boxes };
}
