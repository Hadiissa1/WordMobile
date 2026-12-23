/**
 * La palette d'éléments. Chaque entrée porte un nom français, le nom
 * anglais courant de l'élément (vocabulaire de NameThatUI, docs/13) et des
 * mots-clés pour la recherche par description (« le truc en bas avec les
 * icônes » → barre d'onglets).
 *
 * Le format a 16 types d'éléments. Les entrées plus précises (puce,
 * avatar, carte produit...) sont des assemblages de ces types, avec un
 * `role` qui dit l'intention à Claude Code.
 */
import { allIds } from "./tree";
import type { Element, Tokens } from "./types";

export type CategoryId = "layout" | "text" | "actions" | "inputs" | "media" | "visuals" | "navigation" | "patterns";

export const CATEGORIES: { id: CategoryId; name: string }[] = [
  { id: "layout", name: "Mise en page" },
  { id: "text", name: "Texte" },
  { id: "actions", name: "Actions" },
  { id: "inputs", name: "Saisie" },
  { id: "media", name: "Images et icônes" },
  { id: "visuals", name: "Dessins et données" },
  { id: "navigation", name: "Navigation" },
  { id: "patterns", name: "Modèles" },
];

/** Donne des références de tokens seulement si elles existent dans le design. */
export class TokenPicker {
  constructor(private tokens: Tokens) {}
  color(name: string, fallback: string): string {
    return Object.hasOwn(this.tokens.color, name) ? `color.${name}` : fallback;
  }
  space(index: number): string | number {
    return index < this.tokens.space.length ? `space.${index}` : index * 4;
  }
  radius(name: string, fallback: number): string | number {
    return Object.hasOwn(this.tokens.radius, name) ? `radius.${name}` : fallback;
  }
  font(name: string): string | undefined {
    return Object.hasOwn(this.tokens.font.variants, name) ? `font.${name}` : undefined;
  }
}

export interface MakeContext {
  /** Réserve un id libre à partir d'un nom de base. */
  id: (base: string) => string;
  t: TokenPicker;
}

export interface CatalogEntry {
  key: string;
  category: CategoryId;
  name: string;
  /** Nom anglais courant (NameThatUI), compris par l'IA et Claude Code. */
  term: string;
  keywords: string;
  make: (ctx: MakeContext) => Element;
}

/** Retire les champs `undefined` (le format refuse les champs vides). */
function clean<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

const text = (ctx: MakeContext, base: string, content: string, variant: string, color = "text"): Element =>
  clean({ id: ctx.id(base), type: "text" as const, content, variant: ctx.t.font(variant), style: { color: ctx.t.color(color, "#111827") } }) as Element;

export const CATALOG: CatalogEntry[] = [
  // Mise en page
  {
    key: "column", category: "layout", name: "Colonne", term: "Vertical stack",
    keywords: "colonne pile vertical empiler les uns sous les autres conteneur section bloc",
    make: (c) => ({ id: c.id("column"), type: "column", gap: c.t.space(2), children: [] }),
  },
  {
    key: "row", category: "layout", name: "Ligne", term: "Horizontal stack",
    keywords: "ligne rangée horizontal côte à côte à la suite conteneur",
    make: (c) => ({ id: c.id("row"), type: "row", gap: c.t.space(2), align: "center", children: [] }),
  },
  {
    key: "card", category: "layout", name: "Carte", term: "Card",
    keywords: "carte encadré boîte bloc ombre surface tuile",
    make: (c) => ({ id: c.id("card"), type: "card", gap: c.t.space(2), style: { bg: c.t.color("surface", "#FFFFFF"), radius: c.t.radius("md", 12), padding: c.t.space(4), shadow: "sm" }, children: [] }),
  },
  {
    key: "list", category: "layout", name: "Liste", term: "List",
    keywords: "liste éléments répétés lignes séparées défilement table",
    make: (c) => ({ id: c.id("list"), type: "list", gap: c.t.space(2), children: [] }),
  },
  // Texte
  { key: "title", category: "text", name: "Titre", term: "Heading", keywords: "titre gros texte en-tête de section grand", make: (c) => text(c, "title", "Titre", "title") },
  { key: "subtitle", category: "text", name: "Sous-titre", term: "Subheading", keywords: "sous-titre intertitre texte moyen", make: (c) => text(c, "subtitle", "Sous-titre", "subtitle") },
  { key: "body", category: "text", name: "Paragraphe", term: "Body text", keywords: "paragraphe texte description phrase contenu", make: (c) => text(c, "text", "Un texte qui explique quelque chose.", "body") },
  { key: "caption", category: "text", name: "Légende", term: "Caption", keywords: "légende petit texte note gris discret", make: (c) => text(c, "caption", "Petite légende", "caption", "muted") },
  // Actions
  {
    key: "button-primary", category: "actions", name: "Bouton principal", term: "Primary button",
    keywords: "bouton principal valider action appel cta plein",
    make: (c) => ({ id: c.id("button"), type: "button", label: "Continuer", variant: "primary", style: { radius: c.t.radius("md", 12) } }),
  },
  {
    key: "button-secondary", category: "actions", name: "Bouton secondaire", term: "Secondary button",
    keywords: "bouton secondaire contour annuler bordure",
    make: (c) => ({ id: c.id("button"), type: "button", label: "Annuler", variant: "secondary", style: { radius: c.t.radius("md", 12) } }),
  },
  {
    key: "button-ghost", category: "actions", name: "Bouton texte", term: "Text button",
    keywords: "bouton texte lien discret ghost sans fond",
    make: (c) => ({ id: c.id("link"), type: "button", label: "En savoir plus", variant: "ghost" }),
  },
  {
    key: "chip", category: "actions", name: "Puce", term: "Chip",
    keywords: "puce chip filtre étiquette tag pastille catégorie badge pill",
    make: (c) => ({ id: c.id("chip"), type: "button", label: "Filtre", variant: "secondary", role: "puce (chip) de filtre", style: { radius: c.t.radius("full", 999), padding: { x: c.t.space(3), y: c.t.space(1) } } }),
  },
  // Saisie
  { key: "input", category: "inputs", name: "Champ de texte", term: "Text field", keywords: "champ saisie texte formulaire nom écrire input", make: (c) => ({ id: c.id("field"), type: "input", kind: "text", label: "Nom", placeholder: "Votre nom" }) },
  { key: "email", category: "inputs", name: "Champ e-mail", term: "Email field", keywords: "email e-mail adresse courriel champ", make: (c) => ({ id: c.id("email"), type: "input", kind: "email", label: "E-mail", placeholder: "vous@exemple.com" }) },
  { key: "password", category: "inputs", name: "Mot de passe", term: "Password field", keywords: "mot de passe secret connexion champ masqué", make: (c) => ({ id: c.id("password"), type: "input", kind: "password", label: "Mot de passe", placeholder: "••••••••" }) },
  {
    key: "search", category: "inputs", name: "Barre de recherche", term: "Search bar",
    keywords: "recherche chercher loupe barre filtrer trouver",
    make: (c) => ({ id: c.id("search"), type: "input", kind: "search", placeholder: "Rechercher", style: { radius: c.t.radius("full", 999), bg: c.t.color("surface", "#FFFFFF") } }),
  },
  // Images et icônes
  { key: "image", category: "media", name: "Image", term: "Image", keywords: "image photo illustration visuel bannière", make: (c) => ({ id: c.id("image"), type: "image", alt: "Description de l'image", fit: "cover", style: { height: 180, radius: c.t.radius("md", 12) } }) },
  {
    key: "avatar", category: "media", name: "Avatar", term: "Avatar",
    keywords: "avatar photo de profil rond utilisateur portrait",
    make: (c) => ({ id: c.id("avatar"), type: "image", alt: "Photo de profil", role: "avatar", fit: "cover", style: { width: 48, height: 48, radius: c.t.radius("full", 999) } }),
  },
  { key: "icon", category: "media", name: "Icône", term: "Icon", keywords: "icône pictogramme symbole petit dessin", make: (c) => ({ id: c.id("icon"), type: "icon", name: "heart", size: 24, style: { color: c.t.color("text", "#111827") } }) },
  // Dessins et données
  {
    key: "drawing", category: "visuals", name: "Dessin 2D", term: "Illustration",
    keywords: "dessin 2d design illustration forme vectoriel svg paysage logo croquis",
    make: (c) => ({
      id: c.id("drawing"), type: "drawing", alt: "Paysage avec un soleil et des collines", view: { width: 320, height: 180 },
      style: { radius: c.t.radius("md", 12), bg: c.t.color("surface", "#FFFFFF") },
      shapes: [
        { shape: "ellipse", cx: 236, cy: 58, rx: 26, ry: 26, fill: "#F2A600" },
        { shape: "path", d: "M0 130 Q70 60 150 116 T320 96 V180 H0 Z", fill: c.t.color("primary", "#2563EB"), opacity: 0.35 },
        { shape: "path", d: "M0 156 Q90 104 180 146 T320 134 V180 H0 Z", fill: c.t.color("primary", "#2563EB") },
      ],
    }),
  },
  {
    key: "scene", category: "visuals", name: "Scène 3D", term: "3D scene",
    keywords: "3d design objet volume cube sphère cylindre relief rendu tourner",
    make: (c) => ({
      id: c.id("scene"), type: "scene", alt: "Un cube, une boule et un cône posés sur un socle", camera: { yaw: 30, pitch: 22 },
      objects: [
        { shape: "cylinder", size: [6, 0.4, 6], position: [0, -0.2, 0], color: c.t.color("border", "#E5E7EB") },
        { shape: "box", size: [1.8, 1.8, 1.8], position: [-1, 0.9, 0.2], rotation: [0, 20, 0], color: c.t.color("primary", "#2563EB") },
        { shape: "sphere", size: [1.5, 1.5, 1.5], position: [1.1, 0.75, 1], color: "#F47230" },
        { shape: "cone", size: [1.4, 2.4, 1.4], position: [0.9, 1.2, -1.2], color: "#00B894" },
      ],
    }),
  },
  {
    key: "object-3d", category: "visuals", name: "Produit 3D qui tourne", term: "3D product viewer",
    keywords: "3d objet produit flacon bouteille tourne rotation présentation",
    make: (c) => ({
      id: c.id("product-3d"), type: "scene", alt: "Flacon en 3D qui tourne", spin: true, camera: { yaw: 20, pitch: 14 },
      objects: [
        { shape: "cylinder", size: [2, 2.6, 1.3], position: [0, 1.3, 0], color: c.t.color("primary", "#2563EB") },
        { shape: "cylinder", size: [0.7, 0.4, 0.7], position: [0, 2.8, 0], color: "#D1D5DB" },
        { shape: "box", size: [1, 0.8, 0.8], position: [0, 3.4, 0], color: "#374151" },
      ],
    }),
  },
  ...(["bar", "area", "line", "donut"] as const).map((kind): CatalogEntry => {
    const [name, term, keywords] = {
      bar: ["Graphique en barres", "Bar chart", "graphique barres histogramme statistiques ventes données chiffres"],
      area: ["Graphique en aire", "Area chart", "graphique aire courbe évolution tendance données chiffres"],
      line: ["Graphique en courbe", "Line chart", "graphique courbe ligne évolution tendance données chiffres"],
      donut: ["Graphique en anneau", "Donut chart", "graphique anneau camembert répartition parts pourcentage"],
    }[kind];
    return {
      key: `chart-${kind}`, category: "visuals", name, term, keywords,
      make: (c) =>
        kind === "donut"
          ? { id: c.id("chart"), type: "chart", kind, alt: "Répartition des ventes par canal", data: [{ label: "Boutique", value: 45 }, { label: "Site", value: 35 }, { label: "Réseaux", value: 20 }] }
          : { id: c.id("chart"), type: "chart", kind, alt: "Ventes par jour de la semaine", data: ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"].map((label, i) => ({ label, value: [12, 19, 15, 24, 31, 27][i] })) },
    };
  }),
  {
    key: "table", category: "visuals", name: "Tableau", term: "Data table",
    keywords: "tableau table grille lignes colonnes cellules comparaison données",
    make: (c) => ({
      id: c.id("table"), type: "table", columns: ["Article", "Qté", "Prix"], rows: [["T-shirt", "2", "39,80 €"], ["Casquette", "1", "19,90 €"], ["Sac", "1", "49,00 €"]],
      style: { bg: c.t.color("surface", "#FFFFFF"), radius: c.t.radius("md", 12), borderWidth: 1, borderColor: c.t.color("border", "#E5E7EB") },
    }),
  },
  {
    key: "diagram", category: "visuals", name: "Diagramme d'étapes", term: "Flowchart",
    keywords: "diagramme schéma étapes processus organigramme flux flèches workflow décision",
    make: (c) => ({
      id: c.id("diagram"), type: "diagram", alt: "Étapes d'une commande",
      nodes: [
        { id: "start", label: "Commande reçue", shape: "pill" },
        { id: "check", label: "En stock ?", shape: "diamond" },
        { id: "ship", label: "Expédier" },
        { id: "wait", label: "Prévenir le client" },
      ],
      links: [{ from: "start", to: "check" }, { from: "check", to: "ship", label: "oui" }, { from: "check", to: "wait", label: "non" }],
    }),
  },
  {
    key: "org-chart", category: "visuals", name: "Hiérarchie", term: "Tree diagram",
    keywords: "hiérarchie arbre organigramme équipe structure diagramme schéma",
    make: (c) => ({
      id: c.id("tree"), type: "diagram", alt: "Organisation de l'équipe",
      nodes: [{ id: "lead", label: "Direction" }, { id: "design", label: "Design" }, { id: "dev", label: "Technique" }, { id: "sales", label: "Ventes" }],
      links: [{ from: "lead", to: "design" }, { from: "lead", to: "dev" }, { from: "lead", to: "sales" }],
    }),
  },
  // Navigation
  {
    key: "header", category: "navigation", name: "Barre de titre", term: "Top app bar",
    keywords: "barre de titre en-tête haut retour navigation bar header toolbar",
    make: (c) => ({ id: c.id("header"), type: "header", title: "Titre", back: true }),
  },
  {
    key: "tabbar", category: "navigation", name: "Barre d'onglets", term: "Bottom navigation",
    keywords: "onglets bas menu du bas navigation tab bar icônes en bas",
    make: (c) => ({ id: c.id("tabbar"), type: "tabbar", active: 0, tabs: [{ label: "Accueil", icon: "home" }, { label: "Recherche", icon: "search" }, { label: "Profil", icon: "user" }] }),
  },
  // Modèles
  {
    key: "product-card", category: "patterns", name: "Carte produit", term: "Product card",
    keywords: "produit article boutique prix carte e-commerce vignette",
    make: (c) => ({
      id: c.id("product"), type: "card", role: "carte produit", gap: c.t.space(2),
      style: { bg: c.t.color("surface", "#FFFFFF"), radius: c.t.radius("md", 12), padding: c.t.space(3), shadow: "sm" },
      children: [
        { id: c.id("product-image"), type: "image", alt: "Photo du produit", fit: "cover", style: { height: 140, radius: c.t.radius("sm", 8) } },
        text(c, "product-name", "Nom du produit", "body"),
        text(c, "product-price", "29,90 €", "subtitle", "primary"),
      ],
    }),
  },
  {
    key: "list-item", category: "patterns", name: "Ligne de liste", term: "List item",
    keywords: "ligne de liste élément réglage contact message icône à gauche",
    make: (c) => ({
      id: c.id("item"), type: "row", role: "ligne de liste", gap: c.t.space(3), align: "center",
      style: { padding: { y: c.t.space(2) } },
      children: [
        { id: c.id("item-icon"), type: "icon", name: "bell", size: 24, style: { color: c.t.color("primary", "#2563EB") } },
        { id: c.id("item-texts"), type: "column", gap: c.t.space(1), style: { flex: 1 }, children: [text(c, "item-title", "Notifications", "body"), text(c, "item-caption", "Activées", "caption", "muted")] },
        { id: c.id("item-chevron"), type: "icon", name: "chevron-right", size: 20, style: { color: c.t.color("muted", "#6B7280") } },
      ],
    }),
  },
  {
    key: "banner", category: "patterns", name: "Bannière", term: "Banner",
    keywords: "bannière promo promotion mise en avant hero offre",
    make: (c) => ({
      id: c.id("banner"), type: "card", role: "bannière promotionnelle", gap: c.t.space(2),
      style: { bg: c.t.color("primary", "#2563EB"), radius: c.t.radius("lg", 20), padding: c.t.space(5) },
      children: [
        text(c, "banner-title", "-30 % ce week-end", "subtitle", "onPrimary"),
        { id: c.id("banner-cta"), type: "button", label: "Voir les offres", variant: "secondary", style: { radius: c.t.radius("md", 12) } },
      ],
    }),
  },
  {
    key: "empty-state", category: "patterns", name: "État vide", term: "Empty state",
    keywords: "état vide rien aucun résultat panier vide première utilisation",
    make: (c) => ({
      id: c.id("empty"), type: "column", role: "état vide", gap: c.t.space(3), align: "center",
      style: { padding: c.t.space(6) },
      children: [
        { id: c.id("empty-icon"), type: "icon", name: "inbox", size: 48, style: { color: c.t.color("muted", "#6B7280") } },
        text(c, "empty-title", "Rien pour l'instant", "subtitle"),
        text(c, "empty-text", "Ajoutez votre premier élément pour commencer.", "body", "muted"),
        { id: c.id("empty-cta"), type: "button", label: "Ajouter", variant: "primary", style: { radius: c.t.radius("md", 12) } },
      ],
    }),
  },
  {
    key: "sign-in", category: "patterns", name: "Formulaire de connexion", term: "Sign-in form",
    keywords: "connexion login se connecter formulaire identifiant mot de passe",
    make: (c) => ({
      id: c.id("sign-in"), type: "column", role: "formulaire de connexion", gap: c.t.space(3),
      children: [
        text(c, "sign-in-title", "Connexion", "title"),
        { id: c.id("sign-in-email"), type: "input", kind: "email", label: "E-mail", placeholder: "vous@exemple.com" },
        { id: c.id("sign-in-password"), type: "input", kind: "password", label: "Mot de passe", placeholder: "••••••••" },
        { id: c.id("sign-in-submit"), type: "button", label: "Se connecter", variant: "primary", style: { radius: c.t.radius("md", 12) } },
      ],
    }),
  },
];

/** Construit l'élément d'une entrée, avec des ids libres dans l'écran. */
export function makeElement(entry: CatalogEntry, root: Element, tokens: Tokens): Element {
  const taken = allIds(root);
  const id = (base: string) => {
    let candidate = base;
    for (let i = 2; taken.has(candidate); i++) candidate = `${base}-${i}`;
    taken.add(candidate);
    return candidate;
  };
  return entry.make({ id, t: new TokenPicker(tokens) });
}

/** Sans accents ni majuscules, pour comparer des mots. */
export function fold(s: string): string {
  return s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

/**
 * Recherche par description : chaque mot tapé doit apparaître dans le nom,
 * le nom anglais ou les mots-clés (début de mot). Les noms comptent plus.
 */
export function searchCatalog(query: string, entries: CatalogEntry[] = CATALOG): CatalogEntry[] {
  const words = fold(query).split(/[^a-z0-9-]+/).filter((w) => w.length >= 2);
  if (words.length === 0) return entries;
  const stop = new Set(["le", "la", "les", "un", "une", "des", "du", "de", "en", "et", "avec", "qui", "truc", "chose", "machin", "the", "a"]);
  const useful = words.filter((w) => !stop.has(w));
  if (useful.length === 0) return entries;
  const scored = entries
    .map((e) => {
      const name = fold(`${e.name} ${e.term}`).split(/[^a-z0-9-]+/);
      const kw = fold(e.keywords).split(/[^a-z0-9-]+/);
      let score = 0;
      for (const w of useful) {
        if (name.some((n) => n.startsWith(w))) score += 3;
        else if (kw.some((k) => k.startsWith(w))) score += 1;
      }
      return { e, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  return scored.map((x) => x.e);
}
