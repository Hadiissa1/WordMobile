/**
 * Réunir deux versions d'un même design (docs/57) : ce que la personne a
 * changé ici, et ce que Claude, ChatGPT ou une autre fenêtre a enregistré en
 * ligne, à partir de la même version de départ.
 *
 * Un même détail changé des deux côtés ne se devine pas : `null`, et la
 * personne choisit.
 */
import { same } from "./history";
import type { Design } from "./types";

class Clash extends Error {}

type Thing = Record<string, unknown>;
const isThing = (v: unknown): v is Thing => !!v && typeof v === "object" && !Array.isArray(v);
/** Écrans, éléments, notes : chacun se suit par son id. */
const haveIds = (v: unknown): v is (Thing & { id: string })[] => Array.isArray(v) && v.every((x) => isThing(x) && typeof x.id === "string") && new Set(v.map((x) => x.id)).size === v.length;

function lists(base: (Thing & { id: string })[], mine: typeof base, theirs: typeof base): typeof base {
  const pick = (list: typeof base, id: string) => list.find((x) => x.id === id);
  const kept = new Map<string, Thing & { id: string }>();
  for (const { id } of [...theirs, ...mine]) {
    if (kept.has(id)) continue;
    const item = merge(pick(base, id), pick(mine, id), pick(theirs, id));
    if (item !== undefined) kept.set(id, item as Thing & { id: string });
  }
  // L'ordre des éléments présents partout : au plus un côté l'a changé.
  const order = (list: typeof base) => list.map((x) => x.id).filter((id) => pick(base, id) && pick(mine, id) && pick(theirs, id));
  const moved = !same(order(base), order(mine));
  if (moved && !same(order(base), order(theirs)) && !same(order(mine), order(theirs))) throw new Clash();
  const [lead, other] = moved ? [mine, theirs] : [theirs, mine];
  const ids = lead.map((x) => x.id).filter((id) => kept.has(id));
  // Ce que l'autre côté a ajouté se range après son voisin de là-bas.
  other.forEach(({ id }, i) => {
    if (!kept.has(id) || ids.includes(id)) return;
    const before = other.slice(0, i).reverse().find((x) => ids.includes(x.id));
    ids.splice(before ? ids.indexOf(before.id) + 1 : 0, 0, id);
  });
  return ids.map((id) => kept.get(id)!);
}

function merge(base: unknown, mine: unknown, theirs: unknown): unknown {
  if (same(mine, theirs) || same(base, theirs)) return mine;
  if (same(base, mine)) return theirs;
  if (isThing(base) && isThing(mine) && isThing(theirs)) {
    const out: Thing = {};
    for (const key of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
      const value = merge(base[key], mine[key], theirs[key]);
      if (value !== undefined) out[key] = value;
    }
    return out;
  }
  if (haveIds(base) && haveIds(mine) && haveIds(theirs)) return lists(base, mine, theirs);
  throw new Clash();
}

/** Les deux séries de changements ensemble, ou `null` si elles se contredisent. */
export function mergeDesigns(base: Design, mine: Design, theirs: Design): Design | null {
  try {
    return merge(base, mine, theirs) as Design;
  } catch (e) {
    if (e instanceof Clash) return null;
    throw e;
  }
}

/** Dit ce qu'un nouvel enregistrement a changé : des pages, sinon le projet. */
export function whatChanged(before: Design, after: Design): string {
  const pages = after.screens.filter((s) => !same(s, before.screens.find((b) => b.id === s.id))).map((s) => `« ${s.name} »`);
  if (!pages.length) return "votre projet";
  return pages.length > 3 ? `${pages.length} pages` : pages.join(", ");
}
