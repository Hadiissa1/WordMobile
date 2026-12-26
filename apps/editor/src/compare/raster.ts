/**
 * Images à comparer (étape 7) : le design affiché par l'éditeur, et la capture
 * de l'écran réel. Tout reste dans le navigateur.
 *
 * Le design est dessiné par le navigateur lui-même : une copie de l'aperçu,
 * avec ses styles calculés, est mise dans un SVG (`foreignObject`), puis
 * peinte sur un canevas.
 */
import type { Box, Raster, Rect } from "./diff";

/** Pixels par point : assez pour lire la couleur d'un texte fin. */
export const SCALE = 2;
/** Capture refusée au-delà (une page entière défilée n'est pas un écran). */
const MAX_RATIO = 3;

/** Message à montrer tel quel. */
export class RasterError extends Error {}

const STYLES = [
  "align-items", "align-self", "background-color", "border-bottom-color", "border-bottom-left-radius", "border-bottom-right-radius", "border-bottom-style",
  "border-bottom-width", "border-left-color", "border-left-style", "border-left-width", "border-right-color", "border-right-style", "border-right-width",
  "border-top-color", "border-top-left-radius", "border-top-right-radius", "border-top-style", "border-top-width", "box-shadow", "box-sizing", "color",
  "column-gap", "display", "flex-basis", "flex-direction", "flex-grow", "flex-shrink", "font-family", "font-size", "font-weight", "height",
  "justify-content", "letter-spacing", "line-height", "margin-bottom", "margin-left", "margin-right", "margin-top", "min-height", "min-width", "opacity",
  "overflow-wrap", "overflow-x", "overflow-y", "padding-bottom", "padding-left", "padding-right", "padding-top", "position", "row-gap", "text-align",
  "white-space", "width",
];

function inlineStyles(from: Element, to: Element) {
  const css = getComputedStyle(from);
  (to as HTMLElement).style.cssText = STYLES.map((p) => `${p}:${css.getPropertyValue(p)}`).join(";");
  for (const name of ["class", "title", "draggable"]) to.removeAttribute(name);
  // Une photo n'est pas comparée, et un SVG ne sait pas la charger.
  if (to instanceof HTMLImageElement) to.removeAttribute("src");
  // Les dessins des icônes gardent leurs attributs ; seule leur boîte est copiée.
  if (from instanceof SVGElement) return;
  Array.from(from.children).forEach((child, i) => inlineStyles(child, to.children[i]));
}

function canvas(width: number, height: number): CanvasRenderingContext2D {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new RasterError("Ce navigateur ne peut pas dessiner d'image.");
  return ctx;
}

/** Peint l'écran du design (un `ScreenView` affiché à sa taille réelle). */
export async function rasterizeDesign(screen: HTMLElement): Promise<Raster> {
  const { offsetWidth: w, offsetHeight: h } = screen;
  const copy = screen.cloneNode(true) as HTMLElement;
  inlineStyles(screen, copy);
  copy.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject width="${w}" height="${h}">${new XMLSerializer().serializeToString(copy)}</foreignObject></svg>`;
  const img = new Image();
  img.width = w;
  img.height = h;
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  try {
    await img.decode();
    const ctx = canvas(w * SCALE, h * SCALE);
    ctx.drawImage(img, 0, 0, w * SCALE, h * SCALE);
    return ctx.getImageData(0, 0, w * SCALE, h * SCALE);
  } catch {
    throw new RasterError("Ce navigateur ne permet pas de peindre le design pour le comparer. Essayez avec Chrome, Edge ou Firefox.");
  }
}

async function openImage(blob: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(blob);
  } catch {
    throw new RasterError("Image illisible : choisissez une capture d'écran PNG ou JPEG.");
  }
}

/** Les pixels d'une image, à sa taille. */
export async function decodeImage(blob: Blob): Promise<Raster> {
  const bmp = await openImage(blob);
  try {
    const ctx = canvas(bmp.width, bmp.height);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, bmp.width, bmp.height);
    ctx.drawImage(bmp, 0, 0);
    return ctx.getImageData(0, 0, bmp.width, bmp.height);
  } finally {
    bmp.close();
  }
}

/** Ouvre une capture et la ramène à la largeur du design. */
export async function rasterizeCapture(blob: Blob, width: number): Promise<Raster> {
  const bmp = await openImage(blob);
  try {
    if (bmp.height < bmp.width || bmp.height > bmp.width * MAX_RATIO) {
      throw new RasterError("Cette image n'a pas la forme d'un écran de téléphone en portrait.");
    }
    const w = width * SCALE;
    const h = Math.round((bmp.height * w) / bmp.width);
    const ctx = canvas(w, h);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bmp, 0, 0, w, h);
    return ctx.getImageData(0, 0, w, h);
  } finally {
    bmp.close();
  }
}

const CONTAINERS = new Set(["column", "row", "card", "list"]);
const SINGLE_INK = new Set(["text", "button", "icon"]);

function intersect(a: Rect, b: Rect): Rect {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  return { x, y, w: Math.max(0, Math.min(a.x + a.w, b.x + b.w) - x), h: Math.max(0, Math.min(a.y + a.h, b.y + b.h) - y) };
}

/** Photo du vrai projet, ou dessin que chaque techno rend à sa façon. */
const NOT_COMPARED = new Set(["image", "drawing", "scene", "chart", "diagram"]);

/** Position de chaque élément dans l'écran du design, en points. */
export function measure(screen: HTMLElement): Box[] {
  const origin = screen.getBoundingClientRect();
  const rect = (el: Element): Rect => {
    const r = el.getBoundingClientRect();
    return { x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height };
  };
  const out: Box[] = [];
  const walk = (el: Element, parent: string | null, clip: Rect) => {
    let inner = clip;
    let id = parent;
    if (el instanceof HTMLElement && el.dataset.wmId) {
      const type = el.dataset.wmType ?? "";
      const css = getComputedStyle(el);
      const full = rect(el);
      const seen = intersect(full, clip);
      id = el.dataset.wmId;
      // Coupé de plus de moitié par le défilement : traité comme hors écran.
      const cut = seen.w * seen.h < 0.5 * full.w * full.h;
      out.push({
        id,
        type,
        parent,
        ...(cut ? { ...full, y: -1e6 } : seen),
        container: CONTAINERS.has(type),
        hasBackground: !/^(transparent|rgba\(.*, 0\))$/.test(css.backgroundColor),
        singleInk: SINGLE_INK.has(type),
        text: type === "text",
        ignored: NOT_COMPARED.has(type),
      });
      if (css.overflowX !== "visible" || css.overflowY !== "visible") inner = intersect(clip, full);
    } else if (el instanceof HTMLElement && el.dataset.wmPart !== undefined && parent) {
      // Partie d'une barre (titre, icône, onglet) : jugée séparément.
      const seen = intersect(rect(el), clip);
      const owner = out.find((b) => b.id === parent)!;
      owner.container = true;
      out.push({ id: `${parent}#${out.length}`, type: "part", part: el.dataset.wmPart, parent, ...seen, container: false, hasBackground: false, singleInk: true, text: owner.type === "header" && el.dataset.wmIcon === undefined, ignored: false });
      return;
    }
    for (const child of el.children) walk(child, id, inner);
  };
  walk(screen, null, { x: 0, y: 0, w: origin.width, h: origin.height });
  return out;
}

/** La police est-elle installée sur cet ordinateur ? (mesure de texte) */
export function hasFont(family: string): boolean {
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return false;
  const width = (font: string) => {
    ctx.font = font;
    return ctx.measureText("Bonjour mmmwwwiii 0123").width;
  };
  const name = JSON.stringify(family);
  return ["monospace", "serif"].every((base) => width(`40px ${name}, ${base}`) !== width(`40px ${base}`));
}
