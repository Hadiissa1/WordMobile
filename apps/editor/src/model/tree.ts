/**
 * Opérations sur l'arbre d'un écran. Toutes sont pures : elles renvoient
 * un nouvel arbre et ne modifient jamais celui reçu (annuler / rétablir
 * garde ainsi chaque état intact).
 */
import { isContainer, type Design, type Element } from "./types";

export type Patch = Record<string, unknown>;

/** Parcourt l'arbre en profondeur. */
export function walk(el: Element, visit: (el: Element, parent: Element | null, index: number) => void, parent: Element | null = null, index = 0): void {
  visit(el, parent, index);
  if (isContainer(el)) el.children.forEach((c, i) => walk(c, visit, el, i));
}

export function findById(root: Element, id: string): Element | null {
  let found: Element | null = null;
  walk(root, (el) => {
    if (!found && el.id === id) found = el;
  });
  return found;
}

/** Parent d'un élément et sa position parmi les enfants (null pour la racine). */
export function findParent(root: Element, id: string): { parent: Element & { children: Element[] }; index: number } | null {
  let out: { parent: Element & { children: Element[] }; index: number } | null = null;
  walk(root, (el, parent, index) => {
    if (!out && el.id === id && parent && isContainer(parent)) out = { parent, index };
  });
  return out;
}

export function allIds(root: Element): Set<string> {
  const ids = new Set<string>();
  walk(root, (el) => ids.add(el.id));
  return ids;
}

/** Un id libre dans l'écran, lisible : "text", "text-2", "text-3"... */
export function uniqueId(root: Element, base: string): string {
  const clean = base.replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "element";
  const ids = allIds(root);
  if (!ids.has(clean)) return clean;
  for (let i = 2; ; i++) if (!ids.has(`${clean}-${i}`)) return `${clean}-${i}`;
}

/** Remplace l'élément `id` par le résultat de `f`, en recopiant seulement le chemin qui y mène. */
export function mapById(root: Element, id: string, f: (el: Element) => Element): Element {
  if (root.id === id) return f(root);
  if (!isContainer(root)) return root;
  let changed = false;
  const children = root.children.map((c) => {
    const n = mapById(c, id, f);
    if (n !== c) changed = true;
    return n;
  });
  return changed ? { ...root, children } : root;
}

/**
 * Change des champs d'un élément. Une valeur `undefined` retire le champ
 * (le format refuse les champs vides) ; un style vide disparaît aussi.
 */
export function updateElement(root: Element, id: string, patch: Patch): Element {
  return mapById(root, id, (el) => {
    const next: Record<string, unknown> = { ...el };
    for (const [k, v] of Object.entries(patch)) {
      if (k === "type" || k === "children") continue;
      if (v === undefined) delete next[k];
      else next[k] = v;
    }
    return next as Element;
  });
}

export function updateStyle(root: Element, id: string, patch: Patch): Element {
  return mapById(root, id, (el) => {
    const style: Record<string, unknown> = { ...(el.style ?? {}) };
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined || v === "") delete style[k];
      else style[k] = v;
    }
    const next: Record<string, unknown> = { ...el, style };
    if (Object.keys(style).length === 0) delete next.style;
    return next as Element;
  });
}

/** Change l'id d'un élément. Refusé s'il est déjà pris ou mal formé. */
export function renameElement(root: Element, id: string, newId: string): Element | null {
  if (id === newId) return root;
  if (!/^[A-Za-z0-9_-]+$/.test(newId) || allIds(root).has(newId)) return null;
  return mapById(root, id, (el) => ({ ...el, id: newId }) as Element);
}

/** Insère `el` dans le conteneur `parentId`, à la position `index` (à la fin par défaut). */
export function insertElement(root: Element, parentId: string, el: Element, index?: number): Element {
  return mapById(root, parentId, (p) => {
    if (!isContainer(p)) return p;
    const children = [...p.children];
    children.splice(index ?? children.length, 0, el);
    return { ...p, children };
  });
}

/**
 * Zone de contenu d'un écran : le premier conteneur défilant posé
 * directement sous la racine (ex. « content »), sinon la racine.
 */
export function contentArea(root: Element): Element {
  if (!isContainer(root)) return root;
  return root.children.find((c) => isContainer(c) && c.scroll) ?? root;
}

/**
 * Où ajouter un nouvel élément quand on clique dans la palette : dans le
 * conteneur sélectionné, ou juste après l'élément sélectionné. Sans
 * sélection : une barre de titre va tout en haut de l'écran, une barre
 * d'onglets tout en bas, le reste à la fin de la zone de contenu.
 */
export function insertionPoint(root: Element, selectedId: string | null, type?: Element["type"]): { parentId: string; index?: number } {
  const sel = selectedId ? findById(root, selectedId) : null;
  if (!sel) {
    if (type === "header" && isContainer(root)) return { parentId: root.id, index: root.children[0]?.type === "header" ? 1 : 0 };
    if (type === "tabbar") return { parentId: root.id };
    return { parentId: contentArea(root).id };
  }
  if (isContainer(sel)) return { parentId: sel.id };
  const loc = findParent(root, sel.id);
  return loc ? { parentId: loc.parent.id, index: loc.index + 1 } : { parentId: root.id };
}

/** Retire un élément (la racine ne peut pas être retirée). */
export function removeElement(root: Element, id: string): Element {
  const loc = findParent(root, id);
  if (!loc) return root;
  return mapById(root, loc.parent.id, (p) => (isContainer(p) ? { ...p, children: p.children.filter((c) => c.id !== id) } : p));
}

/** Monte (-1) ou descend (+1) un élément parmi ses frères. */
export function moveElement(root: Element, id: string, delta: -1 | 1): Element {
  const loc = findParent(root, id);
  if (!loc) return root;
  const to = loc.index + delta;
  if (to < 0 || to >= loc.parent.children.length) return root;
  return mapById(root, loc.parent.id, (p) => {
    if (!isContainer(p)) return p;
    const children = [...p.children];
    const [moved] = children.splice(loc.index, 1);
    children.splice(to, 0, moved);
    return { ...p, children };
  });
}

/** Sort un élément de son conteneur : il se place juste après lui. */
export function outdentElement(root: Element, id: string): Element {
  const loc = findParent(root, id);
  if (!loc) return root;
  const grand = findParent(root, loc.parent.id);
  if (!grand) return root;
  const el = loc.parent.children[loc.index];
  return insertElement(removeElement(root, id), grand.parent.id, el, grand.index + 1);
}

/** Range un élément dans le conteneur qui le précède (à la fin de ses enfants). */
export function indentElement(root: Element, id: string): Element {
  const loc = findParent(root, id);
  if (!loc || loc.index === 0) return root;
  const prev = loc.parent.children[loc.index - 1];
  if (!isContainer(prev)) return root;
  const el = loc.parent.children[loc.index];
  return insertElement(removeElement(root, id), prev.id, el);
}

/** Copie profonde avec de nouveaux ids, placée juste après l'original. Les notes restent sur l'original. */
export function duplicateElement(root: Element, id: string): { root: Element; newId: string } | null {
  const loc = findParent(root, id);
  const el = findById(root, id);
  if (!loc || !el) return null;
  const taken = allIds(root);
  const fresh = (base: string) => {
    const stem = base.replace(/-\d+$/, "");
    for (let i = 2; ; i++) {
      const c = `${stem}-${i}`;
      if (!taken.has(c)) {
        taken.add(c);
        return c;
      }
    }
  };
  const clone = (e: Element): Element => {
    const copy = { ...e, id: fresh(e.id) } as Element;
    delete copy.notes;
    if (isContainer(copy)) copy.children = copy.children.map(clone);
    return copy;
  };
  const copy = clone(el);
  return { root: insertElement(root, loc.parent.id, copy, loc.index + 1), newId: copy.id };
}

/** Nombre d'éléments d'un arbre. */
export function countElements(root: Element): number {
  let n = 0;
  walk(root, () => n++);
  return n;
}

/**
 * Retrouve l'écran et l'élément désignés par un chemin du validateur
 * (`screens[1].root.children[4].style.bg`), pour surligner l'élément fautif.
 */
export function locateIssue(design: Design, path: string): { screen: number; elementId: string | null } | null {
  const m = /^screens\[(\d+)\](.*)$/.exec(path);
  if (!m) return null;
  const screen = Number(m[1]);
  const s = design.screens[screen];
  if (!s) return null;
  const rest = m[2];
  if (!rest.startsWith(".root")) return { screen, elementId: null };
  let el: Element = s.root;
  const re = /\.children\[(\d+)\]/y;
  let pos = ".root".length;
  for (;;) {
    re.lastIndex = pos;
    const c = re.exec(rest);
    if (!c || !isContainer(el)) break;
    const next: Element | undefined = el.children[Number(c[1])];
    if (!next) break;
    el = next;
    pos = re.lastIndex;
  }
  return { screen, elementId: el.id };
}

/** Vrai si `id` est `ancestorId` lui-même ou se trouve dans son sous-arbre. */
export function isInside(root: Element, ancestorId: string, id: string): boolean {
  const a = findById(root, ancestorId);
  return a ? findById(a, id) !== null : false;
}

/**
 * Déplace un élément vers `parentId`, à la position `index` comptée dans
 * l'arbre AVANT le déplacement. Refusé (arbre inchangé) si la cible est
 * l'élément lui-même ou l'un de ses descendants, ou si c'est la racine.
 */
export function moveElementTo(root: Element, id: string, parentId: string, index: number): Element {
  const loc = findParent(root, id);
  if (!loc || isInside(root, id, parentId)) return root;
  const target = findById(root, parentId);
  if (!target || !isContainer(target)) return root;
  let at = Math.max(0, Math.min(index, target.children.length));
  // Même parent : retirer l'élément décale ceux qui le suivent.
  if (loc.parent.id === parentId && loc.index < at) at -= 1;
  if (loc.parent.id === parentId && loc.index === at) return root;
  const el = loc.parent.children[loc.index];
  return insertElement(removeElement(root, id), parentId, el, at);
}

export type DropZone = "before" | "after" | "inside";

/** Où tombe un élément lâché sur `targetId` (avant, après, ou dedans pour un conteneur). */
export function dropPlacement(root: Element, targetId: string, zone: DropZone): { parentId: string; index: number } | null {
  const target = findById(root, targetId);
  if (!target) return null;
  if (zone === "inside" || target.id === root.id) {
    if (!isContainer(target)) return null;
    return { parentId: target.id, index: target.children.length };
  }
  const loc = findParent(root, targetId);
  if (!loc) return null;
  return { parentId: loc.parent.id, index: zone === "before" ? loc.index : loc.index + 1 };
}

/**
 * Choisit la zone de dépôt selon la position du pointeur dans l'élément
 * survolé. Un conteneur accepte dedans au centre, avant / après sur ses
 * bords (le quart de chaque côté) ; un élément simple : avant ou après
 * selon la moitié, dans le sens de son parent (ligne : gauche / droite).
 */
export function zoneAt(
  rect: { left: number; top: number; width: number; height: number },
  x: number,
  y: number,
  container: boolean,
  parentDir: "row" | "column" | null,
): DropZone {
  const horizontal = parentDir === "row";
  const size = horizontal ? rect.width : rect.height;
  if (!(size > 0)) return container ? "inside" : "after";
  const pos = ((horizontal ? x - rect.left : y - rect.top) / size);
  if (parentDir === null) return container ? "inside" : "after";
  if (container) {
    if (pos < 0.25) return "before";
    if (pos > 0.75) return "after";
    return "inside";
  }
  return pos < 0.5 ? "before" : "after";
}
