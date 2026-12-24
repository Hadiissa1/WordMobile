/**
 * Du code vers l'écran. Le générateur sait écrire le code d'un design ; ici on
 * fait le chemin inverse sans second analyseur par techno : on essaie de petits
 * changements du design, on génère leur code, et on garde ceux qui le
 * rapprochent de ce qui est tapé. Un changement n'est donc jamais deviné : son
 * code a été comparé. Ce qui reste est gardé comme du code écrit à la main
 * (`merge.ts`). Voir docs/43-modifier-le-code.md.
 */
import { generateProject } from ".";
import type { CodeFile, CodeTarget } from "./common";
import { diff } from "./diff";
import { ICONS } from "./flutter";
import { mergeFile } from "./merge";
import { findParent, insertElement, mapById, removeElement, uniqueId, walk } from "../model/tree";
import { isContainer, type Design, type Element, type Tokens } from "../model/types";
import { bag, distance, idsIn, loose, minus, NOTHING, SHOWN, stringsIn, unquote, words } from "./words";

export interface Reading {
  design: Design;
  /** Tout ce qui est tapé se voit sur l'écran. */
  complete: boolean;
  /** Le fichier : le code généré, et ce que la personne y a mis en plus. */
  text: string;
  /** Il manque sans doute une parenthèse ou un guillemet. */
  unfinished: boolean;
}

const MAX_STEPS = 24;
/** Temps donné à une lecture : au-delà, le reste est gardé comme du code à la main. */
const BUDGET_MS = 1000;
/** Ce temps est multiplié quand la lecture avance : arrêtée en route, elle écrirait un élément en double. */
const ADVANCING = 5;

type Json = string | number | boolean | null | undefined | Json[] | { [k: string]: Json };
type Path = (string | number)[];

const plain = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();

function setAt(v: Json, path: Path, value: Json): Json {
  if (!path.length) return value;
  const [key, ...rest] = path;
  if (Array.isArray(v)) {
    const out = [...v];
    if (value === undefined && !rest.length) out.splice(key as number, 1);
    else out[key as number] = setAt(v[key as number], rest, value);
    return out;
  }
  const out: { [k: string]: Json } = { ...((v as { [k: string]: Json } | undefined) ?? {}) };
  const next = setAt(out[key], rest, value);
  if (next === undefined || (value === undefined && next && typeof next === "object" && !Array.isArray(next) && !Object.keys(next).length)) delete out[key];
  else out[key] = next;
  return out;
}

/** Valeurs simples d'un élément, sauf son id et ses enfants. */
function leaves(v: Json, path: Path = []): [Path, string | number | boolean][] {
  if (v === null || v === undefined) return [];
  if (typeof v !== "object") return [[path, v]];
  const entries: [string | number, Json][] = Array.isArray(v) ? v.map((x, i) => [i, x]) : Object.entries(v);
  return entries.flatMap(([k, x]) => (path.length === 0 && ["id", "type", "children", "notes", "bind", "role"].includes(String(k)) ? [] : leaves(x, [...path, k])));
}

/** Ce qui vient d'être tapé à un endroit, sous toutes les formes utiles. */
interface Typed {
  text: string;
  strings: string[];
  goneStrings: string[];
  /** Noms ajoutés, sans casse ni ponctuation. */
  names: string[];
  gone: string[];
  numbers: number[];
  goneNumbers: number[];
  hexes: string[];
}

const ref = /^(color|space|radius|font|motion)\.(.+)$/;
const numbersIn = (list: string[]) => list.flatMap((w) => (w[0] === '"' ? [...w.matchAll(/^"#?(\d+)$|_(\d{3})/g)].map((m) => m[1] ?? m[2]) : (w.match(/\d+(?:\.\d+)?/g) ?? []))).map(Number).filter(Number.isFinite);
/** Couleurs écrites en clair : '#RRVVBB', 0xAARRVVBB ou 0xRRVVBBAA. La bonne lecture est celle dont le code est le même. */
function hexesIn(list: string[]): string[] {
  return list.flatMap((w) => {
    const css = /^"?#?([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(w);
    if (css && (w.startsWith('"#') || w.startsWith("#"))) return [`#${css[1].toUpperCase()}`];
    if (/^0x[0-9a-f]{8}$/i.test(w)) {
      const h = w.slice(2).toUpperCase();
      return [h.slice(2) + h.slice(0, 2), h].map((c) => `#${c.replace(/FF$/, "")}`);
    }
    const rgb = /^0x([0-9a-f]{6})$/i.exec(w);
    return rgb ? [`#${rgb[1].toUpperCase()}`] : [];
  });
}

function typedAt(before: string, after: string): Typed {
  const [b, a] = [bag(words(before)), bag(words(after))];
  const [plus, less] = [[...minus(a, b).keys()], [...minus(b, a).keys()]];
  // Texte posé entre deux balises : il n'a pas de guillemets.
  const between = (s: string) => [...[...s.matchAll(/>([^<>{}]+)</g)].map((m) => m[1].replace(/\s+/g, " ").trim()), ...[...s.matchAll(SHOWN)].map((m) => unquote(m[1]))].filter(Boolean);
  const [bare, bareGone] = [between(after), between(before)];
  return {
    text: after,
    strings: [...new Set([...stringsIn(plus), ...bare.filter((t) => !bareGone.includes(t))])],
    goneStrings: [...stringsIn(less), ...bareGone.filter((t) => !bare.includes(t))],
    names: [...new Set(plus.map(plain).filter(Boolean))],
    gone: [...new Set(less.map(plain).filter(Boolean))],
    numbers: [...new Set(numbersIn(plus))],
    goneNumbers: numbersIn(less),
    hexes: hexesIn(plus),
  };
}

const isNamed = (names: string[], token: string) => {
  const t = plain(token);
  return t.length > 0 && names.some((n) => n === t || (n.endsWith(t) && t.length > 1));
};

/** Références du thème dont le nom vient d'être tapé. */
function refs(tokens: Tokens, t: Typed, groups: string[]): string[] {
  const of = (group: string, keys: string[]) => (groups.includes(group) ? keys.filter((k) => isNamed(t.names, k)).map((k) => `${group}.${k}`) : []);
  return [
    ...of("color", Object.keys(tokens.color)),
    ...of("radius", Object.keys(tokens.radius)),
    ...of("font", Object.keys(tokens.font.variants)),
    ...of("motion", Object.keys(tokens.motion ?? {})),
    ...(groups.includes("space") ? t.numbers.filter((n) => Number.isInteger(n) && n < tokens.space.length).map((n) => `space.${n}`) : []),
  ];
}

type Kind = "text" | "color" | "size" | "extent" | "number" | "flag" | "font" | "icon" | "go" | readonly string[];
const STYLE: Record<string, Kind> = {
  bg: "color", color: "color", radius: "size", padding: "size", "padding.x": "size", "padding.y": "size", "padding.top": "size", "padding.bottom": "size", "padding.left": "size", "padding.right": "size",
  margin: "size", "margin.x": "size", "margin.y": "size", "margin.top": "size", "margin.bottom": "size", "margin.left": "size", "margin.right": "size",
  borderWidth: "number", borderColor: "color", width: "extent", height: "extent", flex: "number", opacity: "number", shadow: ["sm", "md", "lg"],
};
const LAYOUT: Record<string, Kind> = { gap: "size", align: ["start", "center", "end", "stretch"], justify: ["start", "center", "end", "between", "around"], scroll: "flag" };
const OWN: Partial<Record<Element["type"], Record<string, Kind>>> = {
  text: { content: "text", variant: "font" },
  button: { label: "text", variant: ["primary", "secondary", "ghost"], icon: "icon", action: "go" },
  input: { label: "text", placeholder: "text", kind: ["text", "email", "password", "number", "search"] },
  image: { src: "text", alt: "text", fit: ["cover", "contain"], action: "go" },
  icon: { name: "icon", size: "size", action: "go" },
  header: { title: "text", back: "flag" },
  tabbar: { active: "number" },
  row: { ...LAYOUT, action: "go" },
  column: LAYOUT,
  card: { ...LAYOUT, action: "go" },
  list: LAYOUT,
  chart: { alt: "text", kind: ["bar", "line", "area", "donut"] },
  scene: { alt: "text", spin: "flag" },
  drawing: { alt: "text" },
  diagram: { alt: "text", direction: ["down", "right"] },
};

function iconsFor(t: Typed): string[] {
  const named = Object.keys(ICONS).filter((k) => t.names.includes(plain(ICONS[k])) || t.names.includes(plain(k)));
  return [...new Set([...named, ...t.strings.filter((s) => /^[\w-]{1,40}$/.test(s))])].slice(0, 12);
}

/** Valeurs à essayer pour un réglage, d'après ce qui est tapé. */
function values(kind: Kind, t: Typed, design: Design): Json[] {
  // Une valeur par défaut ne s'écrit pas : les autres sont essayées aussi, après celles qui sont nommées.
  if (typeof kind !== "string") return [...kind].sort((a, b) => Number(t.names.some((n) => n.includes(plain(b)))) - Number(t.names.some((n) => n.includes(plain(a)))));
  switch (kind) {
    case "text": return t.strings;
    case "color": return [...refs(design.tokens, t, ["color"]), ...t.hexes];
    case "size": return [...refs(design.tokens, t, ["space", "radius"]), ...t.numbers];
    case "extent": return [...refs(design.tokens, t, ["space", "radius"]), ...t.numbers, "fill", "hug"];
    case "number": return t.numbers;
    case "flag": return [true, undefined];
    case "font": return refs(design.tokens, t, ["font"]);
    case "icon": return iconsFor(t);
    case "go": {
      const back = t.names.some((n) => n.endsWith("back")) ? [{ back: true }] : [];
      const moves = (["modal", "fade", "none"] as const).filter((x) => t.names.includes(x));
      return [...back, ...design.screens.filter((s) => !s.state && (t.strings.includes(s.id) || isNamed(t.names, s.id) || isNamed(t.names, `${s.id}Screen`))).flatMap((s): Json[] => [{ navigate: s.id }, ...moves.map((transition) => ({ navigate: s.id, transition }))])];
    }
  }
}

type Change = ((root: Element) => Element) & {
  /** Le texte tapé est repris tel quel : les réglages que le générateur met autour (un texte plus long passe à la ligne) comptent peu. */
  fresh?: true;
};
const NEW_EXTRA = 0.1;

/** Changements d'un élément qui peuvent expliquer ce qui est tapé. */
function changesOf(el: Element, t: Typed, design: Design): Change[] {
  const out: Change[] = [];
  const json = el as unknown as Json;
  const set = (path: Path, value: Json, sure?: true) => out.push(Object.assign((root: Element) => mapById(root, el.id, () => setAt(json, path, value) as unknown as Element), sure && { fresh: sure }));
  for (const [path, old] of leaves(json)) {
    if (typeof old === "number") {
      if (t.goneNumbers.includes(old)) t.numbers.forEach((n) => set(path, n));
    } else if (typeof old === "string") {
      const m = ref.exec(old);
      if (m) {
        const group = m[1] === "space" || m[1] === "radius" ? ["space", "radius"] : [m[1]];
        const next: Json[] = refs(design.tokens, t, group);
        if (m[1] === "color") next.push(...t.hexes);
        if (group.length === 2) next.push(...t.numbers);
        next.filter((v) => v !== old).forEach((v) => set(path, v));
      } else if (old.startsWith("#")) [...t.hexes, ...refs(design.tokens, t, ["color"])].forEach((v) => set(path, v));
      else if (t.goneStrings.includes(old)) t.strings.forEach((v) => set(path, v, true));
    }
  }
  const props: [Path, Kind][] = [...Object.entries(OWN[el.type] ?? {}).map(([k, v]): [Path, Kind] => [[k], v]), ...Object.entries(STYLE).map(([k, v]): [Path, Kind] => [["style", ...k.split(".")], v])];
  for (const [path, kind] of props) {
    const old = path.reduce<Json>((v, k) => (v && typeof v === "object" && !Array.isArray(v) ? v[k] : undefined), json);
    values(kind, t, design).filter((v) => v !== old).forEach((v) => set(path, v));
    if (old !== undefined && t.gone.length && kind !== "flag" && path[0] !== "content") set(path, undefined);
  }
  if ("motion" in el && el.motion && t.gone.length) {
    set(["motion"], undefined);
    Object.keys(el.motion).forEach((k) => set(["motion", k], undefined));
  }
  // Une barre d'onglets, un graphique ou un tableau : une ligne de plus ou de moins.
  for (const key of ["tabs", "data", "rows", "columns", "actions", "nodes", "links", "shapes", "objects"]) {
    const list = (json as { [k: string]: Json })[key];
    if (!Array.isArray(list)) continue;
    list.forEach((item, i) => {
      if (t.gone.length) set([key, i], undefined);
      if (t.names.length || t.numbers.length) set([key], [...list.slice(0, i + 1), item, ...list.slice(i + 1)]);
    });
  }
  return out;
}

/** Mots qui annoncent un élément, dans les technos connues. */
const MAKERS: [RegExp, (t: Typed, id: string) => Element[]][] = [
  [/button$/, (t, id) => t.strings.slice(0, 3).map((label) => ({ id, type: "button", label }))],
  [/^text$/, (t, id) => t.strings.slice(0, 3).map((content) => ({ id, type: "text", content }))],
  [/input$|textfield$/, (t, id) => [...t.strings.slice(0, 2).flatMap((s): Element[] => [{ id, type: "input", placeholder: s }, { id, type: "input", label: s }]), { id, type: "input" }]],
  [/picture$|image$/, (t, id) => (t.strings.length ? t.strings.slice(0, 2) : ["Photo"]).map((alt) => ({ id, type: "image", alt }))],
  [/^icon$|^image$|toggle$/, (t, id) => iconsFor(t).slice(0, 4).map((name) => ({ id, type: "icon", name }))],
  [/^row$|^hstack$/, (_, id) => [{ id, type: "row", children: [] }]],
  [/^column$|^vstack$|^view$/, (_, id) => [{ id, type: "column", children: [] }]],
];

function withFreshIds(root: Element, el: Element, wanted?: string): Element {
  const taken = new Set<string>();
  walk(root, (e) => taken.add(e.id));
  const give = (e: Element, name = e.id): Element => {
    let id = name;
    for (let i = 2; taken.has(id); i++) id = `${name}-${i}`;
    taken.add(id);
    return { ...e, id, ...(isContainer(e) ? { children: e.children.map((c) => give(c)) } : {}) } as Element;
  };
  return give(el, wanted);
}

/** Ce que disent les id restés dans le code : éléments partis, collés une deuxième fois, ou dans un autre ordre. */
function readIds(root: Element, text: string, started: Set<string>): { gone: string[]; twice: string[]; order: Change[] } {
  const seen = idsIn(text);
  const count = bag(seen);
  const [gone, twice]: string[][] = [[], []];
  const order: Change[] = [];
  // Seul l'élément le plus haut compte : ses enfants partent ou viennent avec lui.
  const visit = (el: Element) => {
    const n = count.get(el.id) ?? 0;
    // Un élément que cette lecture vient d'ajouter n'a pas encore son id dans le texte.
    if (n !== 1 && el.id !== root.id && started.has(el.id)) return void (n ? twice : gone).push(el.id);
    if (!isContainer(el)) return;
    const next = [...el.children].sort((a, b) => seen.indexOf(a.id) - seen.indexOf(b.id));
    if (el.children.every((c) => count.has(c.id)) && next.some((c, i) => c !== el.children[i])) order.push((r) => mapById(r, el.id, (e) => ({ ...e, children: next }) as Element));
    el.children.forEach(visit);
  };
  visit(root);
  return { gone, twice, order };
}

/** Éléments ajoutés, copiés, déplacés ou retirés autour d'un endroit. */
function movesAt(root: Element, near: Set<string>, gone: Set<string>, twice: string[], t: Typed): Change[] {
  const out: Change[] = [];
  const all = new Map<string, { el: Element; parent: Element | null; index: number }>();
  walk(root, (el, parent, index) => all.set(el.id, { el, parent, index }));
  for (const id of gone) if (id !== root.id && all.has(id)) out.push((r) => removeElement(r, id));
  if (!t.names.length && !t.strings.length && !idsIn(t.text).length) return out;
  const spots = new Map<string, [string, number]>();
  const spot = (parent: Element, i: number) => spots.set(`${parent.id} ${i}`, [parent.id, i]);
  for (const id of near) {
    const it = all.get(id);
    if (!it) continue;
    if (it.parent) {
      spot(it.parent, it.index);
      spot(it.parent, it.index + 1);
    }
    if (isContainer(it.el)) {
      spot(it.el, 0);
      spot(it.el, it.el.children.length);
    }
  }
  const ids = idsIn(t.text);
  const fresh = ids.find((id) => !all.has(id));
  const made = MAKERS.filter(([re]) => t.names.some((n) => re.test(n))).flatMap(([, make]) => make(t, "x")).map((el) => withFreshIds(root, el, fresh ?? uniqueId(root, el.type)));
  // Un id inconnu peut être celui d'une copie déjà renommée d'un voisin.
  const known = [...new Set([...twice, ...ids, ...(fresh ? near : [])])].flatMap((id) => (all.has(id) ? [all.get(id)!] : [])).slice(0, 5);
  for (const [parent, index] of spots.values()) {
    for (const el of made) out.push(Object.assign((r: Element) => insertElement(r, parent, el, index), t.strings.length && !isContainer(el) ? { fresh: true as const } : {}));
    for (const k of known) {
      out.push((r) => insertElement(r, parent, withFreshIds(r, k.el, fresh), index));
      if (k.el.id === root.id || contains(k.el, parent)) continue;
      const shift = k.parent?.id === parent && k.index < index ? 1 : 0;
      out.push((r) => insertElement(removeElement(r, k.el.id), parent, k.el, index - shift));
    }
  }
  return out;
}
function contains(el: Element, id: string): boolean {
  return el.id === id || (isContainer(el) && el.children.some((c) => contains(c, id)));
}

/** Thème, noms des couleurs et nom du projet : ce que disent les fichiers qui ne sont pas des écrans. */
function themeChanges(design: Design, t: Typed): Design[] {
  const out: Design[] = [];
  const tokens = design.tokens as unknown as Json;
  const set = (path: Path, value: Json) => out.push({ ...design, tokens: setAt(tokens, path, value) as unknown as Tokens });
  for (const [path, old] of leaves(tokens)) {
    if (typeof old === "number" && t.goneNumbers.includes(old)) t.numbers.forEach((n) => set(path, n));
    else if (typeof old === "string" && path.at(-1) === "easing") ["linear", "ease-in", "ease-out", "ease-in-out", "spring"].filter((e) => e !== old).forEach((e) => set(path, e));
  }
  if (t.hexes.length) {
    const line = words(t.text).map(plain);
    const known = [...Object.keys(design.tokens.color), "primary", "onPrimary", "surface", "background", "text", "muted", "border"];
    for (const name of new Set(known)) if (isNamed(line, name)) for (const hex of t.hexes) (set(["color", name], hex), set(["dark", "color", name], hex));
  }
  for (const s of t.strings) out.push({ ...design, project: s });
  return out;
}

/** Les autres écrans, réduits à leur nom : le code de celui-ci n'en dépend pas. */
function alone(design: Design, screenId: string): Design {
  const light: Design = { ...design, screens: design.screens.map((s) => (s.id === screenId ? s : { ...s, root: { id: "x", type: "column", children: [] } })) };
  return light;
}

export function readCode({ design, target, path, base, text, valid, before, budget = BUDGET_MS }: {
  design: Design;
  target: CodeTarget;
  path: string;
  /** Le fichier généré d'où part `text`. */
  base: CodeFile;
  text: string;
  valid: (d: Design) => boolean;
  /** Le fichier d'avant cette frappe : ce qui y était déjà écrit à la main n'est pas cherché une nouvelle fois. */
  before?: string;
  /** Temps donné, en millisecondes. */
  budget?: number;
}): Reading {
  const write = (d: Design, only?: string): CodeFile | undefined => generateProject(d, target, only).files.find((f) => f.path === path);
  const id = base.screenId;
  // Seul l'écran modifié est réécrit à chaque essai, si cela donne bien le même code : sans les
  // autres écrans, ou en les lisant quand il en dépend (une fiche, le panier, une réponse qui suit).
  const quick = id !== undefined && write(alone(design, id), id)?.content === base.content;
  const only = id !== undefined && (quick || write(design, id)?.content === base.content) ? id : undefined;
  const code = (d: Design): CodeFile | undefined => {
    try {
      return write(quick ? alone(d, id) : d, only);
    } catch {
      return undefined;
    }
  };
  const [from, mine] = [words(base.content), words(text)];
  const typed = diff(from, mine);
  const cost = (f: CodeFile | undefined, extra?: number) => (f ? distance(from, typed, mine, words(f.content), extra) : Infinity);

  let best: { design: Design; file: CodeFile; cost: number } = { design, file: base, cost: cost(base) };
  const consider = (d: Design, fresh = false) => {
    const file = code(d);
    const c = cost(file, fresh ? NEW_EXTRA : 1);
    return file && c <= best.cost - NOTHING && valid(d) ? { design: d, file, cost: c } : null;
  };

  /** Ce que donne le texte tapé avec ce code : le même, si l'écran dit déjà tout. */
  const merged = (file: CodeFile) => cost(file) < NOTHING ? file.content : mergeFile({ base: base.content, mine: text }, file).file.content;
  const started = new Set<string>();
  const first = design.screens.find((s) => s.id === id);
  if (first) walk(first.root, (el) => started.add(el.id));
  const start = Date.now();
  const late = (advancing: boolean) => Date.now() - start > (advancing ? budget * ADVANCING : budget);
  const lines = text.split("\n");
  const old = before === undefined ? null : new Set(before.split("\n").map((l) => l.trim()));
  steps: for (let step = 0; step < MAX_STEPS && merged(best.file) !== best.file.content; step++) {
    let next: typeof best | null = null;
    const now = best.file.content.split("\n");
    const owners = best.file.owners;
    const root = best.design.screens.find((s) => s.id === id)?.root;
    const fresh = (l: string) => !old!.has(l.trim());
    const places = diff(now.map((l) => l.trim()), lines.map((l) => l.trim())).filter((h) => !old || lines.slice(h.b0, h.b1).some(fresh) || now.slice(h.a0, h.a1).some((l) => !fresh(l)));
    if (!places.length) break;
    // Un réglage peut s'écrire à deux endroits (l'élément, puis son style) : tous les éléments touchés sont essayés partout.
    const touched = new Set(places.flatMap((h) => owners?.slice(h.a0, h.a1) ?? []));
    const screenAt = best.design.screens.findIndex((s) => s.id === id);
    const apply = (change: Change): Design[] => {
      const changed = change(root!);
      return changed === root ? [] : [{ ...best.design, screens: best.design.screens.map((s, i) => (i === screenAt ? { ...s, root: changed } : s)) }];
    };
    const told = root && readIds(root, text, started);
    // Une copie est le plus souvent collée juste après l'original.
    const copy = (x: string): Change => (r) => {
      const at = findParent(r, x);
      return at ? insertElement(r, at.parent.id, withFreshIds(r, at.parent.children[at.index]), at.index + 1) : r;
    };
    if (told) for (const change of [...told.order, ...told.gone.slice(0, 8).map((x): Change => (r) => removeElement(r, x)), ...told.twice.slice(0, 4).map(copy)]) for (const d of apply(change)) {
      const better = consider(d);
      if (better && (!next || better.cost < next.cost)) next = better;
    }
    if (next) {
      best = next;
      continue;
    }
    for (const h of places) {
      const t = typedAt(now.slice(h.a0, h.a1).join("\n"), lines.slice(h.b0, h.b1).join("\n"));
      const tries: { design: Design; fresh?: boolean }[] = [];
      if (root && owners) {
        const near = new Set(owners.slice(Math.max(0, h.a0 - 1), h.a1 + 1).filter((o): o is string => !!o));
        const inside = bag(owners.slice(h.a0, h.a1).map((o) => o ?? ""));
        const whole = bag(owners.map((o) => o ?? ""));
        // Presque toutes ses lignes ont disparu : l'élément est retiré ou déplacé.
        const gone = new Set([...near].filter((o) => (inside.get(o) ?? 0) * 3 >= whole.get(o)!));
        const elements: Element[] = [];
        const said = words(lines.slice(h.b0, h.b1).join("\n")).map(plain);
        walk(root, (el) => (near.has(el.id) || touched.has(el.id) || said.includes(plain(el.id))) && elements.push(el));
        // L'élément des lignes changées avant ses voisins.
        elements.sort((a, b) => Number(inside.has(b.id)) - Number(inside.has(a.id)));
        const moves = movesAt(root, near, gone, told!.twice, t);
        const changes = elements.flatMap((el) => changesOf(el, t, best.design));
        // Autant de lignes qu'avant : le plus souvent un mot a changé, et rien n'a bougé.
        for (const change of h.a1 - h.a0 === h.b1 - h.b0 ? [...changes, ...moves] : [...moves, ...changes]) tries.push(...apply(change).map((d) => ({ design: d, fresh: change.fresh })));
      } else tries.push(...themeChanges(best.design, t).map((d) => ({ design: d })));
      for (const { design: d, fresh } of tries) {
        const better = consider(d, fresh);
        if (better && (!next || better.cost < next.cost)) next = better;
        if (next && next.cost < NOTHING) break;
        if (late(!!next || best.design !== design)) {
          best = next ?? best;
          break steps;
        }
      }
      // Le meilleur essai de tous les endroits ; s'il y en a beaucoup, le premier qui progresse.
      if (next && (next.cost < NOTHING || places.length > 6)) break;
    }
    if (!next) break;
    best = { ...next, cost: cost(next.file) };
  }
  const unfinished = loose(text) !== loose(best.file.content);
  const kept = merged(best.file);
  return unfinished ? { design, complete: false, text, unfinished } : { design: best.design, complete: kept === best.file.content, text: kept, unfinished };
}
