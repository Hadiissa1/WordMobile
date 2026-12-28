/**
 * Le code de l'application, écrit pendant qu'on dessine. Un générateur par
 * techno (`reactNative.ts`, `flutter.ts`, `swiftui.ts`, `compose.ts`) transforme le design en fichiers de
 * projet. Tout est pur, sans IA et sans réseau : le même design donne toujours
 * le même code, à chaque modification.
 *
 * Les textes du design viennent parfois d'un inconnu (design partagé, prompt
 * importé). Ils ne sortent d'ici que par `tsString`, `dartString`, `kotlinString`,
 * `swiftString`, `appTitle`, `comment` ou `Names` : un texte ne peut pas devenir du code.
 */
import { behaviorOf, drawnId, elsewhere, marksOf, type Behavior, type Elsewhere } from "../model/behavior";
import { articlesIn, type Sheet } from "../model/article";
import { cartIn, type ScreenCart } from "../model/cart";
import { formsIn, NO_FORMS, type ScreenForms } from "../model/form";
import { photoName, placedPhotos } from "../model/photoFiles";
import { samplesIn } from "../model/photos";
import { findById } from "../model/tree";
import type { Design, Element, Screen, Style, Tokens } from "../model/types";

/** Une ligne de code, et l'élément du design qui l'a écrite. */
export interface Line {
  text: string;
  id?: string;
}

export interface CodeFile {
  path: string;
  content: string;
  /** Élément de chaque ligne (même ordre que les lignes), pour un fichier d'écran. */
  owners?: (string | undefined)[];
  /** Écran du design que le fichier dessine. */
  screenId?: string;
  /** Nom de la photo que contient le fichier, à la place d'un texte. */
  photo?: string;
  /** Une photo d'exemple de WordMobile, et non une de la personne. */
  sample?: true;
  /** Le contenu d'une photo, ajouté au moment d'écrire le projet (`photos/export.ts`). */
  bytes?: Uint8Array<ArrayBuffer>;
}

/** Ce qui est écrit sur le disque. */
export const fileBytes = (f: Pick<CodeFile, "content" | "bytes">): Uint8Array<ArrayBuffer> => f.bytes ?? new TextEncoder().encode(f.content);

export interface GeneratedProject {
  target: CodeTarget;
  /** Nom de dossier et de paquet. */
  slug: string;
  files: CodeFile[];
  /** Commandes qui lancent l'application, une fois dans le dossier. */
  run: string[];
}

export type CodeTarget = "react-native" | "flutter" | "swiftui" | "jetpack-compose";
export const CODE_TARGETS: { id: CodeTarget; name: string }[] = [
  { id: "react-native", name: "React Native" },
  { id: "flutter", name: "Flutter" },
  { id: "swiftui", name: "SwiftUI" },
  { id: "jetpack-compose", name: "Jetpack Compose" },
];

export function fromLines(path: string, lines: Line[], screenId?: string): CodeFile {
  return { path, content: `${lines.map((l) => l.text).join("\n")}\n`, owners: lines.map((l) => l.id && drawnId(l.id)), screenId };
}

export const indent = (lines: Line[], by = 2): Line[] => lines.map((l) => (l.text ? { ...l, text: " ".repeat(by) + l.text } : l));

/* ---------- Textes ---------- */

/** Chaîne TypeScript, entre guillemets si le texte a une apostrophe. */
export function tsString(s: string): string {
  if (s.includes("'") && !s.includes('"')) return JSON.stringify(s).replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
  return `'${JSON.stringify(s).slice(1, -1).replace(/\\"/g, '"').replace(/'/g, "\\'").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029")}'`;
}

/** Chaîne Dart entre apostrophes ; `$` y lancerait une expression. */
export function dartString(s: string): string {
  // eslint-disable-next-line no-control-regex
  const safe = s.replace(/[\\'$]/g, "\\$&").replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/\t/g, "\\t").replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, (c) => `\\u{${c.charCodeAt(0).toString(16)}}`);
  return `'${safe}'`;
}

/** Chaîne Kotlin ; `$` y lancerait une expression. */
export function kotlinString(s: string): string {
  // eslint-disable-next-line no-control-regex
  const safe = s.replace(/[\\"$]/g, "\\$&").replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/\t/g, "\\t").replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
  return `"${safe}"`;
}

/** Chaîne Swift ; la barre oblique inverse y lancerait une expression. */
export function swiftString(s: string): string {
  // eslint-disable-next-line no-control-regex
  const safe = s.replace(/[\\"]/g, "\\$&").replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/\t/g, "\\t").replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, (c) => `\\u{${c.charCodeAt(0).toString(16)}}`);
  return `"${safe}"`;
}

/** Nom affiché sous l'icône : il va dans des fichiers XML et Xcode, donc sans signe spécial. */
export function appTitle(project: string): string {
  const t = project.replace(/['’]/g, "’").replace(/[^\p{L}\p{N} .,’-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 40).trim();
  return /[\p{L}\p{N}]/u.test(t) ? t : "Mon application";
}

/** Texte d'un commentaire : une ligne, sans fin de commentaire. */
export function comment(s: string): string {
  // eslint-disable-next-line no-control-regex
  return s.replace(/[\u0000-\u001f\u007f\u2028\u2029\s]+/g, " ").replace(/\*\//g, "* /").trim();
}

/* ---------- Noms ---------- */

const RESERVED = new Set(
  // Mots de TypeScript et de Dart, et membres que tout objet a déjà.
  "abstract any as assert async await boolean break case catch class const constructor continue covariant debugger default deferred delete do dynamic else enum export extends extension external factory false final finally for function get hashCode if implements import in index inout interface is late let library mixin new noSuchMethod null number of on operator out package part private protected prototype public required rethrow return runtimeType sealed set show static string super switch sync this throw toString true try type typeof undefined values var void when while with yield".split(" "),
);

function words(s: string): string[] {
  return s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
}
const cap = (w: string) => w[0].toUpperCase() + w.slice(1);
export const pascal = (s: string): string => words(s).map(cap).join("");
export const camel = (s: string): string => {
  const p = pascal(s);
  return p && p[0].toLowerCase() + p.slice(1);
};
export const snake = (s: string): string =>
  words(s)
    .map((w) => w.toLowerCase())
    .join("_");

/** Donne à chaque nom du design un identifiant valide et unique. */
export class Names {
  private byKey = new Map<string, string>();
  private taken: Set<string>;
  constructor(
    private shape: (s: string) => string,
    private prefix: string,
    taken: Iterable<string> = [],
    /** Mots réservés de la techno, en plus de ceux de TypeScript et de Dart. */
    private words: ReadonlySet<string> = new Set(),
  ) {
    this.taken = new Set(taken);
  }
  of(key: string): string {
    const known = this.byKey.get(key);
    if (known) return known;
    let base = this.shape(key);
    if (!/^[A-Za-z]/.test(base) || RESERVED.has(base) || this.words.has(base)) base = this.shape(`${this.prefix} ${key}`);
    let name = base;
    for (let i = 2; this.taken.has(name.toLowerCase()); i++) name = `${base}${i}`;
    // Deux fichiers qui ne diffèrent que par la casse seraient le même sur Mac et Windows.
    this.taken.add(name.toLowerCase());
    this.byKey.set(key, name);
    return name;
  }
}

/* ---------- Ce qui vit dans l'écran ---------- */

/** Ce qu'un écran sait faire (model/behavior.ts), prêt à être écrit. */
export interface Live extends Behavior {
  /** Ce que la recherche trouve dans les autres pages. */
  others: (Elsewhere & { article?: string })[];
  /** Éléments que la recherche cache → éléments qui les gardent affichés. */
  hides: Map<string, string[]>;
  /** Champ ou filtre à qui appartiennent les lignes de la recherche. */
  owner?: string;
  /** Ce que le panier change ici, ou `null` : l'écran n'en parle pas. */
  cart: ScreenCart | null;
  /** L'écran est la fiche de plusieurs articles : ce qui y change. */
  sheet: Sheet | null;
  /** Carte ou ligne → article dont elle ouvre la fiche. */
  opens: ReadonlyMap<string, string>;
  /** Ce que les formulaires ajoutent et retiennent. */
  forms: ScreenForms;
  /** Bloc que la recherche peut cacher → formulaires dont les lignes ajoutées le gardent affiché. */
  keepsList: (id: string) => string[];
  /** Le « Choisi » de chaque ligne → son choix. */
  marks: ReturnType<typeof marksOf>;
}
export function liveOf(design: Design, screen: Screen): Live {
  const b = behaviorOf(screen);
  const f = b.finder;
  const cart = cartIn(design)?.screens.get(screen.id);
  const { sheets, links } = articlesIn(design);
  const forms = formsIn(design).get(screen.id) ?? NO_FORMS;
  return {
    ...b,
    marks: marksOf(b.choices),
    sheet: sheets.get(screen.id) ?? null,
    opens: links.get(screen.id) ?? new Map(),
    cart: cart && (cart.lines.size || cart.totals.size || cart.receipts.size || cart.adds.size) ? cart : null,
    others: f?.inputs.length ? elsewhere(design, screen).map((e) => ({ ...e, article: links.get(e.screenId)?.get(e.id) })) : [],
    hides: new Map([...(f?.items ?? []).map((i): [string, string[]] => [i.id, [i.id]]), ...(f?.zones ?? [])]),
    forms,
    keepsList: (id) => (f?.zones.has(id) ? forms.receivers.filter((r) => findById(findById(screen.root, id)!, r.into)).map((r) => r.form) : []),
    owner: f ? (f.inputs[0] ?? b.choices.find((c) => c.words)!.id) : undefined,
  };
}

/** Ce que les formulaires d'un projet demandent : des lignes ajoutées (`opened` : qui ouvrent leur fiche), des réponses gardées. */
export function formUse(design: Design): { adds: boolean; answers: boolean; opened: boolean } {
  const all = [...formsIn(design).values()];
  return { adds: all.some((f) => f.adds.size > 0), answers: all.some((f) => f.keeps.size > 0), opened: all.some((f) => f.receivers.some((r) => r.opens)) };
}

/* ---------- Thème ---------- */

/** Couleurs que les composants utilisent toujours : le thème les a donc toutes. */
const BASE_COLORS = { primary: "#2563EB", onPrimary: "#FFFFFF", surface: "#FFFFFF", background: "#FFFFFF", text: "#111827", muted: "#6B7280", border: "#E5E7EB" };
type Font = { size: number; weight: number; lineHeight?: number };
const BASE_FONTS: Record<string, Font> = { subtitle: { size: 17, weight: 600 }, body: { size: 15, weight: 400 }, caption: { size: 12, weight: 500 } };

export interface FullTheme {
  light: [string, string][];
  /** Seulement ce qui change. */
  dark: [string, string][];
  space: number[];
  radius: [string, number][];
  fonts: [string, { size: number; weight: number; lineHeight: number }][];
  family: string;
  motion: [string, NonNullable<Tokens["motion"]>[string]][];
}

/** Les tokens du design, complétés de ce dont les composants ont besoin. */
export function fullTheme(t: Tokens): FullTheme {
  const fonts = Object.entries({ ...BASE_FONTS, ...t.font.variants }).map(([name, f]): FullTheme["fonts"][number] => [name, { size: f.size, weight: f.weight, lineHeight: f.lineHeight ?? Math.round(f.size * 1.3) }]);
  return {
    light: Object.entries({ ...BASE_COLORS, ...t.color }),
    dark: Object.entries(t.dark?.color ?? {}),
    space: t.space,
    radius: Object.entries({ md: 12, ...t.radius }),
    fonts,
    family: t.font.family,
    motion: Object.entries(t.motion ?? {}),
  };
}

/** Police connue de Google Fonts et les graisses qui existent vraiment. */
const ALL = [100, 200, 300, 400, 500, 600, 700, 800, 900];
const FAMILIES: Record<string, number[]> = {
  Inter: ALL,
  Nunito: ALL.slice(1),
  "Space Grotesk": [300, 400, 500, 600, 700],
  Roboto: ALL,
  Poppins: ALL,
  Montserrat: ALL,
  "Open Sans": [300, 400, 500, 600, 700, 800],
  Lato: [100, 300, 400, 700, 900],
  "DM Sans": ALL,
  Manrope: [200, 300, 400, 500, 600, 700, 800],
  "Work Sans": ALL,
  "Plus Jakarta Sans": [200, 300, 400, 500, 600, 700, 800],
  Outfit: ALL,
  Sora: [100, 200, 300, 400, 500, 600, 700, 800],
  Raleway: ALL,
  Rubik: [300, 400, 500, 600, 700, 800, 900],
  "Playfair Display": [400, 500, 600, 700, 800, 900],
};
export function googleFont(family: string): { family: string; weight: (w: number) => number } | null {
  const name = Object.keys(FAMILIES).find((f) => f.toLowerCase() === family.trim().toLowerCase());
  if (!name) return null;
  return { family: name, weight: (w) => FAMILIES[name].reduce((a, b) => (Math.abs(b - w) < Math.abs(a - w) ? b : a)) };
}

/* ---------- Lecture du style ---------- */

export type Dir = "row" | "column";
export type SizeRef = string | number | undefined;
export interface Sides {
  x?: SizeRef;
  y?: SizeRef;
  top?: SizeRef;
  right?: SizeRef;
  bottom?: SizeRef;
  left?: SizeRef;
}

/** Côté par côté, comme l'aperçu : `top` l'emporte sur `y`. `all` si une seule valeur. */
export function sides(s: Style["padding"]): { all: SizeRef } | { left: SizeRef; top: SizeRef; right: SizeRef; bottom: SizeRef } | null {
  if (s === undefined) return null;
  if (typeof s !== "object") return { all: s };
  return { left: s.left ?? s.x, top: s.top ?? s.y, right: s.right ?? s.x, bottom: s.bottom ?? s.y };
}
export const setsTop = (s: Style["padding"]): boolean => s !== undefined && (typeof s !== "object" || s.top !== undefined || s.y !== undefined);

/** Image que l'application peut montrer : une adresse, ou une photo de son dossier (`photos/pizza.jpg`). */
export const imageSrc = (src: string | undefined): string | undefined => (src && (photoName(src) || /^https:\/\/[^\s]+$/i.test(src)) ? src : undefined);

/** Les photos posées dans le design, rangées dans `folder` du projet ; `samples` : aussi les photos d'exemple. */
export const photoFiles = (design: Design, samples: boolean, folder = "photos"): CodeFile[] => [
  ...[...placedPhotos(design).keys()].sort().map((name) => ({ path: `${folder}/${name}`, content: "", photo: name })),
  ...(samples ? samplesIn(design) : []).map((p) => ({ path: `${folder}/${p.file}`, content: "", photo: p.file, sample: true as const })),
];

/** Ce que dit un élément au développeur : ses notes ouvertes et sa donnée reliée. */
export function remarks(el: Element): string[] {
  const out = (el.notes ?? []).filter((n) => !n.done).map((n) => `À faire : ${comment(n.text)}`);
  if ("bind" in el && el.bind) out.push("field" in el.bind ? `Donnée : champ ${el.bind.field}` : `Données : ${el.bind.collection}`);
  return out;
}

export function projectSlug(design: Design): string {
  const s = snake(design.project).replace(/_/g, "-").slice(0, 40).replace(/-+$/, "");
  return /^[a-z]/.test(s) ? s : s ? `app-${s}` : "mon-application";
}

export const STATE_WORD = { loading: "Loading", empty: "Empty", error: "Error" } as const;

/** Écrans ouverts par la navigation, et états rangés sous leur écran. */
export function splitScreens(design: Design): { pages: Screen[]; statesOf: (id: string) => Screen[] } {
  const ids = new Set(design.screens.filter((s) => !s.state).map((s) => s.id));
  const pages = design.screens.filter((s) => !s.state || !ids.has(s.state.of));
  return { pages, statesOf: (id) => design.screens.filter((s) => s.state?.of === id && !pages.includes(s)) };
}
