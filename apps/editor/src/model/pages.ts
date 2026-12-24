/**
 * Des pages derrière tous les boutons : trouve ce qui se touche sans mener
 * nulle part ([`missingLinks`]), puis crée ou retrouve l'écran voulu et pose
 * le lien ([`createPages`]).
 *
 * Sans IA, donc gratuit et immédiat : le libellé, l'icône et l'écran de départ
 * disent quelle page il faut (« Voir les offres » : une liste ; un panier : le
 * panier, puis la commande). Les pages créées reprennent les tokens et la
 * barre d'onglets du design, et tous leurs boutons mènent quelque part aussi.
 */
import { fold, TokenPicker } from "./catalog";
import { choiceOf, headerToggle, pickOf } from "./behavior";
import { actionOf, iconOf, type Action } from "./links";
import { findById, walk } from "./tree";
import { isContainer, type Design, type Element, type ElementOf, type Screen } from "./types";

/* ---------- Ce qui ne mène nulle part ---------- */

export interface Missing {
  screen: Screen;
  el: Element;
  /** Onglet, ou icône de barre de titre, qui n'a pas de lien. */
  tab?: number;
  icon?: number;
  /** Texte montré à la personne. */
  label: string;
}

const inside = (el: Element, test: (e: Element) => boolean): Element | undefined => {
  let found: Element | undefined;
  walk(el, (e) => {
    if (e !== el && !found && test(e)) found = e;
  });
  return found;
};

const textsOf = (el: Element): string[] => {
  const out: string[] = [];
  walk(el, (e) => void (e.type === "text" && e.content.trim() && out.push(e.content.trim())));
  return out;
};

/** Le nom d'une ligne : le premier vrai mot, pas les initiales. */
const nameIn = (texts: string[]) => texts.find((t) => /\p{L}{3}/u.test(t)) ?? texts[0];
/** Plus, moins, retirer : la ligne se modifie, elle n'ouvre rien. */
const EDITS = new Set(["plus", "add", "minus", "trash", "x", "close"]);

const pressed = (el: Element) => !!el.motion && "press" in el.motion && !!el.motion.press;

/** Une carte ou une ligne qui se touche en entier : elle rétrécit au toucher, ou son rôle le dit. */
function isTouchBlock(el: Element): boolean {
  if (el.type !== "card" && el.type !== "row") return false;
  if (!pressed(el) && !/^(carte|ligne de liste|tuile|card|list item|tile)\b/.test(fold(el.role ?? ""))) return false;
  return !inside(el, (e) => (e.type === "icon" && EDITS.has(e.name)) || e.type === "button" || e.type === "input" || e.type === "tabbar" || !!actionOf(e) || isTouchBlock(e));
}

function missingIn(screen: Screen): Missing[] {
  const out: Missing[] = [];
  const visit = (el: Element) => {
    // Des filtres, des lignes à choisir et un cœur de fiche marchent sans page (behavior.ts).
    if (actionOf(el) || choiceOf(el) || pickOf(el)) return;
    if (el.type === "button") out.push({ screen, el, label: el.label || el.icon || el.id });
    else if (el.type === "tabbar") el.tabs.forEach((t, tab) => t.action || out.push({ screen, el, tab, label: t.label }));
    else if (el.type === "header") el.actions?.forEach((a, icon) => typeof a === "string" && a && !headerToggle(el, icon) && out.push({ screen, el, icon, label: a }));
    else if (el.type === "icon" || el.type === "image") {
      if (pressed(el) || /^(bouton|button)\b/.test(fold(el.role ?? ""))) out.push({ screen, el, label: el.type === "icon" ? el.name : el.alt });
    } else if (isTouchBlock(el)) out.push({ screen, el, label: nameIn(textsOf(el)) ?? el.id });
    else if (isContainer(el)) el.children.forEach(visit);
  };
  visit(screen.root);
  return out;
}

/** Tout ce qui se touche sans rien ouvrir, écran par écran. */
export function missingLinks(design: Design): Missing[] {
  return design.screens.flatMap(missingIn);
}

/* ---------- Quelle page pour quel bouton ---------- */

export type Kind =
  | "home" | "login" | "signup" | "forgot" | "cart" | "checkout" | "paid" | "done" | "orders" | "favorites" | "notifications" | "messages" | "chat"
  | "settings" | "profile" | "filter" | "search" | "categories" | "plans" | "dashboard" | "share" | "menu" | "help"
  // Une page par titre, et non une seule pour toute l'application :
  | "catalog" | "form" | "info" | "product" | "detail";

const TITLED: ReadonlySet<Kind> = new Set<Kind>(["catalog", "form", "info", "product", "detail"]);
const MODAL: ReadonlySet<Kind> = new Set<Kind>(["login", "signup", "filter", "form", "share", "menu"]);

const TITLES: Record<Kind, string> = {
  home: "Accueil", login: "Connexion", signup: "Créer un compte", forgot: "Mot de passe oublié", cart: "Panier", checkout: "Paiement", paid: "Paiement confirmé", done: "C'est fait",
  orders: "Mes commandes", favorites: "Favoris", notifications: "Notifications", messages: "Messages", chat: "Discussion", settings: "Paramètres", profile: "Profil", filter: "Filtres",
  search: "Recherche", categories: "Catégories", plans: "Abonnements", dashboard: "Tableau de bord", share: "Partager", menu: "Menu", help: "Aide",
  catalog: "Catalogue", form: "Ajouter", info: "En savoir plus", product: "Produit", detail: "Détail",
};

/** Dans l'ordre : la première règle qui reconnaît le libellé gagne. Libellés sans accents ni majuscules. */
const RULES: [Kind | "next", RegExp][] = [
  ["home", /^(accueil|home|retour a l'accueil|back to home)$/],
  ["login", /deconnect|deconnexion|log ?out|sign ?out/],
  ["forgot", /(mot de passe|password).*(oubli|perdu)|(oubli|forgot|reset).*(mot de passe|password)/],
  ["signup", /(creer|ouvrir) (un|mon) compte|s'inscrire|inscription|sign ?up|register|create (an )?account/],
  ["login", /se connecter|connexion|\blog ?in\b|sign ?in|deja un compte/],
  ["paid", /(commande|paiement|achat) (est )?(confirme|accepte)|order confirmed|payment (confirmed|successful)/],
  ["checkout", /(valider|finaliser).*(panier|commande)|passer (la |ma )?commande|\bcommander\b|check ?out|\bpayer\b|\bpaiement\b|acheter|\bbuy\b|\bpay(ment)?\b/],
  ["cart", /\bpanier\b|\bcart\b/],
  ["orders", /\bcommandes\b|\borders\b|mes achats/],
  ["done", /^(confirm|valider|envoyer|enregistrer|sauvegarder|terminer|publier|submit|save|send|done|finish|merci|c'est fait)/],
  ["favorites", /favori|wishlist|envies|\blikes?\b/],
  ["notifications", /notification|alertes?\b/],
  ["chat", /\bchat\b|discuter|discussion|assistant|poser une question|\bask\b/],
  ["messages", /\bmessages?\b|conversations?|inbox|boite de reception/],
  ["form", /(modifier|editer|edit)\b/],
  ["settings", /parametres|reglages|settings|preferences/],
  ["profile", /\bprofile?\b|mon compte|^compte$|^account$|mon espace/],
  ["filter", /filtr|\btrier\b|\bfilter|\bsort\b/],
  ["search", /recherch|chercher|\bsearch\b|explore/],
  ["categories", /categor|rayons|collections?\b/],
  ["plans", /tarifs?\b|abonn|premium|pricing|upgrade|subscri|essai gratuit|free trial|\bplans\b/],
  ["dashboard", /tableau de bord|dashboard|statisti|\bstats\b|analytics|rapports?\b/],
  ["share", /partag|\bshare\b/],
  ["menu", /^(menu|plus|more)$/],
  ["help", /\baide\b|\bhelp\b|\bfaq\b|support|contact/],
  ["form", /^(\+ ?)?(ajouter|creer|nouveau|nouvelle|new|add|create)\b/],
  ["info", /en savoir plus|learn more|conditions|confidentialite|privacy|terms|a propos|\babout\b|mentions legales/],
  ["product", /^(produit|product)$|(detail|fiche)s? (du |de |d')?(produit|article)|product (page|detail)/],
  ["catalog", /offres?\b|produits\b|products\b|boutique|catalogue?|nouveautes|promo|soldes|voir tout|tout voir|see all|view all|\bshop\b|\bdeals?\b|ventes\b|resultats/],
  ["next", /^(commencer|continuer|suivant|demarrer|c'est parti|get started|continue|next|start)\b/],
];

const ICONS: Record<string, Kind> = {
  home: "home", house: "home", user: "profile", profile: "profile", account: "profile", cart: "cart", "shopping-cart": "cart", bag: "cart", "shopping-bag": "cart",
  heart: "favorites", favorite: "favorites", star: "favorites", bell: "notifications", notifications: "notifications", settings: "settings", gear: "settings",
  search: "search", filter: "filter", share: "share", mail: "messages", email: "messages", inbox: "messages", message: "messages", chat: "chat",
  menu: "menu", more: "menu", plus: "form", add: "form", edit: "form", pencil: "form", grid: "categories", help: "help", info: "info", chart: "dashboard",
};

const BACK = /^(annuler|retour|fermer|plus tard|ignorer|passer|non merci|cancel|back|close|skip|not now)$/;
const BACK_ICONS = new Set(["back", "arrow-left", "chevron-left", "close", "x"]);

/** Après l'action principale d'une page : on ne rouvre pas la même. */
const AFTER: Partial<Record<Kind, Kind>> = { login: "home", signup: "home", forgot: "login", cart: "checkout", checkout: "paid", search: "catalog" };

function kindOfLabel(label: string): Kind | "next" | undefined {
  const f = fold(label).replace(/[’`]/g, "'").trim();
  return RULES.find(([, re]) => re.test(f))?.[0];
}

export function screenKind(s: Screen): Kind | undefined {
  const k = kindOfLabel(s.name) ?? kindOfLabel(s.id.replace(/[-_]+/g, " "));
  return k === "next" ? undefined : k;
}

/** « Voir les offres » : la page s'appelle « Offres ». */
function titleFrom(label: string): string {
  const clean = label.replace(/[\s›»→+…]+$|^[\s+«]+/gu, "").replace(/\s+/g, " ").trim();
  if (/^(voir tout|tout voir|see all|view all)$/i.test(clean)) return "Tout voir";
  const short = clean.replace(/^voir (tous |toutes )?(les |la |le |l['’]|mes |mon |ma )?/i, "") || clean;
  const cut = [...short].length > 40 ? `${[...short].slice(0, 39).join("").trim()}…` : short;
  return cut.charAt(0).toUpperCase() + cut.slice(1);
}

function slug(s: string): string {
  return fold(s).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "") || "page";
}

/* ---------- Création ---------- */

/** Au-delà, les boutons du même genre partagent une page. */
export const MAX_TITLED = 60;

export const PRICE = /\d[\d\s.,]*\s?(€|\$|£|eur\b|usd\b|da\b|dh\b|mad\b|dzd\b|tnd\b|fcfa)|(€|\$|£)\s?\d/i;

interface Item {
  title: string;
  price?: string;
}

interface Section {
  bar: ElementOf<"tabbar">;
  active: number;
}

interface Goal {
  title?: string;
  item?: Item;
  section?: Section;
}

export interface CreatedPages {
  design: Design;
  /** Écrans créés, dans l'ordre. */
  added: Screen[];
  /** Liens posés sur des éléments qui n'en avaient pas. */
  linked: number;
}

class Pages {
  readonly added: Screen[] = [];
  readonly t: TokenPicker;
  readonly shop: boolean;
  readonly items: Item[];
  private kinds = new Map<string, Kind | undefined>();
  private todo: (() => void)[] = [];
  /** Écran d'où part la demande : la page créée prend le même appareil et le même thème. */
  from: Screen;

  constructor(readonly design: Design) {
    this.t = new TokenPicker(design.tokens);
    this.from = design.screens[0];
    // Un état (panier vide) n'est jamais la page où mener : son écran, si.
    for (const s of design.screens) this.kinds.set(s.id, s.state ? undefined : screenKind(s));
    this.items = design.screens.flatMap((s) => cardsOf(s.root)).filter((x, i, all) => all.findIndex((y) => y.title === x.title) === i).slice(0, 4);
    this.shop = this.items.length > 0 || [...this.kinds.values()].some((k) => k === "cart" || k === "product") || design.screens.some((s) => missingIn(s).some((m) => wanted(m) === "cart"));
    if (this.shop && !this.items.length) this.items = [1, 2, 3].map((n) => ({ title: `Produit ${n}`, price: `${n * 10 + 9},90 €` }));
  }

  kindOf(id: string) {
    return this.kinds.get(id);
  }

  private named(title: string): Screen | undefined {
    return this.design.screens.find((s) => fold(s.name) === fold(title));
  }

  private home(): Screen | undefined {
    const known = this.design.screens.find((s) => this.kinds.get(s.id) === "home");
    if (known) return known;
    const first = this.design.screens[0];
    const k = this.kinds.get(first.id);
    return k === "login" || k === "signup" || k === "forgot" ? undefined : first;
  }

  /** L'écran voulu : celui du design s'il existe, sinon une page à construire. */
  private ensure(kind: Kind, goal: Goal): string {
    const title = goal.title ?? TITLES[kind];
    const ofKind = () => this.design.screens.find((s) => this.kinds.get(s.id) === kind);
    // Une fiche produit déjà dessinée sert à tous les produits.
    const template = () => this.design.screens.find((s) => this.kinds.get(s.id) === "product" && !this.added.includes(s));
    const known =
      kind === "home" ? this.home() : kind === "product" ? (template() ?? this.named(title)) : TITLED.has(kind) ? (this.named(title) ?? (this.added.length >= MAX_TITLED ? ofKind() : undefined)) : ofKind();
    if (known) return known.id;
    const ids = new Set(this.design.screens.map((s) => s.id));
    const base = slug(title);
    let id = base;
    for (let n = 2; ids.has(id); n++) id = `${base}-${n}`;
    const { device, theme } = this.from;
    const screen: Screen = { id, name: title, device, ...(theme ? { theme } : {}), root: { id: "page", type: "column", children: [] } };
    this.design.screens.push(screen);
    this.added.push(screen);
    this.kinds.set(id, kind);
    this.todo.push(() => (screen.root = new Page(this, screen, goal.section).build(kind, title, goal.item)));
    return id;
  }

  go(kind: Kind, goal: Goal = {}): Action {
    const navigate = this.ensure(kind, goal);
    return MODAL.has(kind) ? { navigate, transition: "modal" } : { navigate };
  }

  /** Les pages se construisent à la fin : elles peuvent mener les unes aux autres. */
  finish() {
    for (let f = this.todo.shift(); f; f = this.todo.shift()) f();
  }
}

/** Les produits déjà dessinés : leurs noms et leurs prix servent aux pages créées. */
function cardsOf(root: Element): Item[] {
  const out: Item[] = [];
  walk(root, (el) => {
    if (el.type !== "card" && el.type !== "row") return;
    if (inside(el, (e) => e.type === "card" || e.type === "row")) return;
    const texts = textsOf(el);
    const price = texts.find((x) => PRICE.test(x) && x.length <= 20);
    const title = texts.find((x) => x !== price);
    if (price && title && title.length <= 60 && !inside(el, (e) => e.type === "button")) out.push({ title: titleFrom(title), price });
  });
  return out;
}

/** La page que demandent le libellé, sinon l'icône. */
function wanted(m: Missing): Kind | "next" | undefined {
  const { el } = m;
  const icon = m.tab !== undefined ? (el as ElementOf<"tabbar">).tabs[m.tab].icon : m.icon !== undefined ? m.label : el.type === "icon" ? el.name : el.type === "button" ? el.icon : undefined;
  return kindOfLabel(m.label) ?? (icon && Object.hasOwn(ICONS, icon) ? ICONS[icon] : undefined);
}

/** Où mène ce qu'on touche. */
function resolve(p: Pages, m: Missing, originals: Screen[]): Action {
  const { el, label } = m;
  // Un bouton d'un état mène au même endroit que s'il était dans son écran.
  const screen = originals.find((s) => s.id === m.screen.state?.of) ?? m.screen;
  if (m.screen.state && /^(reessayer|actualiser|recharger|retry|try again|reload|refresh)/.test(fold(label).trim())) return { navigate: screen.id, transition: "none" };
  const iconOnly = m.icon !== undefined || el.type === "icon";
  if (m.tab !== undefined) {
    // Un onglet mène à l'écran où il est l'onglet actif, sinon à celui qui porte son nom.
    const bar = el as ElementOf<"tabbar">;
    const same = (s: Screen) => {
      const b = inside(s.root, (e) => e.type === "tabbar") as ElementOf<"tabbar"> | undefined;
      return !!b && fold(b.tabs[b.active ?? 0]?.label ?? "") === fold(label);
    };
    const known = originals.find((s) => fold(s.name) === fold(label)) ?? ((bar.active ?? 0) === m.tab ? originals.find(same) : originals.find((s) => s !== screen && same(s)));
    if (known) return { navigate: known.id };
    const kind = wanted(m);
    return { navigate: p.go(kind && kind !== "next" ? kind : "catalog", { title: titleFrom(label), section: { bar, active: m.tab } }).navigate! };
  }
  if (BACK.test(fold(label).trim()) || (iconOnly && BACK_ICONS.has(label))) {
    return screen === originals[0] ? p.go("info", { title: iconOnly ? undefined : titleFrom(label) }) : { back: true };
  }
  if (el.type === "card" || el.type === "row" || el.type === "image") {
    const texts = textsOf(el);
    const price = texts.find((x) => PRICE.test(x) && x.length <= 20);
    const title = titleFrom(nameIn(texts.filter((x) => x !== price)) ?? label);
    if (price || /produit|product|article/.test(fold(el.role ?? ""))) return p.go("product", { title, item: { title, price } });
    const kind = kindOfLabel(title);
    if (kind && kind !== "next" && kind !== p.kindOf(screen.id)) return p.go(kind, TITLED.has(kind) ? { title } : {});
    return p.go("detail", { title });
  }
  const named = iconOnly ? undefined : originals.find((s) => s !== screen && fold(s.name) === fold(titleFrom(label)));
  if (named) return { navigate: named.id };
  const here = p.kindOf(screen.id);
  let kind = wanted(m);
  // Le bouton principal d'un formulaire l'envoie.
  const submits = el.type === "button" && (el.variant ?? "primary") === "primary" && !!inside(screen.root, (e) => e.type === "input" && e.kind !== "search");
  if (submits && (kind === undefined || kind === "next" || kind === "form" || kind === "done")) kind = (here && AFTER[here]) ?? "done";
  if (kind === "next") {
    const next = originals[originals.indexOf(screen) + 1];
    if (next) return { navigate: next.id };
    kind = "signup";
  }
  if (kind !== undefined && kind === here && !TITLED.has(kind)) kind = AFTER[kind] ?? "done";
  if (kind === undefined) kind = "detail";
  if (!TITLED.has(kind)) return p.go(kind);
  return p.go(kind, { title: iconOnly ? undefined : titleFrom(label) });
}

/**
 * Crée les pages qui manquent et pose les liens. `only` se limite à un élément.
 * Le design donné n'est pas modifié ; c'est le même objet s'il n'y a rien à faire.
 */
export function createPages(design: Design, only?: { screenId: string; elementId: string }): CreatedPages {
  const next = structuredClone(design);
  const originals = next.screens.filter((s) => !s.state);
  const missing = missingLinks(next).filter((m) => !only || (m.screen.id === only.screenId && m.el.id === only.elementId));
  if (!missing.length) return { design, added: [], linked: 0 };
  const p = new Pages(next);
  // Les onglets d'abord : leurs pages sont des sections, avec la barre d'onglets.
  for (const m of [...missing.filter((x) => x.tab !== undefined), ...missing.filter((x) => x.tab === undefined)]) {
    p.from = m.screen;
    const action = resolve(p, m, originals);
    const el = m.el;
    if (m.tab !== undefined && el.type === "tabbar") el.tabs[m.tab] = { ...el.tabs[m.tab], action: { navigate: action.navigate! } };
    else if (m.icon !== undefined && el.type === "header") el.actions![m.icon] = { icon: iconOf(el.actions![m.icon]), action };
    else (el as ElementOf<"button">).action = action;
  }
  p.finish();
  return { design: next, added: p.added, linked: missing.length };
}

/* ---------- Le contenu des pages ---------- */

type Ref = string | number;

/** Construit une page avec les tokens du design. */
class Page {
  private taken = new Set<string>(["page", "content"]);
  constructor(
    private p: Pages,
    private screen: Screen,
    private section?: Section,
  ) {}

  private id(base: string): string {
    let id = base;
    for (let n = 2; this.taken.has(id); n++) id = `${base}-${n}`;
    this.taken.add(id);
    return id;
  }
  private sp = (i: number): Ref => this.p.t.space(i);

  private text(base: string, content: string, variant = "body", color = "text"): Element {
    const font = this.p.t.font(variant);
    const fallback: Record<string, string> = { muted: "#6B7280", primary: "#2563EB" };
    return { id: this.id(base), type: "text", content, ...(font ? { variant: font } : {}), style: { color: this.p.t.color(color, fallback[color] ?? "#111827") } } as Element;
  }
  private button(base: string, label: string, action: Action, variant: "primary" | "secondary" | "ghost" = "primary"): Element {
    return { id: this.id(base), type: "button", label, variant, action, ...(variant === "ghost" ? {} : { style: { radius: this.p.t.radius("md", 12) } }) } as Element;
  }
  private field(base: string, label: string, placeholder: string, kind: "text" | "email" | "password" | "number" = "text"): Element {
    return { id: this.id(base), type: "input", kind, label, placeholder };
  }
  private searchBar(): Element {
    return { id: this.id("search"), type: "input", kind: "search", placeholder: "Rechercher", style: { radius: this.p.t.radius("full", 999), bg: this.p.t.color("surface", "#FFFFFF") } } as Element;
  }
  private icon(name: string, size: number, color: string): Element {
    return { id: this.id(name), type: "icon", name, size, style: { color: this.p.t.color(color, color === "primary" ? "#2563EB" : "#6B7280") } } as Element;
  }
  private image(base: string, alt: string, style: Record<string, Ref>): Element {
    return { id: this.id(base), type: "image", alt, fit: "cover", style } as Element;
  }
  private card(base: string, children: Element[], role?: string): Element {
    return { id: this.id(base), type: "card", ...(role ? { role } : {}), gap: this.sp(2), style: { bg: this.p.t.color("surface", "#FFFFFF"), radius: this.p.t.radius("md", 12), padding: this.sp(4), shadow: "sm" }, children } as Element;
  }
  /** Ligne qui s'ouvre au toucher : icône ou photo, titre, détail, chevron. */
  private row(lead: Element, title: string, caption: string | undefined, action: Action, strong = false): Element {
    return {
      id: this.id("item"), type: "row", role: "ligne de liste", gap: this.sp(3), align: "center", action,
      style: { bg: this.p.t.color("surface", "#FFFFFF"), radius: this.p.t.radius("md", 12), padding: this.sp(3) },
      children: [
        lead,
        { id: this.id("item-texts"), type: "column", gap: this.sp(1), style: { flex: 1 }, children: [this.text("item-title", title), ...(caption ? [this.text("item-caption", caption, strong ? "subtitle" : "caption", strong ? "primary" : "muted")] : [])] },
        this.icon("chevron-right", 20, "muted"),
      ],
    } as Element;
  }
  private nav(icon: string, title: string, caption: string | undefined, action: Action): Element {
    return this.row(this.icon(icon, 24, "primary"), title, caption, action);
  }
  private product(item: Item): Element {
    return this.row(this.image("photo", `Photo : ${item.title}`, { width: 64, height: 64, radius: this.p.t.radius("sm", 8) }), item.title, item.price, this.p.go("product", { title: item.title, item }), true);
  }
  /** Une liste de choses : les produits du design, sinon des exemples. */
  private things(): Element[] {
    if (this.p.shop) return this.p.items.map((x) => this.product(x));
    return ["Premier élément", "Deuxième élément", "Troisième élément"].map((t, i) => this.nav("star", t, ["Aujourd'hui", "Hier", "La semaine dernière"][i], this.p.go("detail")));
  }

  private frame(title: string, content: Element[], o: { footer?: Element[]; actions?: ElementOf<"header">["actions"]; back?: boolean } = {}): Element {
    const s = this.section;
    const back = o.back ?? !s;
    const header = { id: this.id("top"), type: "header", title, ...(back ? { back: true } : {}), ...(o.actions ? { actions: o.actions } : {}) } as Element;
    const footer = o.footer?.length ? [{ id: this.id("footer"), type: "column", gap: this.sp(2), style: { padding: this.sp(4) }, children: o.footer } as Element] : [];
    // La même barre d'onglets que l'écran de départ, une fois ses onglets reliés.
    const bar = s ? [{ ...structuredClone(s.bar), id: this.id(s.bar.id), active: s.active, notes: undefined } as Element] : [];
    for (const b of bar) delete b.notes;
    return {
      id: "page", type: "column", style: { bg: this.p.t.color("background", "#FFFFFF"), height: "fill" },
      children: [header, { id: "content", type: "column", scroll: true, gap: this.sp(3), style: { padding: this.sp(4), flex: 1 }, children: content }, ...footer, ...bar],
    } as Element;
  }

  build(kind: Kind, title: string, item?: Item): Element {
    const { p } = this;
    const go = p.go.bind(p);
    // Une section d'onglet n'a rien avant elle.
    const back: Action = this.section ? go("home") : { back: true };
    switch (kind) {
      case "home":
        return this.frame(title, [this.text("hello", "Bonjour", "title"), this.nav("search", "Rechercher", "Trouver ce qu'il vous faut", go("search")), this.nav("bell", "Notifications", "3 nouvelles", go("notifications")), this.nav("user", "Mon profil", "Vos informations", go("profile")), this.text("recent", "Récents", "subtitle"), ...this.things()], { back: false });
      case "login":
        return this.frame(title, [this.text("title", "Content de vous revoir", "title"), this.field("email", "E-mail", "vous@exemple.com", "email"), this.field("password", "Mot de passe", "••••••••", "password"), this.button("submit", "Se connecter", go("home")), this.button("forgot", "Mot de passe oublié ?", go("forgot"), "ghost"), this.button("signup", "Créer un compte", go("signup"), "ghost")]);
      case "signup":
        return this.frame(title, [this.text("title", "Bienvenue", "title"), this.field("name", "Nom", "Votre nom"), this.field("email", "E-mail", "vous@exemple.com", "email"), this.field("password", "Mot de passe", "8 caractères au moins", "password"), this.button("submit", "Créer mon compte", go("home")), this.button("login", "J'ai déjà un compte", go("login"), "ghost")]);
      case "forgot":
        return this.frame(title, [this.text("title", "Réinitialiser le mot de passe", "title"), this.text("intro", "Un lien vous sera envoyé par e-mail.", "body", "muted"), this.field("email", "E-mail", "vous@exemple.com", "email"), this.button("submit", "Envoyer le lien", go("login"))]);
      case "cart":
        return this.frame(title, [...this.things().slice(0, 2), this.card("summary", [this.text("summary-title", "Total", "body", "muted"), this.text("summary-total", total(p.items.slice(0, 2)), "title")])], { footer: [this.button("checkout", "Passer commande", go("checkout")), this.button("continue", "Continuer mes achats", go("catalog"), "ghost")] });
      case "checkout":
        return this.frame(title, [this.text("address-title", "Livraison", "subtitle"), this.field("name", "Nom", "Votre nom"), this.field("address", "Adresse", "12 rue des Lilas, Paris"), this.text("card-title", "Carte bancaire", "subtitle"), this.field("card-number", "Numéro de carte", "0000 0000 0000 0000", "number"), this.field("card-date", "Expiration", "MM/AA")], { footer: [this.button("pay", "Payer", go("paid"))] });
      case "paid":
      case "done":
        return this.frame(
          title,
          [
            { id: this.id("message"), type: "column", gap: this.sp(3), align: "center", style: { padding: this.sp(6) }, children: [this.icon("check", 64, "primary"), this.text("title", kind === "paid" ? "Merci !" : title, "title"), this.text("detail", kind === "paid" ? "Votre paiement est accepté. Un e-mail de confirmation arrive." : "Tout est enregistré.", "body", "muted")] } as Element,
          ],
          { footer: [this.button("home", "Retour à l'accueil", go("home")), ...(kind === "paid" && p.shop ? [this.button("orders", "Suivre ma commande", go("orders"), "ghost")] : [])], back: false },
        );
      case "product":
        return this.frame(title, [this.image("photo", `Photo : ${title}`, { height: 280, radius: p.t.radius("lg", 20) }), this.text("name", title, "title"), ...(item?.price ? [this.text("price", item.price, "subtitle", "primary")] : []), this.text("description", "Décrivez ici ce qui rend ce produit unique : matière, taille, livraison.", "body", "muted")], { actions: [{ icon: "share", action: go("share") }], footer: [this.button("add", "Ajouter au panier", go("cart")), this.button("favorite", "Ajouter aux favoris", go("favorites"), "secondary")] });
      case "detail":
        return this.frame(title, [this.image("cover", `Illustration : ${title}`, { height: 180, radius: p.t.radius("md", 12) }), this.text("title", title, "title"), this.text("description", "Présentez ici le contenu de cette page.", "body", "muted")], { actions: [{ icon: "share", action: go("share") }], footer: [this.button("edit", "Modifier", go("form", { title: "Modifier" }))] });
      case "catalog":
        return this.frame(title, [this.searchBar(), ...this.things()], { actions: [{ icon: "filter", action: go("filter") }] });
      case "categories":
        return this.frame(title, ["Nouveautés", p.shop ? "Meilleures ventes" : "Populaires", p.shop ? "Promotions" : "Récents"].map((t) => this.nav("star", t, undefined, go("catalog", { title: t }))));
      case "search":
        return this.frame(title, [this.searchBar(), this.button("submit", "Rechercher", go("catalog", { title: "Résultats" })), this.text("suggestions", "Suggestions", "subtitle"), ...this.things()]);
      case "orders":
        return this.frame(title, ["En livraison", "Livrée"].map((s, i) => this.nav("inbox", `Commande n° ${1042 - i}`, s, go("detail", { title: `Commande n° ${1042 - i}` }))));
      case "favorites":
        return this.frame(title, this.things());
      case "notifications":
        return this.frame(title, [this.nav("mail", "Nouveau message", "Il y a 5 min", go("messages")), p.shop ? this.nav("inbox", "Commande expédiée", "Hier", go("orders")) : this.nav("check", "Tâche terminée", "Hier", go("detail")), this.nav("star", "Quoi de neuf ?", "Cette semaine", go("info", { title: "Quoi de neuf ?" }))]);
      case "messages":
        return this.frame(title, [this.nav("user", "Camille", "D'accord, à demain !", go("chat")), this.nav("user", "Équipe support", "Votre demande est traitée.", go("chat"))]);
      case "chat":
        return this.frame(title, [this.card("received", [this.text("received-text", "Bonjour, comment puis-je vous aider ?")], "message reçu"), this.card("sent", [this.text("sent-text", "J'ai une question.", "body", "primary")], "message envoyé"), this.field("message", "Votre message", "Écrire un message…")]);
      case "profile":
        return this.frame(title, [
          { id: this.id("identity"), type: "row", gap: this.sp(3), align: "center", children: [this.image("avatar", "Photo de profil", { width: 64, height: 64, radius: p.t.radius("full", 999) }), { id: this.id("identity-texts"), type: "column", gap: this.sp(1), style: { flex: 1 }, children: [this.text("name", "Votre nom", "subtitle"), this.text("email", "vous@exemple.com", "caption", "muted")] }] } as Element,
          this.nav("user", "Modifier mon profil", undefined, go("form", { title: "Modifier mon profil" })),
          ...(p.shop ? [this.nav("inbox", "Mes commandes", undefined, go("orders"))] : []),
          this.nav("heart", "Favoris", undefined, go("favorites")),
          this.nav("settings", "Paramètres", undefined, go("settings")),
          this.nav("mail", "Aide", undefined, go("help")),
          this.button("logout", "Se déconnecter", go("login"), "ghost"),
        ]);
      case "settings":
        return this.frame(title, [this.nav("bell", "Notifications", "Activées", go("notifications")), this.nav("user", "Mon profil", undefined, go("profile")), this.nav("lock", "Confidentialité", undefined, go("info", { title: "Confidentialité" })), this.nav("mail", "Aide", undefined, go("help"))]);
      case "help":
        return this.frame(title, [this.text("title", "Questions fréquentes", "title"), this.nav("star", "Comment ça marche ?", undefined, go("info", { title: "Comment ça marche ?" })), this.nav("lock", "Mes données sont-elles protégées ?", undefined, go("info", { title: "Confidentialité" })), this.button("contact", "Écrire au support", go("chat"))]);
      case "info":
        return this.frame(title, [this.text("title", title, "title"), this.text("part-1", "Expliquez ici l'essentiel en quelques phrases simples."), this.text("part-2", "Ajoutez ensuite les détails utiles.", "body", "muted")], { footer: [this.button("ok", "J'ai compris", back)] });
      case "filter":
        return this.frame(title, [...(p.shop ? [this.field("price-max", "Prix maximum", "100", "number")] : []), this.field("category", "Catégorie", "Toutes"), this.field("order", "Trier par", "Plus récents")], { footer: [this.button("apply", "Appliquer", back), this.button("reset", "Réinitialiser", back, "ghost")] });
      case "form":
        return this.frame(title, [this.field("name", "Nom", "Donnez un nom"), this.field("description", "Description", "Quelques mots")], { footer: [this.button("save", "Enregistrer", go("done")), this.button("cancel", "Annuler", back, "ghost")] });
      case "share":
        return this.frame(title, [this.nav("mail", "Envoyer par message", undefined, go("messages")), this.nav("share", "Copier le lien", undefined, back)]);
      case "plans":
        return this.frame(title, [
          this.card("free", [this.text("free-name", "Gratuit", "subtitle"), this.text("free-price", "0 € / mois", "title"), this.text("free-text", "Pour découvrir.", "body", "muted"), this.button("free-choose", "Choisir Gratuit", go("signup"), "secondary")]),
          this.card("pro", [this.text("pro-name", "Pro", "subtitle"), this.text("pro-price", "12 € / mois", "title", "primary"), this.text("pro-text", "Pour aller plus loin, sans limite.", "body", "muted"), this.button("pro-choose", "Choisir Pro", go("checkout"))]),
        ]);
      case "dashboard":
        return this.frame(title, [
          { id: this.id("stats"), type: "row", gap: this.sp(3), children: [["Visites", "1 280"], ["Inscrits", "64"]].map(([k, v]) => { const c = this.card("stat", [this.text("stat-name", k, "caption", "muted"), this.text("stat-value", v, "title")]); return { ...c, style: { ...c.style, flex: 1 } } as Element; }) } as Element,
          this.text("activity", "Activité récente", "subtitle"),
          ...this.things(),
        ]);
      case "menu": {
        // Les sections déjà dessinées, puis ce qu'on attend toujours d'un menu.
        const seen = new Set<string>();
        const first = p.design.screens.filter((s) => !s.state && s !== this.screen && !p.added.includes(s)).slice(0, 6);
        const rows = first.map((s) => (seen.add(s.id), this.nav("arrow-right", s.name, undefined, { navigate: s.id })));
        for (const [icon, k] of [["user", "profile"], ["settings", "settings"], ["mail", "help"]] as const) {
          const a = go(k);
          if (!seen.has(a.navigate!)) rows.push(this.nav(icon, TITLES[k], undefined, a));
        }
        return this.frame(title, rows);
      }
    }
  }
}

/** Somme des prix lisibles, dans leur devise ; sinon le premier prix. */
function total(items: Item[]): string {
  const prices = items.flatMap((x) => (x.price ? [x.price] : []));
  const m = prices.map((s) => /^(\D*)(\d+)(?:([.,])(\d{2}))?(\D*)$/.exec(s));
  if (!m.length || m.some((x) => !x || x[1] !== m[0]![1] || x[5] !== m[0]![5])) return prices[0] ?? "39,80 €";
  const cents = m.reduce((n, x) => n + Number(x![2]) * 100 + Number(x![4] ?? 0), 0);
  const sep = m.find((x) => x![3])?.[3];
  return `${m[0]![1]}${Math.floor(cents / 100)}${sep ? `${sep}${String(cents % 100).padStart(2, "0")}` : ""}${m[0]![5]}`;
}

/** L'élément existe-t-il encore, et sans lien ? Sert au bouton « Créer sa page ». */
export function needsPage(screen: Screen, elementId: string): boolean {
  return !!findById(screen.root, elementId) && missingIn(screen).some((m) => m.el.id === elementId);
}
