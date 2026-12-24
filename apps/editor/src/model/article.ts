/**
 * La fiche de l'article touché. Un catalogue mène toutes ses cartes à une même
 * fiche dessinée pour l'une d'elles ; ouverte depuis une autre, elle prend son
 * nom, son prix, sa légende et sa photo. Lu dans les écrans déjà dessinés, sans
 * rien de spécial dans le format. Tout est pur. Voir docs/46-fiche-de-chaque-article.md.
 */
import { findItems, searchWords } from "./behavior";
import { amountOf, PRICE, withAmount } from "./money";
import { findById, walk } from "./tree";
import type { Design, Element, Screen } from "./types";

export interface Article {
  id: string;
  title: string;
  price: string;
  detail?: string;
  /** Photo de la carte : son adresse, s'il y en a une, et sa description. */
  image?: { src?: string; alt: string };
}

export interface Sheet {
  /** Article pour lequel la fiche est dessinée. */
  drawn: Article;
  /** Textes, boutons, barres et photos de la fiche qui changent avec l'article. */
  follows: Set<string>;
}

export interface Articles {
  all: Map<string, Article>;
  sheets: Map<string, Sheet>;
  /** Écran → carte ou ligne qui ouvre une fiche → id de son article. */
  links: Map<string, Map<string, string>>;
}

const clean = (s: string) => s.replace(/\s+/g, " ").trim();
/** Un prix, et non une phrase qui en cite un (« Pizza, livraison 1,90 € »). */
const isPrice = (s: string) => PRICE.test(s) && s.replace(PRICE, "").replace(/[^\p{L}]/gu, "").length <= 6;
const idOf = (title: string) => searchWords(title).join("-");

function articleIn(el: Element, title: string): Article | null {
  let price: string | undefined;
  let detail: string | undefined;
  let image: Article["image"];
  walk(el, (e) => {
    if (e.type === "image") image ??= { ...(e.src ? { src: e.src } : {}), alt: e.alt };
    if (e.type !== "text") return;
    const text = clean(e.content);
    if (isPrice(text)) price ??= text;
    else if (text && text !== title && /\p{L}{2}/u.test(text)) detail ??= text;
  });
  const id = idOf(title);
  return price && id ? { id, title, price, ...(detail ? { detail } : {}), ...(image ? { image } : {}) } : null;
}

export function articlesOf(design: Design): Articles {
  const pages = design.screens.filter((s) => !s.state);
  const out: Articles = { all: new Map(), sheets: new Map(), links: new Map() };
  const items = pages.flatMap((s) => findItems(s.root).flatMap((i) => (i.to ? [{ s, id: i.id, to: i.to, title: i.title, article: articleIn(findById(s.root, i.id)!, i.title) }] : [])));

  for (const sheet of pages) {
    const mine = new Map<string, Article>();
    for (const i of items) if (i.to === sheet.id && i.s.id !== sheet.id && i.article && !mine.has(i.article.id)) mine.set(i.article.id, i.article);
    if (mine.size < 2) continue;
    const said = new Set<string>();
    walk(sheet.root, (e) => void said.add(clean(e.type === "header" ? e.title : e.type === "text" ? e.content : "")));
    const drawn = [...mine.values()].find((a) => said.has(a.title));
    if (!drawn) continue;

    const follows = new Set<string>();
    let photo = false;
    const inside = new Set<string>();
    // Des articles proposés plus bas gardent leur nom et leur prix.
    for (const i of findItems(sheet.root, true)) if (i.to) walk(findById(sheet.root, i.id)!, (e) => void inside.add(e.id));
    walk(sheet.root, (e) => {
      if (inside.has(e.id)) return;
      if (e.type === "image" && !photo && drawn.image) {
        photo = true;
        follows.add(e.id);
      }
      const text = e.type === "header" ? e.title : e.type === "text" ? e.content : e.type === "button" ? e.label : "";
      const priced = PRICE.test(text);
      // La barre porte le nom de la page : elle reste liée à l'article même si son titre est réécrit.
      if ((e.type === "header" && !priced) || clean(text) === drawn.title || clean(text) === drawn.detail || (priced && amountOf(text) === amountOf(drawn.price))) follows.add(e.id);
    });
    for (const a of mine.values()) if (!out.all.has(a.id)) out.all.set(a.id, a);
    out.sheets.set(sheet.id, { drawn: out.all.get(drawn.id)!, follows });
  }
  for (const i of items) {
    const id = idOf(i.title);
    if (!out.sheets.has(i.to) || !out.all.has(id)) continue;
    out.links.set(i.s.id, (out.links.get(i.s.id) ?? new Map<string, string>()).set(i.id, id));
  }
  return out;
}

const known = new WeakMap<Design, Articles>();
/** Une lecture suffit pour tous les écrans d'un design. */
export function articlesIn(design: Design): Articles {
  let a = known.get(design);
  if (!a) known.set(design, (a = articlesOf(design)));
  return a;
}

/** Un texte de la fiche dessinée, pour l'article ouvert. */
export function articleText(drawn: Article, open: Article, text: string): string {
  const said = clean(text);
  if (open.id === drawn.id) return text;
  if (said === drawn.title) return open.title;
  if (said === drawn.detail) return open.detail ?? "";
  return withAmount(text, amountOf(open.price));
}

/** L'écran tel qu'il s'ouvre pour un article. */
export function sheetFor(design: Design, screen: Screen, articleId: string | undefined): Screen {
  const { all, sheets } = articlesIn(design);
  const sheet = sheets.get(screen.id);
  const open = articleId === undefined ? undefined : all.get(articleId);
  if (!sheet || !open || open.id === sheet.drawn.id) return screen;
  const say = (text: string) => articleText(sheet.drawn, open, text);
  const change = (el: Element): Element => {
    const next = "children" in el && el.children ? ({ ...el, children: el.children.map(change) } as Element) : el;
    if (!sheet.follows.has(el.id)) return next;
    if (next.type === "header") return { ...next, title: say(next.title) };
    if (next.type === "text") return { ...next, content: say(next.content) };
    if (next.type === "button") return { ...next, label: say(next.label) };
    if (next.type !== "image" || !open.image) return next;
    const { src: _, ...bare } = next;
    return { ...bare, ...open.image };
  };
  return { ...screen, root: change(screen.root) };
}
