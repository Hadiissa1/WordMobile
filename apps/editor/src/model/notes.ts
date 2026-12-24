/**
 * Notes posées sur les éléments (étape 9), partie logique.
 *
 * Une note vit dans le design, sur son élément : elle le suit quand il
 * bouge, s'annule avec Ctrl+Z et part avec l'enregistrement. Claude Code
 * reçoit les notes à faire ; une note réglée (`done`) reste ici.
 */
import type { Note } from "@wordmobile/schema";
import { actionOf, hasAction, iconOf, type Action } from "./links";
import { findById, updateElement, walk } from "./tree";
import { isContainer, type Element } from "./types";

export type { Note };

/** Mêmes bornes que le validateur Rust (`MAX_NOTES`, `MAX_NOTE_CHARS`). */
export const MAX_NOTES = 20;
export const MAX_NOTE_CHARS = 1000;

export interface PlacedNote {
  el: Element;
  note: Note;
}

/** Toutes les notes d'un écran, dans l'ordre de l'arbre. */
export function screenNotes(root: Element): PlacedNote[] {
  const out: PlacedNote[] = [];
  walk(root, (el) => el.notes?.forEach((note) => out.push({ el, note })));
  return out;
}

export function openNotes(el: Element): Note[] {
  return (el.notes ?? []).filter((n) => !n.done);
}

/** Notes à faire sur tout un écran. */
export function countOpen(root: Element): number {
  let n = 0;
  walk(root, (el) => (n += openNotes(el).length));
  return n;
}

function setNotes(root: Element, id: string, notes: Note[]): Element {
  // Le format refuse une liste vide : le champ disparaît avec la dernière note.
  return updateElement(root, id, { notes: notes.length ? notes : undefined });
}

/** Ajoute une note. Arbre inchangé si elle est vide ou si l'élément en a déjà trop. */
export function addNote(root: Element, id: string, text: string): Element {
  const clean = text.trim();
  const el = findById(root, id);
  if (!el || !clean || (el.notes?.length ?? 0) >= MAX_NOTES) return root;
  return setNotes(root, id, [...(el.notes ?? []), { text: clean }]);
}

/** Remplace une note (retrouvée telle quelle sur son élément), ou la retire avec `null`. */
export function replaceNote(root: Element, id: string, note: Note, next: Note | null): Element {
  const notes = findById(root, id)?.notes;
  const at = notes?.indexOf(note) ?? -1;
  if (!notes || at < 0) return root;
  return setNotes(root, id, next ? notes.map((n, i) => (i === at ? next : n)) : notes.filter((_, i) => i !== at));
}

/**
 * `el` avec, sur chaque élément, les notes, les liens et les données qu'il a dans
 * `current` (et aucun autre) : l'IA ne voit ni les uns ni les autres.
 */
export function keepTeamFields(el: Element, current: Element): Element {
  const { notes: _n, action: _a, bind: _b, ...rest } = el as Element & { action?: Action; bind?: unknown };
  const now = findById(current, el.id);
  // Un élément remplacé par un type qui ne se touche pas perd son lien.
  const action = now && hasAction(el.type) ? actionOf(now) : undefined;
  // Un conteneur montre un jeu de données ; un texte ou une image, un champ.
  const bind = now && "bind" in now && isContainer(now) === isContainer(el) && (isContainer(el) || el.type === "text" || el.type === "image") ? now.bind : undefined;
  const next = { ...rest, ...(now?.notes ? { notes: now.notes } : {}), ...(action ? { action } : {}), ...(bind ? { bind } : {}) } as Element;
  if (next.type === "tabbar") {
    const tabs = now?.type === "tabbar" ? now.tabs : [];
    next.tabs = next.tabs.map(({ action: _, ...t }, i) => {
      const same = tabs[i]?.label === t.label ? tabs[i] : tabs.find((x) => x.label === t.label);
      return same?.action ? { ...t, action: same.action } : t;
    });
  }
  if (next.type === "header" && next.actions) {
    const icons = now?.type === "header" ? (now.actions ?? []) : [];
    next.actions = next.actions.map((a, i) => {
      const name = iconOf(a);
      return (icons[i] !== undefined && iconOf(icons[i]) === name ? icons[i] : icons.find((x) => iconOf(x) === name)) ?? name;
    });
  }
  if (isContainer(next)) next.children = next.children.map((c) => keepTeamFields(c, current));
  return next;
}
