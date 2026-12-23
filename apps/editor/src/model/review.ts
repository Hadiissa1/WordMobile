/**
 * Relire les changements de l'IA (étape 13), partie logique.
 *
 * Une proposition ne touche pas le design : elle attend à côté, sous la
 * forme de deux arbres. `before` est l'écran au moment de la demande,
 * `after` l'écran proposé. Leur différence est la liste des changements.
 *
 * - **Accepter** un changement le recopie dans le design *et* dans `before`.
 * - **Refuser** un changement remet dans `after` ce qu'il y avait avant.
 *
 * Dans les deux cas l'écart se réduit ; quand il est nul, la relecture est
 * finie. Le design peut être modifié à la main entre-temps : ces
 * modifications ne sont jamais prises pour des changements de l'IA.
 *
 * Les deux gestes sont la même opération, [`take`] : « que `x` suive `y` sur
 * ce point ». Elle emporte ce dont le changement dépend (ajouter un texte
 * dans une carte proposée ajoute la carte).
 */
import type { AiChange, AiProposal } from "../api/client";
import { addTokens, applyProposal, teamFields } from "./ai";
import { fieldText, flatFields, same, stable, type ChangeKind } from "./history";
import { keepTeamFields } from "./notes";
import { allIds, countElements, findById, findParent, insertElement, isInside, mapById, removeElement, walk } from "./tree";
import { uuid } from "./uuid";
import { isContainer, type Design, type Element, type Tokens } from "./types";

export interface Review {
  /** Nomme la proposition dans la mémoire du style (étape 15). */
  id: string;
  screenId: string;
  before: Element;
  after: Element;
  /** Tokens proposés : ajoutés au design seulement si un changement accepté s'en sert. */
  tokens: AiProposal["tokens"];
  /** Les raisons données par l'IA. */
  why: AiChange[];
}

/** Un changement qu'on accepte ou refuse d'un bloc. */
export type Unit = { on: "element" | "move" | "type"; id: string } | { on: "field"; id: string; field: string };

/** Les changements d'un même élément. */
export interface ReviewItem {
  id: string;
  type: Element["type"];
  kind: ChangeKind;
  units: { unit: Unit; text: string }[];
  why: string[];
}

/** Champs qui n'ont de sens qu'ensemble (une cellule par colonne, un onglet actif qui existe...). */
const TOGETHER: Record<string, string> = { active: "tabs", rows: "columns", links: "nodes", view: "shapes" };
/** Notes, liens et données appartiennent à la personne : l'IA ne les voit pas. */
const TEAM = new Set(["type", "notes", "action", "bind"]);

const groupOf = (field: string) => TOGETHER[field] ?? field;

function changedFields(a: Element, b: Element): string[] {
  const [x, y] = [flatFields(a), flatFields(b)];
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].filter((k) => !TEAM.has(k) && !same(x[k], y[k]));
}

/**
 * Les frères communs aux deux arbres qui sont restés dans l'ordre. Deux choix
 * se valent parfois (« a, b » devenu « b, a ») : le même est fait dans les
 * deux sens, pour qu'accepter et refuser parlent du même élément.
 */
function inOrder(x: Element, y: Element): Set<string> {
  if (!isContainer(x) || !isContainer(y)) return new Set();
  const [was, now] = [x.children.map((c) => c.id), y.children.map((c) => c.id)];
  const common = new Set(was.filter((c) => now.includes(c)));
  const [p, q] = [was, now].map((ids) => ids.filter((c) => common.has(c)));
  return p.join(" ") < q.join(" ") ? stable(p, q) : stable(q, p);
}

/** Tout ce qui sépare `a` de `b`. */
export function unitsOf(a: Element, b: Element): Unit[] {
  const [before, after] = [allIds(a), allIds(b)];
  const out: Unit[] = [];
  walk(b, (el, parent) => {
    const old = findById(a, el.id);
    if (!old) {
      // Le contenu d'un ajout vient avec lui.
      if (parent && before.has(parent.id)) out.push({ on: "element", id: el.id });
      return;
    }
    if (old.type !== el.type) out.push({ on: "type", id: el.id });
    else for (const field of new Set(changedFields(old, el).map(groupOf))) out.push({ on: "field", id: el.id, field });
    if (!parent) return;
    const from = findParent(a, el.id)?.parent;
    if (from && (from.id !== parent.id || !inOrder(from, parent).has(el.id))) out.push({ on: "move", id: el.id });
  });
  walk(a, (el, parent) => {
    if (!after.has(el.id) && parent && after.has(parent.id)) out.push({ on: "element", id: el.id });
  });
  return out;
}

/* ---------- take : faire suivre `y` à `x`, sur un seul point ---------- */

/** `known` : ids que `x` a (ou avait, avant que la personne ne les supprime) ; on ne les recrée pas. */
type Known = ReadonlySet<string>;

/** La place de `id` dans son conteneur de `y`, traduite dans le même conteneur de `x`. */
function slot(x: Element, y: Element, id: string): { parentId: string; index: number } | null {
  const to = findParent(y, id);
  const parent = to && findById(x, to.parent.id);
  if (!to || !parent || !isContainer(parent)) return null;
  const keep = inOrder(parent, to.parent);
  for (let i = to.index - 1; i >= 0; i--) {
    const prev = to.parent.children[i].id;
    if (prev !== id && keep.has(prev)) return { parentId: parent.id, index: parent.children.findIndex((c) => c.id === prev) + 1 };
  }
  return { parentId: parent.id, index: 0 };
}

/** S'assure que le conteneur qui reçoit `id` dans `y` existe dans `x`, et en est un. */
function withParent(x: Element, y: Element, id: string, known: Known): Element {
  const parent = findParent(y, id)?.parent;
  if (!parent) return x;
  const next = findById(x, parent.id) ? x : add(x, y, parent.id, known);
  const here = findById(next, parent.id);
  return here && !isContainer(here) ? retype(next, y, parent.id, known) : next;
}

function add(x: Element, y: Element, id: string, known: Known): Element {
  const el = findById(y, id);
  if (!el || known.has(id) || findById(x, id)) return x;
  const base = withParent(x, y, id, known);
  // Le conteneur ajouté a pu l'apporter.
  if (findById(base, id)) return base;
  const at = slot(base, y, id);
  if (!at) return x;
  // Ce qui existe déjà ailleurs dans l'écran n'est pas copié : c'est un déplacement, à part.
  const have = allIds(base);
  const fresh = (e: Element): Element => (isContainer(e) ? { ...e, children: e.children.filter((c) => !have.has(c.id) && !known.has(c.id)).map(fresh) } : e);
  return insertElement(base, at.parentId, fresh(el), at.index);
}

function move(x: Element, y: Element, id: string, known: Known): Element {
  const to = findParent(y, id);
  if (!to || !findParent(x, id)) return x;
  let next = withParent(x, y, id, known);
  if (!findById(next, to.parent.id)) return x;
  // Le nouveau conteneur est encore dans l'élément : il en sort d'abord.
  if (isInside(next, id, to.parent.id)) {
    const chain: string[] = [];
    for (let up: string | undefined = to.parent.id; up; up = findParent(y, up)?.parent.id) chain.unshift(up);
    for (const up of chain) if (up !== id && isInside(next, id, up)) next = move(next, y, up, known);
    if (isInside(next, id, to.parent.id)) return x;
  }
  const from = findParent(next, id)!;
  if (from.parent.id === to.parent.id && inOrder(from.parent, to.parent).has(id)) return next;
  const el = findById(next, id)!;
  const without = removeElement(next, id);
  const at = slot(without, y, id);
  return at ? insertElement(without, at.parentId, el, at.index) : x;
}

/** Sort de `el` ce que `y` garde ailleurs. */
function rescue(x: Element, y: Element, id: string, known: Known): Element {
  let next = x;
  const el = findById(x, id);
  if (el) walk(el, (d) => (next = d.id !== id && findById(y, d.id) && isInside(next, id, d.id) ? move(next, y, d.id, known) : next));
  return next;
}

function remove(x: Element, y: Element, id: string, known: Known): Element {
  if (!findParent(x, id)) return x;
  return removeElement(rescue(x, y, id, known), id);
}

/** Change le type d'un élément, donc tous ses champs. */
function retype(x: Element, y: Element, id: string, known: Known): Element {
  const [was, now] = [findById(x, id), findById(y, id)];
  if (!was || !now || was.type === now.type) return x;
  const base = isContainer(was) && !isContainer(now) ? rescue(x, y, id, known) : x;
  return mapById(base, id, (el) => (isContainer(now) ? { ...now, children: isContainer(el) ? el.children : [] } : now));
}

function setField(x: Element, y: Element, id: string, field: string, known: Known): Element {
  const [was, now] = [findById(x, id), findById(y, id)];
  if (!was || !now) return x;
  if (was.type !== now.type) return retype(x, y, id, known);
  const fields = changedFields(was, now).filter((f) => groupOf(f) === field);
  if (!fields.length) return x;
  const from = flatFields(now);
  return mapById(x, id, (el) => {
    const next: Record<string, unknown> = { ...el };
    const style: Record<string, unknown> = { ...el.style };
    for (const f of fields) {
      const [target, key] = f.startsWith("style.") ? [style, f.slice(6)] : [next, f];
      if (from[f] === undefined) delete target[key];
      else target[key] = from[f];
    }
    if (Object.keys(style).length) next.style = style;
    else delete next.style;
    return next as unknown as Element;
  });
}

/** `x` suit `y` sur un changement, et sur ce dont il dépend. Le même arbre revient s'il n'y a rien à faire. */
export function take(x: Element, y: Element, unit: Unit, known: Known = allIds(x)): Element {
  switch (unit.on) {
    case "element":
      return findById(y, unit.id) ? add(x, y, unit.id, known) : remove(x, y, unit.id, known);
    case "move":
      return move(x, y, unit.id, known);
    case "type":
      return retype(x, y, unit.id, known);
    case "field":
      return setField(x, y, unit.id, unit.field, known);
  }
}

/* ---------- Relecture ---------- */

/** Prépare la relecture d'une proposition (restyle ou modification). `null` : elle ne change rien. */
export function startReview(design: Design, p: AiProposal): { ok: true; review: Review | null; screen: number } | { ok: false; reason: string } {
  const r = applyProposal(design, p);
  if (!r.ok) return r;
  const review: Review = { id: uuid(), screenId: design.screens[r.screen].id, before: design.screens[r.screen].root, after: r.design.screens[r.screen].root, tokens: p.tokens ?? {}, why: p.changes ?? [] };
  return { ok: true, review: unitsOf(review.before, review.after).length ? review : null, screen: r.screen };
}

/** Un ajout proposé peut porter l'id d'un élément créé à la main depuis : il en prend un autre. */
function settle(r: Review, root: Element): Review {
  const [mine, before, after] = [allIds(root), allIds(r.before), allIds(r.after)];
  const clash = [...after].filter((id) => mine.has(id) && !before.has(id));
  if (!clash.length) return r;
  const names = new Map<string, string>();
  for (const id of clash) {
    let n = 2;
    while ([mine, before, after].some((ids) => ids.has(`${id}-${n}`))) n++;
    after.add(`${id}-${n}`);
    names.set(id, `${id}-${n}`);
  }
  const rename = (el: Element): Element => {
    const next = { ...el, id: names.get(el.id) ?? el.id } as Element;
    return isContainer(next) ? { ...next, children: next.children.map(rename) } : next;
  };
  return { ...r, after: rename(r.after), why: r.why.map((w) => (w.id && names.has(w.id) ? { ...w, id: names.get(w.id) } : w)) };
}

function describe(unit: Unit, root: Element, after: Element): string {
  const [was, now] = [findById(root, unit.id), findById(after, unit.id)];
  const el = (now ?? was)!;
  const inside = countElements(el) > 1 ? " avec son contenu" : "";
  switch (unit.on) {
    case "element": {
      if (now) return `ajouté dans ${findParent(after, unit.id)?.parent.id}${inside}`;
      const lost = teamFields(el);
      return `retiré${inside}${lost ? `, ${lost > 1 ? `${lost} notes, liens ou données compris` : "avec sa note, son lien ou sa donnée"}` : ""}`;
    }
    case "move": {
      const [from, to] = [findParent(root, unit.id)?.parent.id, findParent(after, unit.id)?.parent.id];
      return from === to ? `changé de place dans ${to}` : `déplacé de ${from} vers ${to}`;
    }
    case "type":
      return fieldText("type", was?.type, now?.type);
    case "field": {
      const [x, y] = [flatFields(was!), flatFields(now!)];
      return changedFields(was!, now!)
        .filter((f) => groupOf(f) === unit.field)
        .map((f) => fieldText(f, x[f], y[f]))
        .join(" ; ");
    }
  }
}

/** Les changements encore à relire, par élément, dans l'ordre de l'écran. */
export function reviewItems(review: Review, root: Element): ReviewItem[] {
  const r = settle(review, root);
  const known = allIds(r.before);
  // Ce que la personne a déjà fait elle-même, ou rendu impossible, n'est plus à relire.
  const units = unitsOf(r.before, r.after).filter((u) => take(root, r.after, u, known) !== root);
  const items = new Map<string, ReviewItem>();
  for (const unit of units) {
    const now = findById(r.after, unit.id);
    const el = (now ?? findById(root, unit.id))!;
    const item = items.get(unit.id) ?? { id: unit.id, type: el.type, kind: "changed", units: [], why: r.why.filter((w) => w.id === unit.id).map((w) => w.why) };
    item.units.push({ unit, text: describe(unit, root, r.after) });
    item.kind = unit.on === "element" ? (now ? "added" : "removed") : item.units.every((u) => u.unit.on === "move") ? "moved" : "changed";
    items.set(unit.id, item);
  }
  const order = [...allIds(markup(root, r.after, [...items.values()]).root)];
  return [...items.values()].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
}

export const countUnits = (items: ReviewItem[]) => items.reduce((n, i) => n + i.units.length, 0);

/** Les tokens du design, avec ceux de la proposition dont l'écran se sert. */
function tokensWith(tokens: Tokens, added: AiProposal["tokens"], root: Element): Tokens {
  const text = JSON.stringify(root);
  const used = <T>(group: string, all: Record<string, T> | undefined, have: Record<string, unknown> | undefined) => {
    const kept = Object.entries(all ?? {}).filter(([k]) => !Object.hasOwn(have ?? {}, k) && text.includes(`"${group}.${k}"`));
    return kept.length ? (Object.fromEntries(kept) as Record<string, T>) : undefined;
  };
  const color = used("color", added.color, tokens.color);
  const radius = used("radius", added.radius, tokens.radius);
  const motion = used("motion", added.motion, tokens.motion);
  const variants = used("font", added.font?.variants, tokens.font.variants);
  const dark = used("color", added.dark?.color, tokens.dark?.color);
  if (!color && !radius && !motion && !variants && !dark) return tokens;
  return addTokens(tokens, { color, radius, motion, font: variants && { variants }, dark: dark && { color: dark } });
}

/** Accepte ou refuse des changements. `reviews` : ce qui reste à relire, tous écrans confondus. */
export function decide(design: Design, reviews: Review[], review: Review, units: Unit[] | "all", accept: boolean): { design: Design; reviews: Review[] } {
  const at = design.screens.findIndex((s) => s.id === review.screenId);
  const others = reviews.filter((r) => r !== review);
  if (at < 0) return { design, reviews: others };
  const now = design.screens[at].root;
  if (units === "all" && !accept) return { design, reviews: others };

  let r = settle(review, now);
  let root = now;
  const follow = (list: Unit[]) => {
    for (const u of list) {
      if (accept) {
        root = take(root, r.after, u, allIds(r.before));
        r = { ...r, before: take(r.before, r.after, u) };
      } else r = { ...r, after: take(r.after, r.before, u) };
    }
  };
  if (units === "all") {
    // Chaque tour réduit l'écart ; il en faut rarement plus d'un.
    for (let left = unitsOf(r.before, r.after), turn = 0; left.length && turn < 50; left = unitsOf(r.before, r.after), turn++) follow(left);
  } else follow(units);

  let next = design;
  if (root !== now) {
    // Une note ou un lien posé pendant la relecture reste.
    root = keepTeamFields(root, now);
    next = { ...design, tokens: tokensWith(design.tokens, r.tokens, root), screens: design.screens.map((s, i) => (i === at ? { ...s, root } : s)) };
  }
  const done = units === "all" || !reviewItems(r, root).length;
  return { design: next, reviews: done ? others : reviews.map((x) => (x === review ? r : x)) };
}

/* ---------- Affichage ---------- */

/** Suffixe de l'ancien texte barré, affiché devant le nouveau. Interdit dans un id : aucun conflit possible. */
const OLD = "~";

export interface Markup {
  root: Element;
  tokens: Tokens;
  marks: ReadonlyMap<string, ChangeKind>;
}

/** L'écran proposé, où ce qui part reste visible : éléments retirés, anciens textes. */
function markup(root: Element, after: Element, items: ReviewItem[]): { root: Element; marks: Map<string, ChangeKind> } {
  const marks = new Map<string, ChangeKind>(items.map((i) => [i.id, i.kind]));
  let out = after;
  for (const i of items) {
    if (i.kind === "removed") {
      const have = allIds(out);
      const gone = (el: Element): Element => (isContainer(el) ? { ...el, children: el.children.filter((c) => !have.has(c.id)).map(gone) } : el);
      const at = slot(out, root, i.id);
      if (at) out = insertElement(out, at.parentId, gone(findById(root, i.id)!), at.index);
    } else if (i.units.some((u) => u.unit.on === "field" && u.unit.field === "content")) {
      const to = findParent(out, i.id);
      if (!to) continue;
      const old = { ...findById(root, i.id)!, id: i.id + OLD } as Element;
      out = insertElement(out, to.parent.id, old, to.index);
      marks.set(old.id, "removed");
    }
  }
  return { root: out, marks };
}

/** L'écran avec les marques, et l'écran si tout est accepté. */
export function reviewViews(design: Design, review: Review, items: ReviewItem[]): { marked: Markup; after: Markup } | null {
  const all = decide(design, [review], review, "all", true).design;
  const at = design.screens.findIndex((s) => s.id === review.screenId);
  if (at < 0) return null;
  const none = new Map<string, ChangeKind>();
  const after = all.screens[at].root;
  return { marked: { ...markup(design.screens[at].root, after, items), tokens: all.tokens }, after: { root: after, tokens: all.tokens, marks: none } };
}

/** Le changement qu'on désigne en cliquant sur `id` dans l'écran marqué. */
export function itemAt(root: Element, items: ReviewItem[], id: string): string | null {
  for (let at: string | undefined = id; at; at = findParent(root, at)?.parent.id) {
    const plain = at.endsWith(OLD) ? at.slice(0, -1) : at;
    if (items.some((i) => i.id === plain)) return plain;
  }
  return null;
}
