/**
 * États d'un écran (étape 14) : ce qu'il montre pendant le chargement, quand
 * il est vide, ou quand quelque chose échoue. On les oublie souvent : ici,
 * [`neededStates`] dit lesquels manquent et pourquoi, [`createStates`] les
 * dessine à partir de l'écran, sans IA.
 *
 * Un état est un écran du design, relié au sien par `state` : on le retouche
 * comme les autres, et Claude Code sait que ce n'est pas une page de plus.
 */
import type { ScreenState } from "@wordmobile/schema";
import { readable } from "../check/color";
import { TokenPicker } from "./catalog";
import { PRICE, screenKind, type Kind } from "./pages";
import { resolveFont, resolveSize } from "./tokens";
import { allIds, contentArea, mapById, walk } from "./tree";
import { isContainer, type Container, type Design, type Element, type Screen, type Tokens } from "./types";

export type StateKind = ScreenState["kind"];
export const STATE_KINDS: readonly StateKind[] = ["loading", "empty", "error"];
export const STATE_NAMES: Record<StateKind, string> = { loading: "chargement", empty: "vide", error: "erreur" };

/* ---------- Écrans et états ---------- */

/** L'écran dont `screen` est un état, sinon lui-même. */
export function baseOf(design: Design, screen: Screen): Screen {
  return (screen.state && design.screens.find((s) => s.id === screen.state!.of)) || screen;
}

export function statesOf(design: Design, id: string): Partial<Record<StateKind, Screen>> {
  const out: Partial<Record<StateKind, Screen>> = {};
  for (const s of design.screens) if (s.state?.of === id) out[s.state.kind] = s;
  return out;
}

/** Une liste d'écrans reste lisible : les états ne se montrent qu'avec le leur. */
export function isListed(open: Screen | undefined, s: Screen): boolean {
  return !s.state || s.state.of === (open?.state?.of ?? open?.id);
}

/** Retire un écran ; ses états partent avec lui, ils n'ont plus de sens seuls. */
export function withoutScreen(design: Design, id: string): Design {
  return { ...design, screens: design.screens.filter((s) => s.id !== id && s.state?.of !== id) };
}

/** Range un écran comme état d'un autre, juste après lui et ses autres états. */
export function placeState(design: Design, screen: Screen, state: ScreenState): { design: Design; index: number } | null {
  const base = design.screens.findIndex((s) => s.id === state.of);
  if (base < 0 || design.screens[base].state || statesOf(design, state.of)[state.kind]) return null;
  const ids = new Set(design.screens.map((s) => s.id));
  const wanted = `${state.of}-${state.kind}`;
  let id = wanted;
  for (let n = 2; ids.has(id); n++) id = `${wanted}-${n}`;
  const { name, device, theme } = design.screens[base];
  const added: Screen = { id, name: `${name} · ${STATE_NAMES[state.kind]}`, device, ...(theme ? { theme } : {}), state: { ...state }, root: screen.root };
  const index = design.screens.reduce((at, s, i) => (s.id === state.of || s.state?.of === state.of ? i + 1 : at), 0);
  return { design: { ...design, screens: [...design.screens.slice(0, index), added, ...design.screens.slice(index)] }, index };
}

/* ---------- Ce qui manque ---------- */

/** Rien à charger : le contenu est écrit dans l'application. */
const STATIC: ReadonlySet<Kind> = new Set<Kind>(["settings", "help", "info", "menu", "paid", "done", "share", "plans", "filter"]);
const FORMS: ReadonlySet<Kind> = new Set<Kind>(["login", "signup", "forgot", "checkout", "form"]);
/** Une liste qui peut n'avoir rien dedans. */
const LISTS: ReadonlySet<Kind> = new Set<Kind>(["cart", "orders", "favorites", "notifications", "messages", "catalog", "search"]);
const DATA: ReadonlySet<Kind> = new Set<Kind>(["dashboard", "product", "profile", "categories", "chat"]);

const isChrome = (el: Element) => el.type === "header" || el.type === "tabbar" || (el.type === "input" && el.kind === "search");

const some = (root: Element, test: (el: Element) => boolean): boolean => {
  let found = false;
  walk(root, (el) => void (found ||= test(el)));
  return found;
};

/** Même construction : deux cartes de produit, deux lignes de messages. */
const shape = (el: Element): string => (isContainer(el) ? `${el.type}(${el.children.map((c) => c.type).join()})` : el.type);

interface Run {
  parent: Container;
  at: number;
}

/** La première suite d'éléments construits pareil, donc remplie par des données. */
function findRun(el: Element): Run | null {
  if (!isContainer(el)) return null;
  const at = el.children.findIndex((c, i) => {
    const next = el.children[i + 1];
    if (!next || !isContainer(c) || !c.children.length || shape(c) !== shape(next)) return false;
    // Des lignes de menu (icône, libellé) ne viennent pas du réseau ; une photo, un prix ou un nombre, si.
    return some(c, (e) => e.type === "image" || (e.type === "text" && (PRICE.test(e.content) || /\d/.test(e.content))));
  });
  if (at >= 0) return { parent: el, at };
  for (const c of el.children) {
    const run = findRun(c);
    if (run) return run;
  }
  return null;
}

const isForm = (root: Element) => some(root, (e) => e.type === "input" && e.kind !== "search") && some(root, (e) => e.type === "button");

/** Les états dont l'écran a besoin, avec la raison ; un état n'en a pas lui-même. */
export function expectedStates(screen: Screen): Partial<Record<StateKind, string>> {
  if (screen.state) return {};
  const kind = screenKind(screen);
  if (kind && STATIC.has(kind)) return {};
  if (kind && LISTS.has(kind)) return { loading: "Sa liste met un moment à arriver.", empty: "Il peut n'y avoir encore rien à montrer.", error: "Sans réseau, la liste n'arrive pas." };
  if ((kind && FORMS.has(kind)) || (!kind && isForm(screen.root))) return { error: "L'envoi peut être refusé : un champ à corriger, un paiement qui échoue." };
  const visual = some(screen.root, (e) => e.type === "chart" || e.type === "table");
  // Une fiche porte le nom de son produit : on la reconnaît à sa photo et à son prix.
  const sheet = some(screen.root, (e) => e.type === "image") && some(screen.root, (e) => e.type === "text" && PRICE.test(e.content));
  if ((kind && DATA.has(kind)) || visual || sheet || findRun(screen.root)) return { loading: "Son contenu met un moment à arriver.", error: "Sans réseau, son contenu n'arrive pas." };
  return {};
}

export interface Needed {
  screen: Screen;
  kind: StateKind;
  why: string;
}

/** Tous les états qui manquent au design, écran par écran. */
export function neededStates(design: Design): Needed[] {
  return design.screens.flatMap((screen) => {
    const has = statesOf(design, screen.id);
    const wanted = expectedStates(screen);
    return STATE_KINDS.flatMap((kind) => (wanted[kind] && !has[kind] ? [{ screen, kind, why: wanted[kind] }] : []));
  });
}

/* ---------- Création ---------- */

/** Copie sans ce qui n'appartient qu'à l'écran d'origine : notes et animations d'arrivée. */
function plain<T extends Element>(el: T): T {
  const { notes: _, motion: __, ...rest } = el;
  if (isContainer(rest as Element)) (rest as unknown as Container).children = (rest as unknown as Container).children.map(plain);
  return structuredClone(rest) as T;
}

const PULSE = { duration: 800, easing: "ease-in-out" } as const;

class Builder {
  private taken: Set<string>;
  private t: TokenPicker;
  private kind: Kind | undefined;

  constructor(
    private design: Design,
    private tokens: Tokens,
    private base: Screen,
  ) {
    this.taken = allIds(base.root);
    this.t = new TokenPicker(tokens);
    this.kind = screenKind(base);
  }

  private id(name: string): string {
    let id = name;
    for (let n = 2; this.taken.has(id); n++) id = `${name}-${n}`;
    this.taken.add(id);
    return id;
  }

  private text(id: string, content: string, variant: string, color: string): Element {
    const font = this.t.font(variant);
    return { id: this.id(id), type: "text", content, ...(font ? { variant: font } : {}), style: { color } } as Element;
  }

  /* Chargement : la même mise en page, en blocs gris qui pulsent. */

  /** Bloc gris à la place d'un élément, avec son id et sa taille. */
  private block(el: Element, size: { width?: number | string; height: number | string; radius?: number | string }): Element {
    const s = el.style ?? {};
    const keep = Object.fromEntries((["margin", "flex"] as const).flatMap((k) => (s[k] === undefined ? [] : [[k, s[k]]])));
    return { id: el.id, type: "row", role: "bloc de chargement", style: { ...keep, bg: this.t.color("muted", "#808080"), opacity: 0.2, radius: this.t.radius("sm", 8), ...size }, children: [] } as Element;
  }

  private bones(el: Element, narrow = false): Element {
    if (isChrome(el)) return plain(el);
    const s = el.style ?? {};
    const box = (height: number) => ({ height: s.height ?? height, ...(s.width === undefined ? {} : { width: s.width }), ...(s.radius === undefined ? {} : { radius: s.radius }) });
    switch (el.type) {
      case "text": {
        // Un texte vide est un trait dessiné : une barre de graphique garde sa hauteur et suit sa colonne.
        if (!el.content) return this.block(el, box(8));
        const size = resolveFont(this.tokens, el.variant ?? "font.body")?.size ?? 16;
        const width = Math.round(Math.min(narrow ? 90 : 220, Math.max(size, el.content.length * size * 0.5)));
        return this.block(el, { height: size, ...(s.flex === undefined ? { width } : {}) });
      }
      case "icon": {
        const size = resolveSize(this.tokens, el.size) ?? 24;
        return this.block(el, { width: size, height: size, radius: size / 2 });
      }
      case "image":
        return this.block(el, box(160));
      case "button":
        return this.block(el, { ...box(48), ...(narrow && s.width === undefined && s.flex === undefined ? { width: 90 } : {}) });
      case "input":
        return this.block(el, box(48));
      case "table":
        return this.block(el, box(40 * Math.min(8, el.rows.length + 1)));
      default: {
        if (!isContainer(el)) return this.block(el, box(190));
        // Une barre de progression : une seule barre grise, sans le détail.
        if (el.children.length && el.children.every((c) => c.type === "text" && !c.content)) return this.block(el, box(8));
        const { action: _, ...rest } = plain(el) as Container & { action?: unknown };
        // Une bannière vive attire l'œil alors qu'elle n'a encore rien à dire.
        if (rest.style?.bg === "color.primary") rest.style = { ...rest.style, bg: this.t.color("surface", "#FFFFFF") };
        return { ...rest, children: el.children.map((c) => this.bones(c, narrow || el.type === "row")) } as Element;
      }
    }
  }

  /** La pulsation porte sur ce qui charge ; barres et recherche restent fixes. */
  private pulse(el: Element): Element {
    if (isChrome(el) || !isContainer(el)) return el;
    if (some(el, isChrome)) return { ...el, children: el.children.map((c) => this.pulse(c)) } as Element;
    return { ...el, motion: { loop: { effect: "pulse", timing: "motion.pulse" } } } as Element;
  }

  loading(): Element {
    return this.pulse(this.bones(this.base.root));
  }

  /* Vide et erreur : un message à la place du contenu. */

  private message(name: string, role: string, icon: string, title: string, detail: string, button?: Element): Element {
    const muted = this.t.color("muted", "#6B7280");
    return {
      id: this.id(name), type: "column", role, gap: this.t.space(3), align: "center",
      style: { padding: this.t.space(6) },
      children: [
        { id: this.id(`${name}-icon`), type: "icon", name: icon, size: 48, style: { color: muted } } as Element,
        this.text(`${name}-title`, title, "subtitle", this.t.color("text", "#111827")),
        this.text(`${name}-text`, detail, "body", muted),
        ...(button ? [button] : []),
      ],
    } as Element;
  }

  private button(id: string, label: string, navigate: string, transition?: "none"): Element {
    return { id: this.id(id), type: "button", label, variant: "primary", action: { navigate, ...(transition ? { transition } : {}) }, style: { radius: this.t.radius("md", 12) } } as Element;
  }

  /**
   * L'écran avec `message` à la place de ses données. Ce qui précède et que
   * `keep` accepte reste ; ce qui suit (total, bouton Payer) part, sauf la
   * barre d'onglets.
   */
  private instead(message: Element, keep: (el: Element) => boolean): Element {
    const { root } = this.base;
    let run = findRun(root);
    // Une rangée, une carte ou une liste séparée par des traits s'efface en entier.
    while (run && run.parent !== root && run.parent.type !== "column") {
      const child: Container = run.parent;
      let up: Run | null = null;
      walk(root, (el) => {
        const at = isContainer(el) ? el.children.indexOf(child) : -1;
        if (at >= 0) up = { parent: el as Container, at };
      });
      run = up;
    }
    const area = contentArea(root) as Container;
    const parent = run?.parent ?? area;
    const at = run ? run.at : parent.children.findIndex((c) => !isChrome(c) && !(c.type === "text" && c.variant === "font.title"));
    const cut = at < 0 ? parent.children.length : at;
    const build = (el: Element): Element => {
      const box = el as Container;
      const here = el === parent;
      const i = here ? cut : box.children.findIndex((c) => some(c, (e) => e === parent));
      const before = box.children.slice(0, i).filter(keep).map(plain);
      const after = box.children.slice(i).filter((c) => c.type === "tabbar").map(plain);
      return { ...plain({ ...el, children: [] } as unknown as Element), children: [...before, here ? message : build(box.children[i]), ...after] } as Element;
    };
    return build(root);
  }

  /** Où envoyer quelqu'un qui n'a rien ici : là où il y a de quoi faire. */
  private elsewhere(): Screen | undefined {
    const pages = this.design.screens.filter((s) => !s.state && s.id !== this.base.id);
    return pages.find((s) => screenKind(s) === "catalog") ?? pages.find((s) => screenKind(s) === "home") ?? (this.base === this.design.screens[0] ? undefined : pages[0]);
  }

  empty(): Element {
    const words: Partial<Record<Kind, [string, string, string]>> = {
      cart: ["cart", "Votre panier est vide", "Ajoutez un produit pour commencer."],
      orders: ["inbox", "Aucune commande", "Vos achats apparaîtront ici."],
      favorites: ["heart", "Aucun favori", "Vos coups de cœur apparaîtront ici."],
      notifications: ["bell", "Aucune notification", "Vous êtes à jour."],
      messages: ["mail", "Aucun message", "Vos discussions apparaîtront ici."],
      search: ["search", "Aucun résultat", "Essayez avec un autre mot."],
      catalog: ["search", "Rien à afficher", "Essayez avec un autre filtre."],
    };
    const [icon, title, detail] = (this.kind && words[this.kind]) ?? ["inbox", "Rien pour l'instant", "Le contenu apparaîtra ici."];
    const to = this.kind === "search" || this.kind === "notifications" ? undefined : this.elsewhere();
    const button = to && this.button("empty-cta", `Voir « ${[...to.name].slice(0, 24).join("")} »`, to.id);
    // « 3 articles » ne va plus.
    return this.instead(this.message("empty", "état vide", icon, title, detail, button), (el) => !(el.type === "text" && /\d/.test(el.content)));
  }

  error(): Element {
    const wanted = expectedStates(this.base);
    if (wanted.error && !wanted.loading) return this.refused();
    return this.instead(this.message("error", "état d'erreur", "refresh", "Chargement impossible", "Vérifiez votre connexion.", this.button("retry", "Réessayer", this.base.id, "none")), (el) => isChrome(el) || (el.type === "text" && el.variant === "font.title"));
  }

  /** Formulaire refusé : tout reste rempli, un message dit quoi corriger. */
  private refused(): Element {
    const detail = this.kind === "login" ? "E-mail ou mot de passe incorrect." : this.kind === "checkout" ? "Paiement refusé. Essayez une autre carte." : "Corrigez le champ signalé, puis réessayez.";
    const color = errorColor(this.tokens);
    const banner = {
      id: this.id("error"), type: "row", role: "message d'erreur", gap: this.t.space(2), align: "center",
      style: { bg: this.t.color("surface", "#FFFFFF"), borderWidth: 1, borderColor: color, radius: this.t.radius("md", 12), padding: this.t.space(3) },
      children: [{ id: this.id("error-icon"), type: "icon", name: "close", size: 20, style: { color } }, { ...this.text("error-text", detail, "body", color), style: { color, flex: 1 } }],
    } as Element;
    let done = false;
    const visit = (el: Element): Element => {
      if (!isContainer(el)) return el;
      const at = done ? -1 : el.children.findIndex((c) => c.type === "input" && c.kind !== "search");
      if (at < 0 || el.type === "row") return { ...el, children: el.children.map(visit) } as Element;
      done = true;
      // Un refus global (connexion, paiement) ne désigne pas un champ précis.
      const hint = this.kind === "login" || this.kind === "checkout" ? [] : [this.text("field-error", "Vérifiez ce champ.", "caption", color)];
      return { ...el, children: [...el.children.slice(0, at), banner, el.children[at], ...hint, ...el.children.slice(at + 1)] } as Element;
    };
    const root = visit(plain(this.base.root));
    if (done) return root;
    const area = contentArea(root);
    return mapById(root, area.id, (el) => ({ ...el, children: [banner, ...(el as Container).children] }) as Element);
  }
}

function errorColor(tokens: Tokens): string {
  return `color.${["danger", "error"].find((n) => Object.hasOwn(tokens.color, n)) ?? "danger"}`;
}

/** Un rouge lisible sur une carte comme sur le fond de l'écran. */
function danger(colors: Record<string, string>): string {
  return ["surface", "background"].reduce((red, name) => readable(red, colors[name] ?? "#FFFFFF", 4.5) ?? red, "#DC2626");
}

/** Ajoute seulement les tokens dont l'état a besoin et que le design n'a pas. */
function tokensFor(tokens: Tokens, kind: StateKind, base: Screen): Tokens {
  if (kind === "loading") return tokens.motion && Object.hasOwn(tokens.motion, "pulse") ? tokens : { ...tokens, motion: { ...tokens.motion, pulse: PULSE } };
  const wanted = expectedStates(base);
  if (kind !== "error" || !wanted.error || wanted.loading || Object.hasOwn(tokens.color, errorColor(tokens).slice(6))) return tokens;
  const next = { ...tokens, color: { ...tokens.color, danger: danger(tokens.color) } };
  if (tokens.dark) next.dark = { ...tokens.dark, color: { ...tokens.dark.color, danger: danger({ ...tokens.color, ...tokens.dark.color }) } };
  return next;
}

export interface CreatedStates {
  design: Design;
  added: Screen[];
}

/**
 * Dessine des états à partir de leur écran. Ceux qui existent déjà ne sont pas
 * refaits. Le design donné n'est pas modifié.
 */
export function createStates(design: Design, wanted: readonly { screenId: string; kind: StateKind }[]): CreatedStates {
  let next = design;
  const added: Screen[] = [];
  for (const { screenId, kind } of wanted) {
    const base = next.screens.find((s) => s.id === screenId);
    if (!base || base.state || statesOf(next, screenId)[kind]) continue;
    const tokens = tokensFor(next.tokens, kind, base);
    const root = new Builder(next, tokens, base)[kind]();
    const placed = placeState({ ...next, tokens }, { ...base, root }, { of: screenId, kind });
    if (!placed) continue;
    next = placed.design;
    added.push(next.screens[placed.index]);
  }
  return { design: next, added };
}

/** Demande à l'IA pour dessiner un état. Hors ligne, elle attend dans le panneau et peut être retouchée. */
export function statePrompt(base: Screen, kind: StateKind): string {
  const what: Record<StateKind, string> = {
    loading: "pendant que son contenu arrive : même mise en page, des blocs gris qui pulsent à la place du contenu, sans texte inventé",
    empty: "quand il n'y a encore rien à montrer : une illustration simple, un titre, une phrase qui dit quoi faire et un bouton",
    error: "quand le chargement ou l'envoi échoue : un message clair, sans jargon, et un bouton « Réessayer »",
  };
  return `L'état « ${STATE_NAMES[kind]} » de l'écran « ${[...base.name].slice(0, 80).join("")} », ${what[kind]}. Garde la barre de titre et les onglets de l'écran.`;
}
