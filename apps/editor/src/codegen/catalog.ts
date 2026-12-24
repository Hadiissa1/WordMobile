/**
 * Ce que les écrans prennent dans la base quand l'application a un serveur : le
 * nom, le prix et la photo des articles dessinés, ceux qui n'y sont plus, et la
 * place de ceux qu'on y ajoute. Voir docs/50-base-et-hebergement.md.
 */
import { articleIn, articlesIn, cleanText, isPrice, type Article } from "../model/article";
import { behaviorOf, findItems } from "../model/behavior";
import { findById, walk } from "../model/tree";
import type { Design, Element } from "../model/types";
import { accountsIn } from "../model/account";
import { articleRows, PAPER } from "./server";

export type Part = "title" | "detail" | "price" | "src";
/** Ce qu'un élément d'une carte dit de son article. */
export type Said = { id: string; part: Part };
/** La dernière carte de la liste : les articles ajoutés ont son dessin. */
export interface More {
  card: string;
  article: Article;
  /** Sa rangée, si la liste est une grille. */
  row?: { id: string; size: number };
}
export interface ScreenCatalog {
  /** Carte ou ligne → article vendu. */
  cards: Map<string, string>;
  parts: Map<string, Said>;
  more: More | null;
  /** Commandes d'exemple : la première donne le dessin, les vraies suivent la dernière. */
  orders: { first: More; last: string } | null;
}
export interface Catalog {
  /** Commandes d'exemple, que celles du client remplacent. */
  papers: Set<string>;
  /** Article dessiné → son identifiant dans la base. */
  rows: Map<string, string>;
  screens: Map<string, ScreenCatalog>;
}

/** Le rôle d'un élément dans la carte de cet article. */
export function partOf(e: Element, article: Article): Part | undefined {
  if (e.type === "image") return "src";
  if (e.type !== "text") return undefined;
  const text = cleanText(e.content);
  return text === article.title ? "title" : article.price && isPrice(text) ? "price" : text === article.detail ? "detail" : undefined;
}

export function catalogOf(design: Design): Catalog | null {
  if (!design.services) return null;
  const { all, links, sheets } = articlesIn(design);
  const known = new Map(articleRows(design).map((r) => [r.title.toLowerCase(), r.id]));
  const rows = new Map([...all.values()].flatMap((a) => (known.has(a.title.toLowerCase()) ? [[a.id, known.get(a.title.toLowerCase())!] as const] : [])));
  if (!rows.size) return null;
  const papers = new Set(accountsIn(design) ? [...all.values()].filter((a) => a.price && PAPER.test(a.title)).map((a) => a.id) : []);

  const screens = new Map<string, ScreenCatalog>();
  let best = 1;
  let place: ScreenCatalog | null = null;
  for (const screen of design.screens) {
    const one: ScreenCatalog = { cards: new Map(), parts: new Map(), more: null, orders: null };
    const titles = new Map(findItems(screen.root).map((i) => [i.id, i.title]));
    let more: More | null = null;
    for (const [card, id] of links.get(screen.id) ?? []) {
      const el = findById(screen.root, card);
      const article = el && articleIn(el, titles.get(card) ?? "");
      if (!el || !article) continue;
      if (papers.has(id)) {
        one.cards.set(card, id);
        one.orders = { first: one.orders?.first ?? { card, article }, last: card };
      }
      if (!rows.has(id)) continue;
      one.cards.set(card, id);
      let photo = false;
      walk(el, (e) => {
        const part = partOf(e, article);
        if (!part || (part === "src" && photo)) return;
        photo ||= part === "src";
        one.parts.set(e.id, { id, part });
      });
      let row: More["row"];
      walk(screen.root, (e) => {
        if (e.type === "row" && !e.scroll && e.children.some((c) => c.id === card)) row = { id: e.id, size: e.children.length };
      });
      more = { card, article, ...(row ? { row } : {}) };
    }
    screens.set(screen.id, one);
    // Un article ajouté se montre une fois : là où l'on en voit le plus, et de préférence où l'on cherche.
    const count = new Set([...one.cards.values()].filter((id) => rows.has(id))).size;
    if (screen.state || sheets.has(screen.id) || !more || count < 2) continue;
    const score = count + (behaviorOf(screen).finder ? 0.5 : 0);
    if (score <= best) continue;
    best = score;
    if (place) place.more = null;
    place = one;
    one.more = more;
  }
  return { rows, papers, screens };
}
