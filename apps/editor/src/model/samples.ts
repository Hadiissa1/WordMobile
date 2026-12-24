/**
 * Données réelles du projet (étape 19) : lire un fichier d'exemples, relier un
 * écran à ces exemples, et remplir l'écran avec les plus gênants.
 *
 * Le design ne garde que des noms (`bind`) : les valeurs restent à côté, et
 * l'écran rempli ne sert qu'à l'affichage. Tout est pur.
 */
import { contentArea, findParent, updateElement } from "./tree";
import { isContainer, type Container, type Design, type Element, type ElementOf } from "./types";

export const SAMPLE_FORMAT = "wordmobile-sample-data/1";
/** Mêmes bornes que le serveur (crates/profiles, module sample). */
export const SAMPLE_LIMITS = { bytes: 128 * 1024, collections: 10, fields: 30, items: 50, chars: 2000, name: 64 } as const;

export type SampleItem = Record<string, string | null>;
export interface SampleField {
  name: string;
  kind: "text" | "image";
}
export interface SampleCollection {
  name: string;
  label?: string;
  source?: string;
  fields: SampleField[];
  items: SampleItem[];
}
export interface SampleData {
  format: string;
  collections: SampleCollection[];
}
export interface StoredSampleData {
  project_id: string;
  revision: number;
  updated_at: string;
  data: SampleData;
}

export const labelOf = (c: SampleCollection) => c.label ?? c.name;
export const isMissing = (v: string | null | undefined): boolean => !v?.trim();
const length = (v: string | null | undefined) => (isMissing(v) ? 0 : [...v!].length);

/* ---------- Lire un fichier ---------- */

const IMAGE_NAME = /image|photo|picture|avatar|thumb|logo|cover|img|vignette/i;
const IMAGE_VALUE = /\.(png|jpe?g|webp|gif|avif|svg)(\?.*)?$/i;

function nameFrom(raw: string, taken: Set<string>): string {
  const base =
    raw
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .replace(/[^A-Za-z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, SAMPLE_LIMITS.name - 3) || "champ";
  let name = base;
  for (let n = 2; taken.has(name); n++) name = `${base}_${n}`;
  taken.add(name);
  return name;
}

/** Ce que l'écran montrerait : du texte, ou rien. */
function valueOf(v: unknown): string | null {
  if (Array.isArray(v)) return v.every((x) => typeof x !== "object") && !v.some((x) => IMAGE_VALUE.test(String(x))) ? valueOf(v.join(", ")) : valueOf(v[0]);
  if (typeof v !== "string" && typeof v !== "number" && typeof v !== "boolean") return null;
  const clean = String(v).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, " ");
  return clean.trim() ? [...clean].slice(0, SAMPLE_LIMITS.chars).join("") : null;
}

/** `{ price: { amount: 3 } }` devient `{ "price.amount": 3 }` (un niveau). */
function flat(row: object): Map<string, string | null> {
  const out = new Map<string, string | null>();
  for (const [k, v] of Object.entries(row)) {
    const first = Array.isArray(v) ? v[0] : v;
    if (first && typeof first === "object" && !Array.isArray(first)) for (const [sub, x] of Object.entries(first)) out.set(`${k}.${sub}`, valueOf(x));
    else out.set(k, valueOf(v));
  }
  return out;
}

/** Les exemples les plus parlants d'une longue liste : valeurs extrêmes ou absentes, puis les premiers. */
function mostTelling(items: SampleItem[], fields: SampleField[], max: number): SampleItem[] {
  if (items.length <= max) return items;
  const keep = new Set<SampleItem>();
  for (const { name } of fields) {
    const present = items.filter((i) => !isMissing(i[name])).sort((a, b) => length(b[name]) - length(a[name]));
    const missing = items.find((i) => isMissing(i[name]));
    for (const i of [present[0], missing, present.at(-1)]) if (i && keep.size < max) keep.add(i);
  }
  for (const i of items) if (keep.size < max) keep.add(i);
  return items.filter((i) => keep.has(i));
}

function collectionFrom(label: string, rows: object[], taken: Set<string>): SampleCollection {
  const flats = rows.map(flat);
  const names = new Set<string>();
  const columns = [...new Set(flats.flatMap((r) => [...r.keys()]))].slice(0, SAMPLE_LIMITS.fields).map((key) => {
    const values = flats.flatMap((r) => r.get(key) ?? []);
    const kind = values.some((v) => IMAGE_VALUE.test(v)) || (IMAGE_NAME.test(key) && values.every((v) => /^(https?:|\/|data:)/.test(v))) ? "image" : "text";
    return { key, name: nameFrom(key, names), kind } as const;
  });
  const fields = columns.map(({ name, kind }) => ({ name, kind }));
  const items = flats.map((r) => Object.fromEntries(columns.map((c) => [c.name, r.get(c.key) ?? null])));
  return { name: nameFrom(label, taken), label: [...label].slice(0, 200).join(""), fields, items: mostTelling(items, fields, SAMPLE_LIMITS.items) };
}

/** Lignes d'un CSV (`,`, `;` ou tabulation ; guillemets doublés dans un champ entre guillemets). */
function csvRows(text: string): Record<string, string>[] {
  const head = text.split("\n", 1)[0];
  const sep = [";", "\t", ","].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  const rows: string[][] = [[""]];
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const row = rows[rows.length - 1];
    const c = text[i];
    if (quoted && c === '"' && text[i + 1] === '"') row[row.length - 1] += text[i++];
    else if (c === '"' && (quoted || row[row.length - 1] === "")) quoted = !quoted;
    else if (!quoted && c === sep) row.push("");
    else if (!quoted && c === "\n") rows.push([""]);
    else row[row.length - 1] += c;
  }
  const [names, ...body] = rows.filter((r) => r.some((c) => c.trim()));
  return (body ?? []).map((r) => Object.fromEntries(names.map((n, i) => [n.trim() || `colonne ${i + 1}`, r[i] ?? ""])));
}

const isRows = (v: unknown): v is object[] => Array.isArray(v) && v.length > 0 && v.every((x) => x && typeof x === "object" && !Array.isArray(x));

/** Les listes d'objets d'un JSON : lui-même, ou rangées sous une ou deux clés (réponse d'API). */
function listsIn(v: unknown, label: string, depth = 0): [string, object[]][] {
  if (isRows(v)) return [[label, v]];
  if (!v || typeof v !== "object" || Array.isArray(v) || depth > 1) return [];
  return Object.entries(v).flatMap(([k, x]) => listsIn(x, k, depth + 1));
}

export type ReadSamples = { ok: true; data: SampleData } | { ok: false; reason: string };

/** Lit un fichier du projet : JSON (liste, réponse d'API, format de WordMobile) ou CSV. */
export function readSamples(text: string, fileName = "exemples"): ReadSamples {
  const clean = text.replace(/^\ufeff/, "").replace(/\r\n?/g, "\n").trim();
  const label = fileName.replace(/\.[^.]*$/, "") || "exemples";
  let lists: [string, object[]][];
  const own = new Map<string, Partial<SampleCollection>>();
  if (/^[[{]/.test(clean)) {
    let json: unknown;
    try {
      json = JSON.parse(clean);
    } catch {
      return { ok: false, reason: "Ce JSON est illisible : vérifiez qu'il est complet." };
    }
    const known = json as Partial<SampleData>;
    if (known.format === SAMPLE_FORMAT && Array.isArray(known.collections)) {
      lists = known.collections.flatMap((c) => (typeof c?.name === "string" && isRows(c.items) ? [[c.name, c.items] as [string, object[]]] : []));
      for (const c of known.collections) if (typeof c?.name === "string") own.set(c.name, c);
    } else lists = listsIn(json, label);
  } else {
    const rows = csvRows(clean);
    lists = rows.length ? [[label, rows]] : [];
  }
  if (!lists.length) return { ok: false, reason: "Aucune liste d'exemples trouvée. Il faut un JSON avec une liste d'objets, ou un CSV avec une ligne de titres." };
  const taken = new Set<string>();
  const collections = lists.slice(0, SAMPLE_LIMITS.collections).map(([name, rows]) => {
    const c = collectionFrom(name, rows, taken);
    const o = own.get(name);
    if (!o) return c;
    const kinds = new Map((Array.isArray(o.fields) ? o.fields : []).map((f) => [f?.name, f?.kind]));
    const short = (s: unknown) => (typeof s === "string" && s.trim() ? [...(valueOf(s) ?? "")].slice(0, 200).join("") : undefined);
    const [title, source] = [short(o.label), short(o.source)];
    return { ...c, label: title ?? c.label, ...(source ? { source } : {}), fields: c.fields.map((f) => (kinds.get(f.name) === "image" ? { ...f, kind: "image" as const } : f)) };
  });
  const data: SampleData = { format: SAMPLE_FORMAT, collections: collections.filter((c) => c.fields.length) };
  if (!data.collections.length) return { ok: false, reason: "Ces exemples n'ont aucun champ." };
  while (new TextEncoder().encode(JSON.stringify(data)).length > SAMPLE_LIMITS.bytes) {
    const biggest = data.collections.reduce((a, b) => (JSON.stringify(b.items).length > JSON.stringify(a.items).length ? b : a));
    if (biggest.items.length === 1) return { ok: false, reason: "Ces exemples sont trop gros (128 Ko au plus)." };
    biggest.items = mostTelling(biggest.items, biggest.fields, Math.floor(biggest.items.length / 2));
  }
  return { ok: true, data };
}

/** Champs qui contiennent des adresses e-mail : sans doute de vraies personnes. */
export function personalFields(data: SampleData): string[] {
  const mail = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
  return data.collections.flatMap((c) => c.fields.filter((f) => c.items.some((i) => mail.test(i[f.name] ?? ""))).map((f) => `${labelOf(c)} › ${f.name}`));
}

/** Exemples inventés, choisis pour gêner : pour essayer sans fichier. */
export function trickySamples(): SampleData {
  const rows: [string, string | null, string | null, string | null][] = [
    ["Sac en toile", "39,90 €", "Toile de coton épaisse.", "sac.jpg"],
    ["Veste de randonnée imperméable et respirante pour l'hiver, coupe longue", "189,00 €", "Trois couches, capuche réglable, poches chauffées et bandes réfléchissantes.", "veste.jpg"],
    ["Thé", "4 €", null, null],
    ["Table extensible en chêne massif", "12 499,00 €", "De six à douze personnes. Livrée montée, sur rendez-vous.", "table.jpg"],
    ["Chaussures-de-sécurité-antidérapantes", null, "Pointures 36 à 48.", null],
  ];
  return {
    format: SAMPLE_FORMAT,
    collections: [
      {
        name: "exemples",
        label: "Exemples inventés",
        fields: [{ name: "nom", kind: "text" }, { name: "prix", kind: "text" }, { name: "description", kind: "text" }, { name: "photo", kind: "image" }],
        items: rows.map(([nom, prix, description, photo]) => ({ nom, prix, description, photo })),
      },
    ],
  };
}

/* ---------- Relier ---------- */

/** Jeu de données dont dépend un élément : celui du conteneur relié le plus proche. */
export function collectionAt(root: Element, id: string): string | null {
  for (let at = findParent(root, id); at; at = findParent(root, at.parent.id)) {
    if (isContainer(at.parent) && at.parent.bind) return at.parent.bind.collection;
  }
  return null;
}

export function countBinds(root: Element): number {
  const own = "bind" in root && root.bind ? 1 : 0;
  return own + (isContainer(root) ? root.children.reduce((n, c) => n + countBinds(c), 0) : 0);
}

export function unlinkAll(root: Element): Element {
  const { bind: _, ...rest } = root as Container;
  return (isContainer(root) ? { ...rest, children: root.children.map(unlinkAll) } : rest) as Element;
}

const PRICE = (s: string) => s.length <= 25 && /\d/.test(s) && /[€$£¥₹₺]|\b(EUR|USD|GBP|CHF|CAD|MAD|DH|DA|DT|TND|DZD|XOF|FCFA|F)\b/i.test(s);
const PRICE_NAME = /pri[xc]e?|amount|montant|cost|tarif/i;
const TITLE_NAME = /^(name|title|nom|titre|label|libelle|intitule|headline|subject|sujet)$|_?(name|title|nom|titre)$/i;
const DETAIL_NAME = /desc|detail|subtitle|sous_?titre|excerpt|resume|summary|categor|brand|marque/i;

type Leaf = ElementOf<"text"> | ElementOf<"image">;
type Match = { id: string; field: string }[];

function leaves(el: Element): Leaf[] {
  if (isContainer(el)) return el.children.flatMap(leaves);
  return el.type === "text" || el.type === "image" ? [el] : [];
}

/** Deux cartes de même forme montrent la même sorte de donnée. */
function shape(el: Element): string {
  return isContainer(el) ? `${el.type}(${el.children.map(shape).join()})` : el.type;
}

/** Quel champ va où dans une carte, ou dans une fiche entière (`page`) ; `null` si rien ne le montre assez. */
function match(el: Element, c: SampleCollection, page = false): Match | null {
  const all = leaves(el);
  const images = c.fields.filter((f) => f.kind === "image");
  const texts = c.fields.filter((f) => f.kind === "text");
  const isPrice = (f: SampleField) => PRICE_NAME.test(f.name) || c.items.some((i) => PRICE(i[f.name] ?? ""));
  const prices = texts.filter(isPrice);
  const words = texts.filter((f) => !prices.includes(f));
  const title = words.find((f) => TITLE_NAME.test(f.name)) ?? words[0];
  const detail = words.find((f) => f !== title && DETAIL_NAME.test(f.name));

  const out: Match = [];
  const put = (leaf: Leaf | undefined, field: SampleField | undefined) => leaf && field && out.push({ id: leaf.id, field: field.name });
  const pictures = all.filter((l) => l.type === "image");
  const written = all.filter((l): l is ElementOf<"text"> => l.type === "text" && !!l.content.trim());
  const amounts = written.filter((l) => PRICE(l.content));
  const plain = written.filter((l) => !PRICE(l.content));
  put(pictures[0], images[0]);
  put(amounts[0], prices[0]);
  // Une carte tient par son image ou son prix ; une fiche, par tout ce que les données permettent.
  const proofs = [images.length > 0, prices.length > 0].filter(Boolean).length;
  if (page ? out.length < Math.max(1, proofs) : proofs > 0 && !out.length) return null;
  const heading = page ? plain.find((l) => l.variant === "font.title") : plain[0];
  put(heading, title);
  put(plain.find((l) => l !== heading && (!page || l.content.length >= 40)), detail);
  return out.length ? out : null;
}

export interface Linked {
  root: Element;
  /** Éléments reliés. */
  count: number;
}

/**
 * Relie ce qui ressemble à ces données : les cartes ou lignes répétées, sinon
 * la fiche d'un seul exemple. Ce qui est déjà relié ne change pas.
 */
export function linkScreen(root: Element, c: SampleCollection): Linked {
  const binds = new Map<string, Record<string, unknown>>();
  const fill = (m: Match) => m.forEach(({ id, field }) => binds.set(id, { field }));
  let repeated = false;

  /** Vrai si l'élément ou son contenu est relié : ses parents ne sont pas une liste de plus. */
  const visit = (el: Element): boolean => {
    if (!isContainer(el)) return false;
    if (el.bind) return (repeated = true);
    if (el.children.map(visit).some(Boolean)) return true;
    const groups = new Map<string, Element[]>();
    for (const child of el.children) if (isContainer(child)) groups.set(shape(child), [...(groups.get(shape(child)) ?? []), child]);
    const cards = [...groups.values()].filter((g) => g.length > 1 && match(g[0], c)).sort((a, b) => b.length - a.length)[0];
    if (!cards) return false;
    for (const card of cards) fill(match(card, c) ?? []);
    if (cards.length === el.children.length) binds.set(el.id, { collection: c.name, each: true });
    else for (const card of cards) binds.set(card.id, { collection: c.name });
    return (repeated = true);
  };
  visit(root);
  if (!repeated) {
    const area = contentArea(root);
    const page = match(area, c, true);
    if (page) {
      fill(page);
      binds.set(area.id, { collection: c.name });
    }
  }
  return { root: [...binds].reduce((r, [id, bind]) => updateElement(r, id, { bind }), root), count: binds.size };
}

/* ---------- Remplir ---------- */

export type SampleView = "real" | "long" | "missing";

/** Les exemples dans l'ordre à montrer : tels quels, les plus longs ou les plus incomplets d'abord. */
export function ordered(c: SampleCollection, view: SampleView, fields: string[]): SampleItem[] {
  if (view === "real") return c.items;
  const total = (i: SampleItem) => fields.reduce((n, f) => n + length(i[f]), 0);
  const holes = (i: SampleItem) => fields.filter((f) => isMissing(i[f])).length;
  if (view === "missing") return [...c.items].sort((a, b) => holes(b) - holes(a));
  // Le plus long de chaque champ d'abord : le nom le plus long n'a pas toujours le prix le plus long.
  const text = fields.filter((f) => c.fields.some((x) => x.name === f && x.kind === "text"));
  const tops = text.map((f) => c.items.reduce((a, b) => (length(b[f]) > length(a[f]) ? b : a)));
  return [...new Set([...tops, ...[...c.items].sort((a, b) => total(b) - total(a))])];
}

export interface Filled {
  root: Element;
  /** Éléments dont la donnée manque dans l'exemple montré. */
  missing: string[];
}

/** Champs montrés par un écran, par jeu de données. */
export function usedFields(root: Element): Map<string, string[]> {
  const used = new Map<string, string[]>();
  const visit = (el: Element, collection: string | null) => {
    if (isContainer(el)) {
      const inside = el.bind?.collection ?? collection;
      if (inside && !used.has(inside)) used.set(inside, []);
      el.children.forEach((c) => visit(c, inside));
    } else if ("bind" in el && el.bind && collection && !used.get(collection)!.includes(el.bind.field)) used.get(collection)!.push(el.bind.field);
  };
  visit(root, null);
  return used;
}

/**
 * L'écran rempli. Chaque carte prend l'exemple suivant, dans l'ordre de
 * l'écran ; quand il n'y en a plus, on reprend au début.
 */
export function fillScreen(root: Element, data: SampleData, view: SampleView): Filled {
  const used = usedFields(root);
  const queues = new Map(data.collections.filter((c) => c.items.length).map((c) => [c.name, { c, items: ordered(c, view, used.get(c.name) ?? []), next: 0 }]));
  const missing: string[] = [];
  type Shown = { c: SampleCollection; item: SampleItem } | null;
  const take = (name: string): Shown => {
    const q = queues.get(name);
    return q ? { c: q.c, item: q.items[q.next++ % q.items.length] } : null;
  };
  const visit = (el: Element, shown: Shown): Element => {
    if (isContainer(el)) {
      const { bind } = el;
      const own = bind && !bind.each ? take(bind.collection) : shown;
      return { ...el, children: el.children.map((c) => visit(c, bind?.each ? take(bind.collection) : own)) };
    }
    if (!("bind" in el) || !el.bind || !shown || !shown.c.fields.some((f) => f.name === el.bind!.field)) return el;
    const value = shown.item[el.bind.field];
    if (isMissing(value)) missing.push(el.id);
    if (el.type === "text") return { ...el, content: value ?? "" };
    return isMissing(value) ? { ...el, src: undefined, alt: "Image manquante" } : { ...el, src: value! };
  };
  return { root: visit(root, null), missing };
}

/** Le design entier, rempli des données telles qu'elles sont (aperçu seulement). */
export function fillDesign(design: Design, data: SampleData): Design {
  return { ...design, screens: design.screens.map((s) => (countBinds(s.root) ? { ...s, root: fillScreen(s.root, data, "real").root } : s)) };
}

/** Les affichages utiles pour un écran relié ; vide si ses données ne sont pas là. */
export function viewsOf(root: Element, data: SampleData | null): SampleView[] {
  const used = usedFields(root);
  const shown = data?.collections.filter((c) => c.items.length && used.get(c.name)?.some((f) => c.fields.some((x) => x.name === f))) ?? [];
  if (!shown.length) return [];
  const holes = shown.some((c) => c.items.some((i) => used.get(c.name)!.some((f) => c.fields.some((x) => x.name === f) && isMissing(i[f]))));
  return holes ? ["real", "long", "missing"] : ["real", "long"];
}
