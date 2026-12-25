/**
 * Ce qu'un formulaire fait vraiment. « Nouveau contact » ajoute sa ligne à la
 * liste des contacts ; l'heure choisie, le montant tapé ou la personne ouverte
 * se retrouvent sur les pages d'après. Lu dans les écrans déjà dessinés : la
 * page d'après cite la réponse du dessin (« Jeudi 12 juin à 9 h 15 »), la
 * réponse donnée prend sa place. Tout est pur ; l'aperçu et chaque générateur
 * partent de ce même résultat. Voir docs/49-formulaires.md.
 */
import { articlesIn } from "./article";
import { behaviorOf, findItems, searchWords, type Choice } from "./behavior";
import { cartIn } from "./cart";
import { actionOf, screenLinks, type Action } from "./links";
import { amountOf, PRICE, withAmount } from "./money";
import { findById, walk } from "./tree";
import { isContainer, type Design, type Element, type ElementOf, type Screen } from "./types";

/** D'où vient une réponse : un choix, un champ, ou l'article de la fiche. */
export type Source = { choice: Choice } | { input: string } | { article: "title" | "price" };
export interface Answer {
  /** Nom sous lequel la réponse est gardée. */
  name: string;
  source: Source;
}
/** Un texte qui cite une réponse, et comment elle y est écrite. */
export interface Quote {
  name: string;
  drawn: string;
}
/** Une liste qui reçoit les lignes d'un formulaire. */
export interface Receiver {
  /** Écran du formulaire. */
  form: string;
  /** Les lignes ajoutées suivent ce dernier élément du dessin... */
  after: string;
  /** ... de ce conteneur. */
  into: string;
  /** Le lien des lignes dessinées, quand il mène à une fiche sans prix : chaque ligne ajoutée y ouvre la sienne. */
  opens?: Action;
}
/** Ce que le client dit de sa commande (nom, adresse, consigne), pour le serveur. */
export interface Detail {
  label: string;
  /** Une réponse de cet écran, ou celle gardée sous ce nom par une page d'avant. */
  from: Source | { kept: string };
}
export interface ScreenForms {
  /** Bouton qui valide → les réponses qu'il garde. */
  keeps: Map<string, Answer[]>;
  /** Bouton qui valide → ce qui fait la ligne ajoutée ; le premier champ est son titre. */
  adds: Map<string, Source[]>;
  /** Champs dont le texte sert. */
  inputs: Set<string>;
  /** Texte, bouton ou barre → les réponses citées. */
  quotes: Map<string, Quote[]>;
  receivers: Receiver[];
  /** Bouton qui paie → ce qui part avec la commande. Vide sans serveur. */
  details: Map<string, Detail[]>;
}

/** L'écran relit une réponse gardée par une page d'avant. */
export const readsKept = (f: ScreenForms): boolean => [...f.details.values()].some((all) => all.some((d) => "kept" in d.from));

export const NO_FORMS: ScreenForms = { keeps: new Map(), adds: new Map(), inputs: new Set(), quotes: new Map(), receivers: [], details: new Map() };

const FIELDS = new Set(["text", "email", "number"]);
/** Un formulaire qui crée quelque chose, et non un réglage qu'on enregistre. */
const CREATES = /(^|[^\p{L}])(ajout|nouve|cr[ée]e|invit|add|new|create)/iu;
/** Un numéro de carte ou de compte ne part jamais avec une commande. */
const SECRET = /(^|[^\p{L}])(carte|card|cvv|cvc|crypto\p{L}*|expir\p{L}*|iban|bic|rib)(?!\p{L})/iu;
const VERBS = /^(ajout|nouve|cree|enregistr|envoy|invit|add|new|create|save|pour|avec|mes|une)/;

const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const textOf = (el: Element): string => (el.type === "text" ? el.content : el.type === "button" ? el.label : el.type === "header" ? el.title : "");
/** Une réponse assez précise pour être reconnue ailleurs. */
const telling = (s: string) => /\p{L}{3}|\d/u.test(s);

/** Où `text` cite `drawn`, en mots entiers, tel que c'est écrit là. */
export function quoteIn(text: string, drawn: string): string | null {
  const parts = clean(drawn).split(" ").map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`(?<![\\p{L}\\p{N}])${parts.join("\\s+")}(?![\\p{L}\\p{N}])`, "u").exec(text)?.[0] ?? null;
}

/** Le même texte avec la réponse donnée. Un prix garde sa façon d'être écrit : « 80 » devient « 80,00 € ». */
export function sayAnswer(text: string, drawn: string, given: string | undefined): string {
  const said = given?.trim();
  if (!said) return text;
  if (!PRICE.test(drawn)) return text.replace(drawn, () => said);
  return /\d/.test(said) ? text.replace(drawn, () => withAmount(drawn, amountOf(`${said} €`))) : text;
}

/** Une ligne ajoutée : son titre, puis le reste. Un long numéro (carte, compte) ne garde que ses quatre derniers chiffres. */
export function lineOf(texts: string[]): string | null {
  const [title, ...rest] = texts.map((t) => t.trim().replace(/\s+/g, " ").replace(/\d(?:[ -]?\d){11,}/g, (n) => `•••• ${n.replace(/\D/g, "").slice(-4)}`));
  return title ? [title, rest.filter(Boolean).join(", ")].join("\n") : null;
}

export function formsOf(design: Design): Map<string, ScreenForms> {
  const pages = design.screens.filter((s) => !s.state);
  const page = new Map(pages.map((s) => [s.id, s]));
  const cart = cartIn(design);
  const articles = articlesIn(design);
  const behaviors = new Map(pages.map((s) => [s.id, behaviorOf(s)]));
  const out = new Map(pages.map((s): [string, ScreenForms] => [s.id, { keeps: new Map(), adds: new Map(), inputs: new Set(), quotes: new Map(), receivers: [], details: new Map() }]));
  const openers = new Map<string, { from: Screen; el: Element }[]>();
  for (const s of pages) for (const l of screenLinks(s.root)) if (l.to && l.to !== s.id && page.has(l.to)) openers.set(l.to, [...(openers.get(l.to) ?? []), { from: s, el: l.el }]);

  const fieldsOf = (s: Screen) => {
    const fields: ElementOf<"input">[] = [];
    walk(s.root, (e) => void (e.type === "input" && FIELDS.has(e.kind ?? "text") && behaviors.get(s.id)!.composer?.input !== e.id && fields.push(e)));
    return fields;
  };
  const choicesOf = (s: Screen) => behaviors.get(s.id)!.choices.filter((c) => !c.words && c.initial >= 0 && !cart?.screens.get(s.id)?.options.some((o) => o.id === c.id));
  /** Les boutons qui valident un écran. */
  const submitsOf = (s: Screen) => {
    const buttons: { id: string; to: string | null }[] = [];
    walk(s.root, (e) => {
      const a = actionOf(e);
      if (e.type !== "button" || !a || (e.variant ?? "primary") !== "primary" || cart?.screens.get(s.id)?.adds.has(e.id)) return;
      if (a.back) buttons.push({ id: e.id, to: null });
      else if (a.navigate !== undefined && a.navigate !== s.id && page.has(a.navigate)) buttons.push({ id: e.id, to: a.navigate });
    });
    return buttons;
  };

  /* Les lignes ajoutées */

  const wordsOf = (...texts: string[]) => texts.flatMap(searchWords).filter((w) => w.length > 3 && !VERBS.test(w)).map((w) => w.replace(/[sx]$/, ""));
  const barOf = (s: Screen) => {
    let title = "";
    walk(s.root, (e) => void (e.type === "header" && (title ||= e.title)));
    return title;
  };
  /** Les listes d'un écran : leur conteneur et leur dernier élément. */
  const listsOf = (s: Screen) => {
    const lists = new Map<string, { el: Element; after: string }>();
    const items = new Set(findItems(s.root, true).map((i) => i.id));
    const lines = cart?.screens.get(s.id)?.lines;
    walk(s.root, (e, parent) => {
      if (parent && parent.type !== "row" && items.has(e.id) && !lines?.has(e.id) && e.role !== "information") lists.set(parent.id, { el: parent, after: e.id });
    });
    return [...lists.values()];
  };
  const creates = (s: Screen): boolean => {
    let password = false;
    walk(s.root, (e) => void (password ||= e.type === "input" && e.kind === "password"));
    const fields = fieldsOf(s);
    const from = openers.get(s.id) ?? [];
    const submit = submitsOf(s).filter((b) => b.to === null || from.some((o) => o.from.id === b.to));
    if (password || !fields.length || submit.length !== 1) return false;
    const label = textOf(findById(s.root, submit[0].id)!);
    if (!CREATES.test(`${s.name} ${label}`)) return false;
    const about = new Set(wordsOf(s.name, label, barOf(s)));
    let best: { score: number; to: string; receiver: Receiver } | null = null;
    for (const { from: o, el } of from) {
      const order = new Map<string, number>();
      walk(o.root, (e) => void order.set(e.id, order.size));
      const lists = listsOf(o);
      const near = lists.filter((l) => order.get(l.after)! < order.get(el.id)!).at(-1);
      for (const l of lists) {
        const said = (...t: string[]) => wordsOf(...t).some((w) => about.has(w));
        const score = (said(l.el.role ?? "") ? 4 : 0) + (said(o.name, barOf(o)) ? 2 : 0) + (l === near ? 1 : 0);
        if (!best || score > best.score) best = { score, to: o.id, receiver: { form: s.id, after: l.after, into: l.el.id } };
      }
    }
    if (!best) return false;
    const { receivers } = out.get(best.to)!;
    if (receivers.some((r) => r.into === best.receiver.into)) return false;
    const link = articles.links.get(best.to)?.has(best.receiver.after) ? actionOf(findById(page.get(best.to)!.root, best.receiver.after)!) : undefined;
    const sheet = link?.navigate === undefined ? undefined : articles.sheets.get(link.navigate);
    receivers.push({ ...best.receiver, ...(sheet && !sheet.drawn.price ? { opens: link! } : {}) });
    const mine = out.get(s.id)!;
    mine.adds.set(submit[0].id, [...fields.map((f): Source => ({ input: f.id })), ...choicesOf(s).map((choice): Source => ({ choice }))]);
    fields.forEach((f) => mine.inputs.add(f.id));
    return true;
  };

  /* Les réponses qui suivent */

  for (const s of pages) {
    if (creates(s)) continue;
    const sheet = articles.sheets.get(s.id);
    const inputs = fieldsOf(s).flatMap((f) => (f.placeholder ? [{ name: `${s.id}/${f.id}`, drawn: clean(f.placeholder), source: { input: f.id } as Source }] : []));
    const sources = [
      ...inputs,
      ...choicesOf(s).map((choice) => ({ name: `${s.id}/${choice.id}`, drawn: clean(choice.labels[choice.initial]), source: { choice } as Source })),
      ...(sheet ? (["title", "price"] as const).map((part) => ({ name: `${s.id}/${part}`, drawn: clean(sheet.drawn[part]), source: { article: part } as Source })) : []),
    ].filter((a) => telling(a.drawn));
    if (!sources.length) continue;

    /** Les textes d'un écran qui peuvent citer une réponse. */
    const texts = (p: Screen): { el: Element; path: Element[] }[] => {
      const own = cart?.screens.get(p.id);
      const follows = articles.sheets.get(p.id)?.follows;
      const links = articles.links.get(p.id);
      const found: { el: Element; path: Element[] }[] = [];
      const visit = (el: Element, path: Element[]) => {
        // Une ligne du panier, ou une carte qui ouvre une autre fiche, parle d'autre chose.
        if (own?.lines.has(el.id) || links?.has(el.id)) return;
        if (textOf(el) && !follows?.has(el.id) && !own?.totals.has(el.id) && !own?.fees.has(el.id) && !own?.receipts.has(el.id) && !own?.follows.has(el.id)) found.push({ el, path });
        if (isContainer(el)) el.children.forEach((c) => visit(c, [...path, el]));
      };
      visit(p.root, []);
      return found;
    };
    const quote = (p: Screen, el: Element, a: { name: string; drawn: string }): boolean => {
      const drawn = quoteIn(textOf(el), a.drawn);
      if (drawn === null) return false;
      const { quotes } = out.get(p.id)!;
      const known = quotes.get(el.id) ?? [];
      if (known.some((q) => q.name === a.name)) return true;
      // Deux réponses ne se disputent pas le même mot.
      if (known.some((q) => q.drawn.includes(drawn) || drawn.includes(q.drawn))) return false;
      quotes.set(el.id, [...known, { name: a.name, drawn }]);
      return true;
    };

    for (const button of submitsOf(s)) {
      // Les pages qui suivent, jusqu'à un retour dans les onglets.
      const after = new Set<string>(button.to === null ? (openers.get(s.id) ?? []).map((o) => o.from.id) : [button.to]);
      if (button.to !== null)
        for (const id of after) {
          let tabs = false;
          walk(page.get(id)!.root, (e) => void (tabs ||= e.type === "tabbar"));
          if (!tabs) for (const next of submitsOf(page.get(id)!)) if (next.to !== null && next.to !== s.id) after.add(next.to);
        }
      // En revenant sur ses pas, seul ce qu'on a tapé remplace ce qui était écrit.
      const asked = button.to === null ? inputs.filter((a) => telling(a.drawn)) : sources;
      const kept = new Set<string>();
      const said = new Map<string, { page: string; a: (typeof sources)[number] }[]>();
      for (const id of after)
        for (const { el } of texts(page.get(id)!))
          for (const a of asked)
            if (quote(page.get(id)!, el, a)) {
              kept.add(a.name);
              said.set(clean(textOf(el)), [...(said.get(clean(textOf(el))) ?? []), { page: id, a }]);
            }
      // Le rappel d'une de ces pages (« Prochain rendez-vous ») dit la même chose qu'elle.
      for (const p of pages) {
        if (p === s || after.has(p.id)) continue;
        for (const { el, path } of texts(p))
          for (const { page: id, a } of said.get(clean(textOf(el))) ?? []) if (path.some((e) => actionOf(e)?.navigate === id)) quote(p, el, a);
      }
      if (!kept.size) continue;
      const mine = out.get(s.id)!;
      mine.keeps.set(button.id, asked.filter((a) => kept.has(a.name)).map(({ name, source }) => ({ name, source })));
      for (const a of asked) if (kept.has(a.name) && "input" in a.source) mine.inputs.add(a.source.input);
    }
  }

  /* Ce qui part avec la commande */

  if (design.services && cart) {
    /** Les pages où mènent des liens, sans passer par `without`. */
    const reach = (start: string, next: (s: Screen) => (string | null | undefined)[], without?: string) => {
      const seen = new Set(start === without ? [] : [start]);
      for (const id of seen) for (const to of next(page.get(id)!)) if (to && to !== without && page.has(to)) seen.add(to);
      return seen;
    };
    const from = [...cart.screens].find(([, on]) => on.lines.size)![0];
    const steps = reach(from, (s) => (cart.screens.get(s.id)!.pays.size ? [] : submitsOf(s).map((b) => b.to)));
    for (const p of pages) {
      const { pays } = cart.screens.get(p.id)!;
      if (!pays.size) continue;
      // Une page qu'on peut éviter avant de payer ne dit rien de sûr.
      const before = [...steps].filter((id) => id !== p.id && !cart.screens.get(id)!.pays.size && !reach(pages[0].id, (s) => screenLinks(s.root).map((l) => l.to), id).has(p.id));
      const labels = new Set<string>();
      const all: Detail[] = [];
      for (const s of [...before.map((id) => page.get(id)!), p]) {
        const asked = [
          ...fieldsOf(s).map((f) => ({ id: f.id, label: f.label || f.placeholder || f.role || "", source: { input: f.id } as Source })),
          ...choicesOf(s).map((choice) => ({ id: choice.id, label: choiceLabel(s, choice.id), source: { choice } as Source })),
        ].filter((a) => a.label && !SECRET.test(a.label));
        const mine = out.get(s.id)!;
        const named = asked.map((a) => {
          const text = clean(a.label).slice(0, 80);
          let label = text;
          for (let n = 2; labels.has(label); n++) label = `${text} ${n}`;
          labels.add(label);
          if ("input" in a.source) mine.inputs.add(a.source.input);
          return { ...a, label, name: `${s.id}/${a.id}` };
        });
        all.push(...named.map(({ label, name, source }): Detail => ({ label, from: s === p ? source : { kept: name } })));
        if (s === p || !named.length) continue;
        for (const b of submitsOf(s)) {
          const kept = mine.keeps.get(b.id) ?? [];
          mine.keeps.set(b.id, [...kept, ...named.filter((a) => !kept.some((k) => k.name === a.name)).map(({ name, source }) => ({ name, source }))]);
        }
      }
      if (all.length) for (const id of pays) out.get(p.id)!.details.set(id, all.slice(0, 30));
    }
  }
  return out;
}

/** Comment un choix s'appelle : son rôle, sinon le texte juste au-dessus. */
function choiceLabel(s: Screen, id: string): string {
  let label = "";
  walk(s.root, (e, parent) => {
    if (e.id !== id) return;
    const before = parent && isContainer(parent) ? parent.children[parent.children.indexOf(e) - 1] : undefined;
    label = e.role || (before?.type === "text" ? before.content : "");
  });
  return label && label[0].toUpperCase() + label.slice(1);
}

const known = new WeakMap<Design, Map<string, ScreenForms>>();
/** Une lecture suffit pour tous les écrans d'un design. */
export function formsIn(design: Design): Map<string, ScreenForms> {
  let f = known.get(design);
  if (!f) known.set(design, (f = formsOf(design)));
  return f;
}
