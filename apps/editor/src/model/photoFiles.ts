/**
 * Les photos de la personne, dans le dossier « photos » de son projet (docs/56).
 *
 * Le design ne garde que leur chemin (`photos/pizza.jpg`), le même partout :
 * dans l'éditeur, en ligne et dans l'application créée. Tout est pur ici ;
 * les images elles-mêmes sont dans `photos/folder.ts`.
 */
import { CATALOG, makeElement } from "./catalog";
import { findById, insertElement, updateElement } from "./tree";
import { isContainer, type Design, type Element, type Screen, type Tokens } from "./types";
import { fitTo, placeIn, placeIndex, type Box, type Place } from "./zone";

const FOLDER = "photos/";
/** Un nom sûr dans un chemin, une adresse et du code, pour les quatre langages. */
const NAME = /^[a-z0-9][a-z0-9-]{0,47}\.(jpg|png)$/;

export const photoSrc = (name: string) => `${FOLDER}${name}`;

/** Le nom de la photo que désigne `src` ; rien pour une adresse ou un chemin d'ailleurs. */
export function photoName(src: string | undefined): string | null {
  const name = src?.startsWith(FOLDER) ? src.slice(FOLDER.length) : "";
  return NAME.test(name) ? name : null;
}

/** « Pizza Été 2.JPG » → `pizza-ete-2`. */
export function plainName(text: string): string {
  const plain = text
    .replace(/\.[a-z0-9]{2,5}$/i, "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 40)
    .replace(/^-+|-+$/g, "");
  return plain || "photo";
}

/** Un nom libre dans le dossier : deux photos ne se remplacent jamais sans le dire. */
export function freeName(text: string, kind: "jpg" | "png", taken: ReadonlySet<string>): string {
  const base = plainName(text);
  let name = `${base}.${kind}`;
  for (let n = 2; taken.has(name); n++) name = `${base}-${n}.${kind}`;
  return name;
}

/** `IMG_2041`, `DSC0012` : le nom donné par un appareil ne décrit rien. */
const CAMERA = /^(img|image|dsc|dscn|dscf|pxl|photo|screenshot|capture|whatsapp|signal|received|fb)?[-\d]*$|\d{6}/;

/** Description de départ, lue par les lecteurs d'écran ; la personne peut la changer. */
export function altOf(name: string): string {
  const words = name.replace(/\.\w+$/, "");
  if (CAMERA.test(words)) return "Photo";
  const text = words.replace(/-/g, " ");
  return text[0].toUpperCase() + text.slice(1);
}

function each(design: Design, visit: (el: Element, screen: Screen) => void) {
  const walk = (el: Element, screen: Screen) => {
    visit(el, screen);
    if (isContainer(el)) el.children.forEach((c) => walk(c, screen));
  };
  design.screens.forEach((s) => walk(s.root, s));
}

/** Les photos posées, et sur combien d'images. */
export function placedPhotos(design: Design): Map<string, number> {
  const out = new Map<string, number>();
  each(design, (el) => {
    const name = el.type === "image" ? photoName(el.src) : null;
    if (name) out.set(name, (out.get(name) ?? 0) + 1);
  });
  return out;
}

/** Change le nom d'une photo partout où elle est posée ; `null` : elle est retirée. */
export function renamePhoto(design: Design, from: string, to: string | null): Design {
  const old = photoSrc(from);
  const swap = (el: Element): Element => {
    if (el.type === "image" && el.src === old) {
      const { src: _, ...rest } = el;
      return to ? { ...el, src: photoSrc(to) } : (rest as Element);
    }
    if (!isContainer(el)) return el;
    const children = el.children.map(swap);
    return children.some((c, i) => c !== el.children[i]) ? ({ ...el, children } as Element) : el;
  };
  const screens = design.screens.map((s) => {
    const root = swap(s.root);
    return root === s.root ? s : { ...s, root };
  });
  return screens.some((s, i) => s !== design.screens[i]) ? { ...design, screens } : design;
}

/** Ce que désigne un point du téléphone : une image à remplacer, ou une place entre deux éléments. */
export type PhotoTarget = { kind: "replace"; id: string } | { kind: "place"; place: Place };

/** Près du bord d'un élément, on vise l'espace à côté de lui. */
const EDGE = 10;

export function photoTarget(root: Element, boxes: readonly Box[], x: number, y: number): PhotoTarget | null {
  const holds = ({ rect: r }: Box, by = 0) => x >= r.left + by && x <= r.left + r.width - by && y >= r.top + by && y <= r.top + r.height - by;
  const at = boxes.filter((b) => holds(b)).at(-1) ?? boxes[0];
  if (!at) return null;
  // Un petit élément n'a pas de bord : le toucher suffit.
  const inside = Math.min(at.rect.width, at.rect.height) < EDGE * 5 || holds(at, EDGE);
  if (inside && findById(root, at.id)?.type === "image") return { kind: "replace", id: at.id };
  const parentId = at.container && (inside || at.parent === null) ? at.id : at.parent;
  return parentId === null ? null : { kind: "place", place: placeIn(boxes, parentId, x, y) };
}

const limit = (v: number, min: number, max: number) => Math.round(Math.min(max, Math.max(min, v)));

/** Pose une photo : dans une image déjà là, ou dans une nouvelle, à la forme de la photo. `null` : la place n'existe plus. */
export function placePhoto(root: Element, tokens: Tokens, photo: { name: string; width: number; height: number }, target: PhotoTarget, room = 350): { root: Element; id: string } | null {
  const src = photoSrc(photo.name);
  if (target.kind === "replace") return findById(root, target.id)?.type === "image" ? { root: updateElement(root, target.id, { src }), id: target.id } : null;
  const { place } = target;
  const index = placeIndex(root, place);
  const parent = findById(root, place.parentId);
  if (index === null || !parent) return null;
  const made = makeElement(CATALOG.find((e) => e.key === "image")!, root, tokens);
  const shape = photo.height / photo.width;
  const row = parent.type === "row";
  const width = 120;
  const style = { ...made.style, ...(row ? { width, height: limit(width * shape, 80, 200) } : { height: limit(room * shape, 120, 320) }) };
  const el = fitTo({ ...made, src, alt: altOf(photo.name), style } as Element, place);
  return { root: insertElement(root, place.parentId, el, index), id: el.id };
}
