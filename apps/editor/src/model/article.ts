/**
 * La fiche de l'article touché. Un catalogue mène toutes ses cartes à une même
 * fiche dessinée pour l'une d'elles ; ouverte depuis une autre, elle prend son
 * nom, son prix, sa légende et sa photo. Une liste de personnes, de discussions
 * ou de morceaux fait pareil, sans prix. Lu dans les écrans déjà dessinés, sans
 * rien de spécial dans le format. Tout est pur. Voir docs/46-fiche-de-chaque-article.md.
 */
import { findItems, searchWords } from "./behavior";
import { actionOf } from "./links";
import { amountOf, PRICE, withAmount } from "./money";
import { findById, walk } from "./tree";
import type { Design, Element, Screen } from "./types";

export interface Article {
  id: string;
  title: string;
  /** Vide pour ce qui ne se vend pas : une personne, une discussion. */
  price: string;
  /** Initiales, si la fiche les montre. */
  initials?: string;
  detail?: string;
  /** Photo de la carte : son adresse, s'il y en a une, et sa description. */
  image?: { src?: string; alt: string };
}

export interface Sheet {
  /** Article pour lequel la fiche est dessinée. */
  drawn: Article;
  /** Textes, boutons, barres et photos de la fiche qui changent avec l'article. */
  follows: Set<string>;
  /** Liens vers une autre fiche du même article (« Écrire » mène à la discussion de cette personne). */
  carries: Set<string>;
}

export interface Articles {
  all: Map<string, Article>;
  sheets: Map<string, Sheet>;
  /** Écran → carte ou ligne qui ouvre une fiche → id de son article. */
  links: Map<string, Map<string, string>>;
}

export const cleanText = (s: string) => s.replace(/\s+/g, " ").trim();
/** Un prix, et non une phrase qui en cite un (« Pizza, livraison 1,90 € »). */
export const isPrice = (s: string) => PRICE.test(s) && s.replace(PRICE, "").replace(/[^\p{L}]/gu, "").length <= 6;
const INITIALS = /^\p{Lu}{1,3}$/u;
const initialsOf = (title: string) => {
  const words = title.split(/[\s-]+/).filter((w) => /^\p{L}/u.test(w));
  return words.slice(-2).map((w) => w[0].toUpperCase()).join("");
};
/** L'article d'une ligne ajoutée par un formulaire : son identifiant est « + », puis son texte. */
export function openArticle(all: Articles["all"], id: string): Article | undefined {
  if (!id.startsWith("+")) return all.get(id);
  const [title, detail = ""] = id.slice(1).split("\n");
  return { id, title, price: "", initials: initialsOf(title), detail, image: { alt: title } };
}
const idOf = (title: string) => searchWords(title).join("-");

export function articleIn(el: Element, title: string): Article | null {
  let price: string | undefined;
  let detail: string | undefined;
  let initials: string | undefined;
  let image: Article["image"];
  walk(el, (e) => {
    if (e.type === "image") image ??= { ...(e.src ? { src: e.src } : {}), alt: e.alt };
    if (e.type !== "text") return;
    const text = cleanText(e.content);
    if (isPrice(text)) price ??= text;
    else if (INITIALS.test(text) && text !== title) initials ??= text;
    else if (text && text !== title && /\p{L}{2}/u.test(text)) detail ??= text;
  });
  const id = idOf(title);
  return id ? { id, title, price: price ?? "", ...(initials ? { initials } : {}), ...(detail ? { detail } : {}), ...(image ? { image } : {}) } : null;
}

interface Opened {
  /** Écran de la carte ou de la ligne, et sa liste. */
  screenId: string;
  group: Element | null;
  id: string;
  to: string;
  article: Article | null;
}

/** Les articles d'une fiche, et celui pour lequel elle est dessinée. */
function articlesFor(sheet: Screen, items: Opened[], said: Set<string>): { mine: Map<string, Article>; drawn: Article } | null {
  const here = items.filter((i): i is Opened & { article: Article } => i.to === sheet.id && i.screenId !== sheet.id && !!i.article);
  const mine = new Map<string, Article>();
  const add = (a: Article) => void (mine.has(a.id) || mine.set(a.id, a));
  here.forEach((i) => i.article.price && add(i.article));
  let drawn = mine.size > 1 ? [...mine.values()].find((a) => said.has(a.title)) : undefined;
  if (drawn) return { mine, drawn };

  // Sans prix, seule une liste où se trouve l'article dessiné compte : « Zoé vous suit » ne nomme pas une personne.
  mine.clear();
  const named = here.filter((i) => !i.article.price && said.has(i.article.title));
  drawn = named[0]?.article;
  if (!drawn) return null;
  const same = named.filter((i) => i.article.id === drawn!.id);
  // La même personne a une légende par liste (« En ligne », « Hier, 12 min ») : on garde celle que dit la fiche.
  const told = new Set(same.flatMap((i) => (i.article.detail !== undefined && said.has(i.article.detail) ? [i.group] : [])));
  const shown = !!drawn.initials && said.has(drawn.initials);
  for (const group of new Set([...told, ...same.map((i) => i.group)]))
    for (const { article } of here.filter((i) => i.group === group && !i.article.price)) {
      const { detail, initials, ...bare } = article;
      add({ ...bare, ...(told.has(group) && detail ? { detail } : {}), ...(shown ? { initials: initials ?? initialsOf(article.title) } : {}) });
    }
  return mine.size > 1 ? { mine, drawn: mine.get(drawn.id)! } : null;
}

export function articlesOf(design: Design): Articles {
  const pages = design.screens.filter((s) => !s.state);
  const out: Articles = { all: new Map(), sheets: new Map(), links: new Map() };
  const items = pages.flatMap((s) => {
    const parents = new Map<string, Element | null>();
    // Deux cartes côte à côte, puis deux autres : les lignes d'une grille sont une seule liste.
    walk(s.root, (e, parent) => void parents.set(e.id, parent?.type === "row" && !parent.scroll ? (parents.get(parent.id) ?? parent) : parent));
    return findItems(s.root).flatMap((i): (Opened & { title: string })[] => (i.to ? [{ screenId: s.id, group: parents.get(i.id) ?? null, id: i.id, to: i.to, title: i.title, article: articleIn(findById(s.root, i.id)!, i.title) }] : []));
  });

  const found: { sheet: Screen; drawn: string }[] = [];
  for (const sheet of pages) {
    const said = new Set<string>();
    walk(sheet.root, (e) => void said.add(cleanText(e.type === "header" ? e.title : e.type === "text" ? e.content : "")));
    const one = articlesFor(sheet, items, said);
    if (!one) continue;
    // Une personne a une discussion et une fiche : chacune apporte ce qu'elle dit d'elle.
    for (const a of one.mine.values()) {
      const known = out.all.get(a.id);
      out.all.set(a.id, !known ? a : a.price && !known.price ? { ...known, ...a } : a.price ? known : { ...a, ...known });
    }
    found.push({ sheet, drawn: one.drawn.id });
  }

  for (const { sheet, drawn: id } of found) {
    const drawn = out.all.get(id)!;
    const follows = new Set<string>();
    const carries = new Set<string>();
    let photo = false;
    const inside = new Set<string>();
    // Des articles proposés plus bas gardent leur nom et leur prix.
    for (const i of findItems(sheet.root, true)) if (i.to) walk(findById(sheet.root, i.id)!, (e) => void inside.add(e.id));
    walk(sheet.root, (e) => {
      if (inside.has(e.id)) return;
      if (e.type === "image" && !photo && drawn.image && (drawn.price || cleanText(e.alt).includes(drawn.title))) {
        photo = true;
        follows.add(e.id);
      }
      const to = actionOf(e)?.navigate;
      if (to !== undefined && to !== sheet.id && found.some((f) => f.sheet.id === to && f.drawn === id)) carries.add(e.id);
      const text = e.type === "header" ? e.title : e.type === "text" ? e.content : e.type === "button" ? e.label : "";
      const priced = !!drawn.price && PRICE.test(text);
      const same = [drawn.title, drawn.detail, drawn.initials].includes(cleanText(text));
      // La barre porte le nom de la page : elle reste liée à l'article même si son titre est réécrit.
      if ((e.type === "header" && !priced) || same || (priced && amountOf(text) === amountOf(drawn.price))) follows.add(e.id);
    });
    out.sheets.set(sheet.id, { drawn, follows, carries });
  }
  for (const i of items) {
    const id = idOf(i.title);
    if (!out.sheets.has(i.to) || !out.all.has(id)) continue;
    out.links.set(i.screenId, (out.links.get(i.screenId) ?? new Map<string, string>()).set(i.id, id));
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
  const said = cleanText(text);
  if (open.id === drawn.id) return text;
  if (said === drawn.title) return open.title;
  if (said === drawn.detail) return open.detail ?? "";
  if (said === drawn.initials) return open.initials ?? "";
  return open.price ? withAmount(text, amountOf(open.price)) : text;
}

/** L'écran tel qu'il s'ouvre pour un article. */
export function sheetFor(design: Design, screen: Screen, articleId: string | undefined): Screen {
  const { all, sheets } = articlesIn(design);
  const sheet = sheets.get(screen.id);
  const open = articleId === undefined ? undefined : openArticle(all, articleId);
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
