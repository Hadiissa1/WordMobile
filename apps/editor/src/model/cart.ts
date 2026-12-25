/**
 * Le panier d'une boutique, lu dans les écrans déjà dessinés : ses articles,
 * ses totaux, et les boutons qui y ajoutent quelque chose. Le format n'a rien
 * de spécial pour cela. Tout est pur ; l'aperçu et chaque générateur partent de
 * ce même résultat. Voir docs/45-panier-et-memoire.md.
 */
import { behaviorOf, findItems, searchWords, type Choice } from "./behavior";
import { actionOf } from "./links";
import { amountOf, PRICE, QUANTITY, withAmount, withQuantity } from "./money";
import { findById as find, walk } from "./tree";
import { isContainer, type Design, type Element, type Screen } from "./types";

/* ---------- Lire le design ---------- */

export interface Article {
  title: string;
  /** Prix d'une unité, comme il est écrit. */
  price: string;
}
export interface CartLine extends Article {
  /** Id de la ligne dessinée. */
  id: string;
  quantity: number;
  /** Couleur, taille… choisie : « Sable ». */
  option?: string;
}

/** Ce que le panier change dans un écran. */
export interface ScreenCart {
  /** Lignes dessinées dans cet écran. */
  lines: Set<string>;
  /** Les articles ajoutés s'affichent juste après cette ligne. */
  after?: string;
  /** Textes d'une ligne qui suivent sa quantité → id de la ligne. */
  follows: Map<string, string>;
  /** Textes et boutons qui disent le total. */
  totals: Set<string>;
  /** Textes qui disent les frais (livraison, service) à côté d'un total : rien à payer pour un panier vide. */
  fees: Set<string>;
  /** Textes de la page ouverte par le paiement : ils gardent le montant payé. */
  receipts: Set<string>;
  /** Boutons qui ajoutent un article. */
  adds: Map<string, Article>;
  /** Puces de la fiche (couleur, taille…) que l'article ajouté emporte. */
  options: Choice[];
  /** Boutons qui paient : leur lien suivi, le panier est vide. */
  pays: Set<string>;
  /** Icônes et boutons d'une ligne : un de plus, un de moins, ou retirer (0). */
  edits: Map<string, { line: string; by: 1 | -1 | 0 }>;
}
export interface Cart {
  lines: CartLine[];
  /** Ce que le total dessiné compte en plus des articles : livraison, service. */
  fees: number;
  screens: Map<string, ScreenCart>;
}

const CART = new Set(["panier", "cart", "basket"]);
const saysCart = (s: string) => searchWords(s).some((w) => CART.has(w));
const ADD = /\b(ajout\w*|add)\b.*\b(panier|cart|bag|basket)\b/i;
const PAY = /^(payer|r[ée]gler|pay|confirmer|valider|place order)\b/i;
const OPTION = /\b(couleur|colou?r|taille|size|pointure|mati[eè]re|parfum|saveur|format)s?\b/i;
const EDITS: Record<string, 1 | -1 | 0> = { plus: 1, add: 1, minus: -1, trash: 0, x: 0, close: 0 };
const WORDS: Record<string, 1 | -1 | 0> = { "+": 1, "-": -1, "−": -1, retirer: 0, supprimer: 0, remove: 0 };

const textOf = (el: Element): string => (el.type === "text" ? el.content : el.type === "button" ? el.label : "");
const idsOf = (el: Element): string[] => {
  const out: string[] = [];
  walk(el, (e) => void out.push(e.id));
  return out;
};
const pricesIn = (el: Element): string[] => {
  const out: string[] = [];
  walk(el, (e) => void (e.type === "text" && PRICE.test(e.content) && out.push(e.content.trim())));
  return out;
};

/** L'article d'une fiche : son grand titre, sinon celui de la barre, et le premier prix. */
function articleOf(screen: Screen): Article | null {
  let title = "";
  let bar = "";
  walk(screen.root, (e) => {
    if (e.type === "header") bar ||= e.title.trim();
    if (e.type === "text" && e.variant === "font.title" && /\p{L}{2}/u.test(e.content) && !PRICE.test(e.content)) title ||= e.content.replace(/\s+/g, " ").trim();
  });
  const price = pricesIn(screen.root)[0];
  return price ? { title: title || bar || screen.name, price } : null;
}

/** Les puces d'une fiche qui décrivent l'article : nommées (« Couleur »), ou reprises par une ligne du panier. */
function optionsOf(screen: Screen, lines: CartLine[]): Choice[] {
  const said = new Set(lines.flatMap((l) => (l.option ? l.option.split(",").map(nameOf) : [])));
  const named = new Set<string>();
  walk(screen.root, (el) => {
    if (!isContainer(el)) return;
    el.children.forEach((c, i) => {
      const before = el.children[i - 1];
      if (OPTION.test(c.role ?? "") || (before?.type === "text" && OPTION.test(before.content))) named.add(c.id);
    });
  });
  return behaviorOf(screen).choices.filter((c) => !c.words && c.initial >= 0 && (named.has(c.id) || c.labels.some((l) => said.has(nameOf(l)))));
}

export function cartOf(design: Design): Cart | null {
  const pages = design.screens.filter((s) => !s.state);
  const lists = pages.map((s) => ({ s, items: findItems(s.root, true).flatMap((i) => (pricesIn(find(s.root, i.id)!).length ? [i] : [])) }));
  const at = lists.find(({ s, items }) => {
    let titled = saysCart(s.name) || searchWords(s.id).some((w) => CART.has(w));
    walk(s.root, (e) => void (titled ||= e.type === "header" && saysCart(e.title)));
    return titled && items.length > 0;
  });
  if (!at) return null;

  const screens = new Map<string, ScreenCart>(pages.map((s) => [s.id, { lines: new Set(), follows: new Map(), totals: new Set(), fees: new Set(), receipts: new Set(), adds: new Map(), options: [], pays: new Set(), edits: new Map() }]));
  const own = screens.get(at.s.id)!;
  const lines = at.items.map((item): CartLine => {
    const el = find(at.s.root, item.id)!;
    const price = pricesIn(el).at(-1)!;
    let quantity = 1;
    let option = "";
    own.lines.add(item.id);
    own.after = item.id;
    walk(el, (e) => {
      const text = textOf(e).trim();
      const n = QUANTITY.test(text) ? Number(/\d+/.exec(QUANTITY.exec(text)![0])![0]) : 0;
      if (n > 0) {
        quantity = n;
        option = text.replace(QUANTITY, "").replace(/[\s,·-]+$/, "");
      }
      if (e.type === "text" && (n > 0 || text === price)) own.follows.set(e.id, item.id);
      if (actionOf(e)) return;
      const by = e.type === "icon" ? EDITS[e.name] : e.type === "button" ? (WORDS[text.toLowerCase()] ?? (text ? undefined : EDITS[e.icon ?? ""])) : undefined;
      if (by !== undefined) own.edits.set(e.id, { line: item.id, by });
    });
    return { id: item.id, title: item.title, price: withAmount(price, amountOf(price) / quantity), quantity, ...(option ? { option } : {}) };
  });
  const sum = lines.reduce((n, l) => n + amountOf(l.price) * l.quantity, 0);
  const near = (a: number, b: number) => Math.abs(a - b) < 0.01;

  // Un total vaut la somme des articles, ou le dit et compte aussi les frais.
  let most = sum;
  const read = (el: Element, total: boolean) => {
    if (own.lines.has(el.id)) return;
    const text = textOf(el);
    if (PRICE.test(text)) {
      const amount = amountOf(text);
      if (near(amount, sum) || (total && amount > sum)) {
        own.totals.add(el.id);
        most = Math.max(most, amount);
      }
    }
    if (isContainer(el)) {
      const says = el.children.some((c) => /\btotal\b/i.test(textOf(c)));
      el.children.forEach((c) => read(c, says || /\btotal\b/i.test(textOf(c))));
    }
  };
  read(at.s.root, false);

  for (const { s, items } of lists) {
    const mine = screens.get(s.id)!;
    const inside = new Map<string, string>();
    for (const i of items) walk(find(s.root, i.id)!, (e) => void inside.set(e.id, i.id));
    const sheet = articleOf(s);
    walk(s.root, (e) => {
      if (e.type !== "button" && e.type !== "icon") return;
      const item = items.find((i) => i.id === inside.get(e.id));
      const label = e.type === "button" ? e.label.trim() : (e.role ?? "");
      const short = s !== at.s && item && !actionOf(e) && (/^(ajouter|add|\+)$/i.test(label) || (!label && EDITS[e.type === "icon" ? e.name : (e.icon ?? "")] === 1));
      if (!ADD.test(label) && !short) return;
      const article = item ? { title: item.title, price: pricesIn(find(s.root, item.id)!)[0] } : sheet;
      if (!article) return;
      mine.adds.set(e.id, article);
      if (!item && !mine.options.length) mine.options = optionsOf(s, lines);
    });
    // « Voir mon panier · 14,90 € » dit le panier, où que ce soit, avec ou sans les frais.
    if (s !== at.s)
      walk(s.root, (e) => {
        const text = textOf(e);
        if (!inside.has(e.id) && !mine.adds.has(e.id) && !ADD.test(text) && PRICE.test(text) && saysCart(text) && (near(amountOf(text), sum) || near(amountOf(text), most))) mine.totals.add(e.id);
      });
    // Le même montant plus loin (« Payer 79,70 € ») suit le panier, sauf sur une fiche : là, c'est son prix.
    if (s === at.s || [...mine.adds.keys()].some((id) => !inside.has(id))) continue;
    walk(s.root, (e) => {
      const text = textOf(e);
      if (!inside.has(e.id) && PRICE.test(text) && near(amountOf(text), most)) {
        mine.totals.add(e.id);
        if (e.type === "button" && PAY.test(text.trim()) && actionOf(e)?.navigate) mine.pays.add(e.id);
      }
    });
  }
  // Les frais, écrits près d'un total qui les compte.
  if (most - sum > 0.01)
    for (const { s, items } of lists) {
      const mine = screens.get(s.id)!;
      if (![...mine.totals].some((id) => near(amountOf(textOf(find(s.root, id)!)), most))) continue;
      const inside = new Set(items.flatMap((i) => idsOf(find(s.root, i.id)!)));
      const others: Element[] = [];
      walk(s.root, (e) => void (e.type === "text" && !inside.has(e.id) && !mine.totals.has(e.id) && PRICE.test(e.content) && amountOf(e.content) > 0 && others.push(e)));
      if (near(others.reduce((n, e) => n + amountOf(textOf(e)), 0), most - sum)) mine.fees = new Set(others.map((e) => e.id));
    }
  // La page « Merci » dit ce qui a été payé, pas le panier devenu vide.
  for (const { s } of lists)
    for (const id of screens.get(s.id)!.pays) {
      const next = screens.get(actionOf(find(s.root, id)!)!.navigate!);
      if (!next || next === own || next.pays.size) continue;
      next.receipts = new Set([...next.receipts, ...next.totals]);
      next.totals = new Set();
      next.fees = new Set();
    }
  return { lines, fees: Math.round((most - sum) * 100) / 100, screens };
}

/* ---------- Le panier pendant l'essai ---------- */

/** Ce qui a changé depuis le dessin. */
export interface CartState {
  quantities: Record<string, number>;
  added: CartLine[];
  /** Somme des articles du dernier paiement. */
  paid?: number;
}
export const NEW_CART: CartState = { quantities: {}, added: [] };

const nameOf = (title: string) => searchWords(title).join(" ");

export function linesIn(cart: Cart, state: CartState): CartLine[] {
  return [...cart.lines.map((l) => ({ ...l, quantity: Object.hasOwn(state.quantities, l.id) ? state.quantities[l.id] : l.quantity })), ...state.added];
}

/** `by` : un de plus, un de moins, ou 0 pour retirer la ligne. */
export function changeLine(cart: Cart, state: CartState, id: string, by: number): CartState {
  const line = linesIn(cart, state).find((l) => l.id === id);
  if (!line) return state;
  const quantity = by === 0 ? 0 : Math.max(0, line.quantity + by);
  if (cart.lines.some((l) => l.id === id)) return { ...state, quantities: { ...state.quantities, [id]: quantity } };
  return { ...state, added: state.added.flatMap((l) => (l.id !== id ? [l] : quantity ? [{ ...l, quantity }] : [])) };
}

/** Le même article dans une autre couleur a sa propre ligne. */
export function addArticle(cart: Cart, state: CartState, article: Article, option = ""): CartState {
  const known = linesIn(cart, state).find((l) => nameOf(l.title) === nameOf(article.title) && (!option || !l.option || nameOf(l.option) === nameOf(option)));
  if (known) return changeLine(cart, state, known.id, 1);
  return { ...state, added: [...state.added, { title: article.title, price: article.price, id: `+${nameOf(article.title)}${option && `/${nameOf(option)}`}`, quantity: 1, ...(option ? { option } : {}) }] };
}

/** Le panier après le paiement. */
export const emptyCart = (cart: Cart, state: CartState): CartState => ({
  quantities: Object.fromEntries(cart.lines.map((l) => [l.id, 0])),
  added: [],
  paid: totalOf(linesIn(cart, state)),
});

const totalOf = (lines: CartLine[]) => lines.reduce((n, l) => n + amountOf(l.price) * l.quantity, 0);

/** Un texte de l'écran, avec les quantités et les montants du moment. */
export function cartText(cart: Cart, state: CartState, on: ScreenCart, id: string, text: string): string {
  const line = on.follows.get(id);
  if (line !== undefined) {
    const { price, quantity } = linesIn(cart, state).find((l) => l.id === line)!;
    return QUANTITY.test(text) ? withQuantity(text, quantity) : withAmount(text, amountOf(price) * quantity);
  }
  const now = totalOf(linesIn(cart, state));
  if (on.receipts.has(id)) return withAmount(text, amountOf(text) + (state.paid ?? now) - totalOf(cart.lines));
  // Un panier vide ne paie ni livraison ni service.
  if (!now && (on.totals.has(id) || on.fees.has(id))) return withAmount(text, 0);
  return on.totals.has(id) ? withAmount(text, amountOf(text) + now - totalOf(cart.lines)) : text;
}

/** Le panier se lit dans tout le design : une fois suffit pour tous ses écrans. */
const carts = new WeakMap<Design, Cart | null>();
export function cartIn(design: Design): Cart | null {
  let cart = carts.get(design);
  if (cart === undefined) carts.set(design, (cart = cartOf(design)));
  return cart;
}
/** Nom sous lequel un favori ou des messages restent sur le téléphone. */
export const savedName = (screen: Screen, id: string): string => `${screen.id}/${id}`;
