/**
 * Notes posées sur les éléments (étape 9), partie logique.
 *
 * Une note vit dans le design, sur son élément : elle le suit quand il
 * bouge, s'annule avec Ctrl+Z et part avec l'enregistrement. Claude Code
 * reçoit les notes à faire ; une note réglée (`done`) reste ici.
 */
import type { Note } from "@wordmobile/schema";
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

/** `el` avec, sur chaque élément, les notes qu'il a dans `current` (et aucune autre). */
export function keepNotes(el: Element, current: Element): Element {
  const { notes: _, ...rest } = el;
  const notes = findById(current, el.id)?.notes;
  const next = { ...rest, ...(notes ? { notes } : {}) } as Element;
  if (isContainer(next)) next.children = next.children.map((c) => keepNotes(c, current));
  return next;
}
