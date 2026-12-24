/**
 * Ce qui vit dans un écran : la recherche cherche, les filtres filtrent, un
 * cœur s'allume, un message part. Le format n'a rien de spécial pour cela : ces
 * comportements se lisent dans les éléments déjà dessinés, par des règles. Tout
 * est pur.
 *
 * L'aperçu et chaque générateur de code partent de ce même résultat : ce qui
 * marche dans WordMobile marche pareil dans l'application. Voir
 * docs/44-boutons-et-recherche.md.
 */
import { actionOf, iconOf } from "./links";
import { walk } from "./tree";
import { isContainer, type Container, type Design, type Element, type ElementOf, type Screen } from "./types";

/** Icône qui bascule au toucher, et ce qu'elle devient. */
export type ToggleKind = "heart" | "bookmark" | "play" | "pause";
const TOGGLES: Record<string, ToggleKind> = { heart: "heart", favorite: "heart", bookmark: "bookmark", play: "play", pause: "pause" };
export const toggleOf = (icon: string): ToggleKind | undefined => (Object.hasOwn(TOGGLES, icon) ? TOGGLES[icon] : undefined);

/** Des puces dont une seule est choisie. */
export interface Choice {
  /** Id de la ligne. */
  id: string;
  buttons: string[];
  labels: string[];
  /** Puce choisie au départ, ou -1 : la puce choisie se retire alors d'un second toucher. */
  initial: number;
  /** Aspect des puces qui ne sont pas choisies. */
  off: "secondary" | "ghost";
  /** Mot cherché par chaque puce (vide : tout montrer), ou `null` : le choix ne filtre rien. */
  words: string[] | null;
  /** Lignes dont l'une est dite « Choisi » : l'id de ce mot dans chaque ligne (`withMarks` l'ajoute aux autres). */
  marks?: string[];
}

/** Ce qu'une recherche montre ou cache : une carte, une ligne de liste. */
export interface Item {
  id: string;
  /** Tous ses textes, où l'on cherche. */
  text: string;
  title: string;
  /** Écran ouvert au toucher. */
  to?: string;
}

export interface Finder {
  /** Champs de recherche : ils partagent le même texte. */
  inputs: string[];
  items: Item[];
  /** Blocs qui n'ont de sens qu'avec leurs éléments : cachés quand tous le sont. Id → ids des éléments. */
  zones: Map<string, string[]>;
  /** Les résultats (rien trouvé, trouvé ailleurs) s'affichent juste avant cet élément... */
  before?: string;
  /** ... ou, sans rien à filtrer ici, juste après celui-ci. */
  after?: string;
}

/** Un champ et son icône d'envoi : le message s'ajoute à la fin de `into`. */
export interface Composer {
  input: string;
  send: string;
  into: string;
}

export interface Behavior {
  choices: Choice[];
  toggles: Map<string, ToggleKind>;
  finder: Finder | null;
  composer: Composer | null;
}

/* ---------- Chercher ---------- */

/** Sans accents ni majuscules, coupé en mots. Même règle dans les projets générés. */
export function searchWords(s: string): string[] {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[\s.,;:!?'’"«»()/+-]+/)
    .filter(Boolean);
}
const stem = (w: string) => (w.length > 3 ? w.replace(/[sx]$/, "") : w);
/** Chaque mot cherché commence un mot du texte ; « Pizzas » trouve « pizza ». */
export function matches(text: string, query: string): boolean {
  const words = searchWords(text);
  return searchWords(query).every((q) => words.some((w) => w.startsWith(stem(q))));
}

/* ---------- Lire l'écran ---------- */

const some = (el: Element, test: (e: Element) => boolean): boolean => {
  let found = false;
  walk(el, (e) => {
    found ||= test(e);
  });
  return found;
};
const below = (el: Container, test: (e: Element) => boolean) => el.children.some((c) => some(c, test));

const textsOf = (el: Element): string[] => {
  const out: string[] = [];
  walk(el, (e) => {
    const t = e.type === "text" ? e.content : e.type === "button" ? e.label : "";
    if (t.trim()) out.push(t.replace(/\s+/g, " ").trim());
  });
  return out;
};

const CHOICE_ROLE = /filtr|filter|puce|\bchips?\b|segment|choix/i;
const ALL_WORD = /^(tout|tous|toutes|all)$/i;

/** Une ligne de puces, si `el` en est une. */
export function choiceOf(el: Element): Omit<Choice, "words"> | null {
  if (!isContainer(el) || actionOf(el) || !el.children.length) return null;
  const buttons = el.children.filter((c): c is ElementOf<"button"> => c.type === "button");
  // Une couleur posée à la main cacherait le choix : ces boutons restent ordinaires.
  if (buttons.length !== el.children.length || buttons.some((b) => b.action || b.icon || !b.label.trim() || b.style?.bg || b.style?.color)) return null;
  const on = buttons.flatMap((b, i) => ((b.variant ?? "primary") === "primary" ? [i] : []));
  const said = CHOICE_ROLE.test(el.role ?? "") || buttons.every((b) => CHOICE_ROLE.test(b.role ?? ""));
  if (on.length > 1 || (!said && (buttons.length < 3 || on.length !== 1))) return null;
  const rest = buttons.find((_, i) => i !== on[0]);
  return { id: el.id, buttons: buttons.map((b) => b.id), labels: buttons.map((b) => b.label), initial: on[0] ?? -1, off: rest?.variant === "ghost" ? "ghost" : "secondary" };
}

const CHOSEN = /^(choisie?|sélectionnée?|cochée?|selected|chosen)$/i;
const markOf = (row: Element) => (isContainer(row) ? row.children.find((c) => c.type === "text" && CHOSEN.test(c.content.trim())) : undefined);

/** Des lignes dont une seule est dite « Choisi » (moyens de paiement, bénéficiaires) : toucher une ligne la choisit. */
export function pickOf(el: Element): Choice | null {
  if (!isContainer(el) || actionOf(el) || el.children.length < 2) return null;
  const rows = el.children;
  if (!rows.every((r) => r.type === "row" && !some(r, (e) => !!actionOf(e) || e.type === "button" || e.type === "input") && textsOf(r).length)) return null;
  const on = rows.flatMap((r, i) => (markOf(r) ? [i] : []));
  if (on.length !== 1) return null;
  const mark = markOf(rows[on[0]])!;
  return { id: el.id, buttons: rows.map((r) => r.id), labels: rows.map((r) => textsOf(r).find((t) => /\p{L}{3}/u.test(t)) ?? textsOf(r)[0]), initial: on[0], off: "secondary", words: null, marks: rows.map((r, i) => (i === on[0] ? mark.id : `${mark.id}.${r.id}`)) };
}

/** L'écran où chaque ligne porte son « Choisi » ; seul celui de la ligne choisie se montre. */
export function withMarks(root: Element, choices: Choice[]): Element {
  const picks = choices.filter((c) => c.marks);
  if (!picks.length) return root;
  const change = (el: Element): Element => {
    if (!isContainer(el)) return el;
    const pick = picks.find((c) => c.id === el.id);
    if (!pick) return { ...el, children: el.children.map(change) } as Element;
    const drawn = el.children[pick.initial] as Container;
    const at = drawn.children.findIndex((c) => c.id === pick.marks![pick.initial]);
    return {
      ...el,
      children: el.children.map((r, i) => {
        if (i === pick.initial) return r;
        const { notes: _, ...mark } = drawn.children[at];
        const children = [...(r as Container).children];
        children.splice(at, 0, { ...mark, id: pick.marks![i] } as Element);
        return { ...r, children } as Element;
      }),
    } as Element;
  };
  return change(root);
}
/** Le mot « Choisi » d'une ligne → le choix et le rang de la ligne. */
export function marksOf(choices: Choice[]): Map<string, { choice: Choice; i: number }> {
  return new Map(choices.flatMap((choice) => (choice.marks ?? []).map((id, i): [string, { choice: Choice; i: number }] => [id, { choice, i }])));
}
/** L'élément du design derrière le « Choisi » ajouté à une autre ligne (un id du design n'a pas de point). */
export const drawnId = (id: string): string => id.split(".")[0];

const ITEM_ROLE = /^(carte|ligne de liste|tuile|card|list item|tile)\b/i;
/** Forme d'un élément : deux cartes de même forme sont deux éléments d'une série. */
const shapeOf = (el: Element): string => (isContainer(el) ? `${el.type}(${el.children.map(shapeOf).join()})` : el.type);

/**
 * Cartes et lignes répétées, dans l'ordre de l'écran. Jamais l'une dans
 * l'autre. `sure` : sans les simples lignes de textes (« Sous-total, 79 € »).
 */
export function findItems(root: Element, sure = false): Item[] {
  const seen = sure ? sureItems : allItems;
  let items = seen.get(root);
  if (!items) seen.set(root, (items = readItems(root, sure)));
  return items;
}
// Un design modifié garde ses autres écrans : ils ne sont pas relus.
const allItems = new WeakMap<Element, Item[]>();
const sureItems = new WeakMap<Element, Item[]>();
function readItems(root: Element, sure: boolean): Item[] {
  const shapes = new Map<string, number>();
  walk(root, (el) => void ((el.type === "card" || el.type === "row") && shapes.set(shapeOf(el), (shapes.get(shapeOf(el)) ?? 0) + 1)));
  const repeated = (el: Element) => shapes.get(shapeOf(el))! > 1;
  const chosen = new Set<string>();
  walk(root, (el) => void (choiceOf(el) && chosen.add(el.id)));
  const busy = (e: Element) => e.type === "input" || e.type === "header" || e.type === "tabbar" || chosen.has(e.id) || (isContainer(e) && !!e.scroll);
  const plain = (el: Element) => !some(el, busy) && textsOf(el).length > 0;
  const said = (el: Element) => (el.type === "card" || el.type === "row") && (!!el.action || ITEM_ROLE.test(el.role ?? ""));
  const out: Item[] = [];
  const add = (el: Element) => {
    const texts = textsOf(el);
    // Le nom, pas les initiales, le prix ou la légende : le premier texte courant avec un vrai mot.
    const small = new Set<string>();
    walk(el, (e) => void (e.type === "text" && e.variant === "font.caption" && small.add(e.content.replace(/\s+/g, " ").trim())));
    const named = texts.filter((t) => /\p{L}{3}/u.test(t));
    out.push({ id: el.id, text: texts.join(" "), title: named.find((t) => !small.has(t)) ?? named[0] ?? texts[0], ...(actionOf(el)?.navigate ? { to: actionOf(el)!.navigate } : {}) });
  };
  const visit = (el: Element, parent: Element | null) => {
    if (parent && plain(el)) {
      if (parent.type === "list" || said(el)) return add(el);
      if (isContainer(el) && !below(el, (e) => e.type === "list" || said(e))) {
        if (el.type === "card" && repeated(el)) return add(el);
        const row = el.type === "row" && repeated(el) && !below(el, (e) => e.type === "button" || (e.type === "card" && repeated(e)));
        if (!sure && row && textsOf(el).length > 1) return add(el);
      }
    }
    if (isContainer(el)) el.children.forEach((c) => visit(c, el));
  };
  visit(root, null);
  return out;
}

function finderOf(root: Element, choices: Choice[]): Finder | null {
  const inputs: string[] = [];
  walk(root, (el) => void (el.type === "input" && el.kind === "search" && inputs.push(el.id)));
  const items = inputs.length || choices.length ? findItems(root) : [];
  // Des puces filtrent si leurs mots se lisent dans les éléments : « Sable, Noir, Olive » est un choix, pas un filtre.
  for (const c of choices) {
    const words = c.labels.map((l) => (ALL_WORD.test(l.trim()) ? "" : l));
    const hits = words.filter((w) => w && items.some((i) => matches(i.text, w))).length;
    // L'écran s'ouvre comme il est dessiné : le filtre de départ montre tout.
    if (hits && (c.initial < 0 || words[c.initial] === "")) c.words = words;
  }
  if (!inputs.length && !choices.some((c) => c.words)) return null;

  const finder: Finder = { inputs, items, zones: new Map() };
  const ids = new Set(items.map((i) => i.id));
  const fixed = new Set([...inputs, ...choices.map((c) => c.id)]);
  /** Éléments cachables d'un bloc, ou `null` s'il porte autre chose qui doit rester. */
  const zone = (el: Element): string[] | null => {
    if (ids.has(el.id)) return [el.id];
    if (!isContainer(el) || some(el, (e) => fixed.has(e.id) || e.type === "header" || e.type === "tabbar" || e.type === "input")) return null;
    if (el.scroll && el.type !== "row") return null;
    const inside = items.filter((i) => some(el, (e) => e.id === i.id)).map((i) => i.id);
    return inside.length ? inside : null;
  };
  const visit = (el: Container) => {
    for (const child of el.children) {
      const inside = zone(child);
      if (inside) {
        // Les résultats se lisent de haut en bas : jamais entre deux colonnes.
        if (el.type !== "row") finder.before ??= child.id;
        if (!ids.has(child.id)) finder.zones.set(child.id, inside);
      }
      if (isContainer(child) && !ids.has(child.id)) visit(child);
    }
  };
  if (isContainer(root)) visit(root);
  if (finder.before === undefined && inputs.length) {
    // Le bloc d'une colonne qui porte le champ.
    const place = (el: Element): string | undefined => {
      if (!isContainer(el)) return undefined;
      const next = el.children.find((c) => some(c, (e) => e.id === inputs[0]));
      if (!next) return undefined;
      return place(next) ?? (el.type === "row" ? undefined : next.id);
    };
    finder.after = place(root);
  }
  return finder;
}

function composerOf(root: Element): Composer | null {
  let found: { row: Element; input: string; send: string } | null = null;
  walk(root, (el) => {
    if (found || !isContainer(el) || actionOf(el)) return;
    const input = el.children.find((c) => c.type === "input" && (c.kind ?? "text") === "text" && !c.label);
    const send = el.children.find((c) => (c.type === "icon" ? c.name === "send" : c.type === "button" && (c.icon === "send" || /^(envoyer|send)$/i.test(c.label.trim()))) && !actionOf(c));
    if (input && send) found = { row: el, input: input.id, send: send.id };
  });
  if (!found) return null;
  const { row, input, send } = found as { row: Element; input: string; send: string };
  let into: string | undefined;
  walk(root, (el) => {
    if (into === undefined && isContainer(el) && el.scroll && el.type !== "row" && !some(el, (e) => e.id === row.id)) into = el.id;
  });
  return into === undefined ? null : { input, send, into };
}

const behaviors = new WeakMap<Element, Behavior>();
export function behaviorOf(screen: Screen): Behavior {
  let b = behaviors.get(screen.root);
  if (!b) behaviors.set(screen.root, (b = readBehavior(screen)));
  return b;
}
function readBehavior(screen: Screen): Behavior {
  const { root } = screen;
  const choices: Choice[] = [];
  const picks: Choice[] = [];
  const toggles = new Map<string, ToggleKind>();
  walk(root, (el, parent) => {
    const c = choiceOf(el);
    if (c) choices.push({ ...c, words: null });
    const pick = pickOf(el);
    if (pick) picks.push(pick);
    if (el.type !== "icon" || el.action) return;
    const kind = toggleOf(el.name);
    // Seule dans sa pastille, une icône décore ; elle ne se touche pas.
    if (kind && parent && isContainer(parent) && parent.children.length > 1) toggles.set(el.id, kind);
  });
  return { choices: [...choices, ...picks], toggles, finder: finderOf(root, choices), composer: composerOf(root) };
}

/** Sur une fiche (qui a un retour), le cœur de la barre de titre met en favori ; ailleurs, il mène aux favoris. */
export function headerToggle(header: ElementOf<"header">, i: number): ToggleKind | undefined {
  const a = header.actions?.[i];
  if (!header.back || a === undefined || typeof a !== "string") return undefined;
  const kind = toggleOf(iconOf(a));
  return kind === "heart" || kind === "bookmark" ? kind : undefined;
}

export interface Elsewhere extends Item {
  screenId: string;
  screenName: string;
}

const MAX_ELSEWHERE = 30;

/** Ce que la recherche d'un écran trouve dans les autres pages : un titre une seule fois. */
export function elsewhere(design: Design, screen: Screen): Elsewhere[] {
  const known = new Set(findItems(screen.root).map((i) => searchWords(i.title).join(" ")));
  const own = screen.state?.of ?? screen.id;
  const out: Elsewhere[] = [];
  for (const s of design.screens) {
    if (s.state || s.id === own) continue;
    for (const item of findItems(s.root, true)) {
      const name = searchWords(item.title).join(" ");
      if (known.has(name) || out.length >= MAX_ELSEWHERE) continue;
      known.add(name);
      out.push({ ...item, screenId: s.id, screenName: s.name });
    }
  }
  return out;
}
