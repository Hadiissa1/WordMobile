/**
 * Comparer une capture de l'écran réel au design (étape 7).
 *
 * Comparer deux images point par point ne marche pas : les polices, le lissage
 * et quelques points de décalage rendent tout « différent ». On compare donc
 * **élément par élément** :
 *
 * 1. retrouver chaque élément du design dans la capture, en cherchant ses
 *    contours autour de l'endroit prévu (un changement de couleur ne gêne pas) ;
 * 2. dire s'il est **introuvable**, **déplacé**, d'une autre **couleur**,
 *    d'une autre **taille** (carte) ou d'un **contenu** différent (texte),
 *    avec une tolérance pour le rendu.
 *
 * Un décalage n'est signalé qu'une fois : les éléments qui suivent celui qui a
 * bougé sont attendus au même décalage. Tout est calculé dans le navigateur,
 * sans IA ; ce module ne touche ni au DOM ni au réseau.
 */

/** Image RGBA. Les deux images ont la même largeur, `scale` pixels par point. */
export interface Raster {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Un élément du design, tel qu'il est affiché (en points). */
export interface Box extends Rect {
  id: string;
  type: string;
  parent: string | null;
  container: boolean;
  /** Fond propre (couleur non transparente). */
  hasBackground: boolean;
  /** Une seule couleur de texte ou d'icône : on peut la comparer. */
  singleInk: boolean;
  /** Seulement du texte : un contour différent veut dire un autre texte. */
  text: boolean;
  /** Partie d'une barre (titre, icône, onglet) : son nom. */
  part?: string;
  /** Contenu non comparable : photo du vrai projet, emplacement vide. */
  ignored: boolean;
}

export type Finding =
  | { kind: "missing" }
  | { kind: "moved"; dx: number; dy: number }
  | { kind: "background" | "ink"; expected: string; seen: string }
  | { kind: "resized"; dw: number; dh: number }
  | { kind: "content" };

export interface ElementResult {
  id: string;
  /** Où l'élément a été vu dans la capture (absent : introuvable). */
  seen?: Rect;
  findings: Finding[];
}

export interface Comparison {
  /** Seulement les éléments avec au moins un écart, dans l'ordre du design. */
  differences: ElementResult[];
  /** Éléments comparés, avec ou sans écart. */
  compared: number;
  /** Photos et emplacements d'image, non comparés. */
  ignored: number;
  /** Éléments hors de l'écran (plus bas dans le défilement). */
  offscreen: number;
  /** Barre d'état reconnue en haut de la capture, en points. */
  statusBar: number;
}

export interface Options {
  /** Pixels par point dans les deux images. */
  scale: number;
  /** La police du design est installée : les textes se comparent finement. */
  exactFont?: boolean;
}

/** Tolérances, réglées sur les captures des deux démos (docs/23). */
export const TOLERANCE = {
  /** Points de décalage acceptés. */
  move: 4,
  /** Ressemblance des contours (0 à 1) en dessous de laquelle un élément est introuvable. */
  match: 0.42,
  /** Un texte différent, trouvé à plus de tant de points, est un autre texte. */
  nearby: 12,
  /** En dessous, un texte n'est plus le même (mots, taille ou police). */
  text: 0.83,
  /** Écart de couleur perceptible (ΔE), fond puis texte. */
  background: 3,
  ink: 18,
} as const;

/* ---------- Contours ---------- */

interface Edges {
  width: number;
  height: number;
  v: Float32Array;
  /** Rouge, vert, bleu à 1 pixel par point. */
  rgb: Float32Array[];
}

/** Contours à 1 pixel par point, légèrement étalés. */
function edges(img: Raster, scale: number, blur: number): Edges {
  const width = Math.floor(img.width / scale);
  const height = Math.floor(img.height / scale);
  // Trois canaux : un bord entre deux couleurs de même luminosité compte aussi.
  const rgb = [0, 1, 2].map((c) => {
    const out = new Float32Array(width * height);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        let sum = 0;
        for (let j = 0; j < scale; j++) for (let i = 0; i < scale; i++) sum += img.data[((y * scale + j) * img.width + x * scale + i) * 4 + c];
        out[y * width + x] = sum / (scale * scale);
      }
    return out;
  });
  let v = new Float32Array(width * height);
  for (let y = 1; y < height - 1; y++)
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      let best = 0;
      for (const ch of rgb) best = Math.max(best, Math.abs(ch[p + 1] - ch[p - 1]) + Math.abs(ch[p + width] - ch[p - width]));
      // Un bord franc et un bord doux comptent presque pareil (ombres exclues).
      v[p] = best < 10 ? 0 : Math.min(best, 90);
    }
  for (let n = 0; n < blur; n++) {
    const b = new Float32Array(width * height);
    for (let y = 1; y < height - 1; y++)
      for (let x = 1; x < width - 1; x++) {
        const p = y * width + x;
        b[p] = (v[p] * 2 + v[p - 1] + v[p + 1] + v[p - width] + v[p + width]) / 6;
      }
    v = b;
  }
  return { width, height, v, rgb };
}

interface Sample {
  n: number;
  x: Int32Array;
  y: Int32Array;
  v: Float32Array;
  norm: number;
}

const MAX_SAMPLES = 2000;

/** Points de l'élément où comparer les contours, hors `holes`. */
function sample(e: Edges, r: Rect, holes: Rect[]): Sample | null {
  // Une marge, pour voir le bord de l'élément sur ce qui l'entoure.
  const x0 = Math.max(0, Math.floor(r.x) - 3);
  const y0 = Math.max(0, Math.floor(r.y) - 3);
  const x1 = Math.min(e.width, Math.ceil(r.x + r.w) + 3);
  const y1 = Math.min(e.height, Math.ceil(r.y + r.h) + 3);
  // Toutes les lignes, avec un départ différent à chaque ligne : un trait
  // fin, horizontal ou vertical, est toujours vu.
  const step = Math.max(1, Math.ceil(((x1 - x0) * (y1 - y0)) / MAX_SAMPLES));
  const xs: number[] = [];
  const ys: number[] = [];
  for (let y = y0; y < y1; y++)
    for (let x = x0 + (Math.floor((y - y0) * step * 0.618) % step); x < x1; x += step) {
      if (holes.some((h) => x >= h.x - 2 && x < h.x + h.w + 2 && y >= h.y - 2 && y < h.y + h.h + 2)) continue;
      xs.push(x);
      ys.push(y);
    }
  const n = xs.length;
  const v = Float32Array.from(xs, (x, i) => e.v[ys[i] * e.width + x]);
  const average = v.reduce((sum, a) => sum + a, 0) / Math.max(1, n);
  let sq = 0;
  for (let i = 0; i < n; i++) {
    v[i] -= average;
    sq += v[i] * v[i];
  }
  const norm = Math.sqrt(sq);
  // Aplat sans contour visible : rien à chercher.
  return norm < 60 ? null : { n, x: Int32Array.from(xs), y: Int32Array.from(ys), v, norm };
}

/** Ressemblance (−1 à 1) des contours, l'élément étant décalé de dx, dy. */
function similarity(s: Sample, e: Edges, dx: number, dy: number): number {
  let sum = 0;
  let sq = 0;
  let dot = 0;
  for (let i = 0; i < s.n; i++) {
    const x = s.x[i] + dx;
    const y = s.y[i] + dy;
    if (x < 0 || y < 0 || x >= e.width || y >= e.height) continue;
    const v = e.v[y * e.width + x];
    sum += v;
    sq += v * v;
    dot += v * s.v[i];
  }
  const variance = sq - (sum * sum) / s.n;
  return variance <= 1 ? 0 : dot / (s.norm * Math.sqrt(variance));
}

interface Match {
  dx: number;
  dy: number;
  score: number;
}

/** Meilleur endroit autour d'un des décalages attendus. */
function search(s: Sample, e: Edges, around: Shift[], reachX: number, reachY: number): Match {
  const near = (dx: number, dy: number) => Math.min(...around.map((a) => Math.abs(dx - a.dx) + Math.abs(dy - a.dy)));
  let best: Match & { rank: number } = { dx: 0, dy: 0, score: -1, rank: -Infinity };
  const seen = new Set<number>();
  const visit = (dx: number, dy: number) => {
    const key = (dy + 4096) * 8192 + dx + 4096;
    if (seen.has(key)) return;
    seen.add(key);
    const score = similarity(s, e, dx, dy);
    // À ressemblance égale, l'endroit attendu gagne (cartes répétées).
    const rank = score - near(dx, dy) * 0.002;
    if (rank > best.rank) best = { dx, dy, score, rank };
  };
  for (const a of around) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) visit(a.dx + dx, a.dy + dy);
  }
  if (best.score < 0.85) {
    for (const a of around) {
      for (let dy = -reachY; dy <= reachY; dy += 2) for (let dx = -reachX; dx <= reachX; dx += 2) visit(a.dx + dx, a.dy + dy);
    }
    const { dx: cx, dy: cy } = best;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) visit(cx + dx, cy + dy);
  }
  return best;
}

type Shift = { dx: number; dy: number };
type Side = "left" | "right" | "top" | "bottom";

/**
 * De combien un côté de carte a bougé : on cherche, au plus près des endroits
 * attendus, une ligne franche sur l'essentiel de sa longueur. `null` : ce côté
 * ne se voit pas dans le design ou pas dans la capture. Un côté collé au bord
 * de l'écran y reste.
 */
function sideShift(a: Edges, b: Edges, r: Rect, side: Side, expected: Shift[]): number | null {
  const horizontal = side === "top" || side === "bottom";
  const length = horizontal ? r.w : r.h;
  const from = Math.round((horizontal ? r.x : r.y) + length * 0.15);
  const to = Math.round((horizontal ? r.x : r.y) + length * 0.85);
  const line = Math.round({ left: r.x, right: r.x + r.w, top: r.y, bottom: r.y + r.h }[side]);
  if (line <= 1 || line >= (horizontal ? a.height : a.width) - 1) return 0;
  const stride = Math.max(1, Math.floor((to - from) / 60));
  /** Force de la ligne : ce que dépassent 70 % de ses points. */
  const strength = (e: Edges, pos: number, shift: number): number => {
    const limit = horizontal ? e.height : e.width;
    if (pos < 1 || pos >= limit) return 0;
    const all: number[] = [];
    for (let i = from; i < to; i += stride) {
      const j = i + shift;
      if (j < 0 || j >= (horizontal ? e.width : e.height)) return 0;
      const p = horizontal ? pos * e.width + j : j * e.width + pos;
      const q = horizontal ? p - e.width : p - 1;
      all.push(Math.max(...e.rgb.map((c) => Math.abs(c[p] - c[q]))));
    }
    return all.sort((x, y) => x - y)[Math.floor(all.length * 0.3)] ?? 0;
  };
  const wanted = Math.max(...[-1, 0, 1].map((d) => strength(a, line + d, 0)));
  if (wanted < 4) return null;
  const enough = Math.max(3, wanted * 0.4);
  for (let d = 0; d <= 32; d++)
    for (const at of expected)
      for (const o of d ? [d, -d] : [0]) {
        const across = horizontal ? at.dy : at.dx;
        const along = horizontal ? at.dx : at.dy;
        if (strength(b, line + across + o, along) < enough) continue;
        // Le design a déjà une autre ligne à cet endroit (bord d'une photo) : c'est elle.
        if (Math.abs(o) > 2 && strength(a, line + o, 0) >= enough) continue;
        return across + o;
      }
  return null;
}

/* ---------- Couleurs ---------- */

type Rgb = [number, number, number];

export function hex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

function lab([r, g, b]: Rgb): Rgb {
  const lin = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const [R, G, B] = [lin(r), lin(g), lin(b)];
  const x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047);
  const y = f(0.2126 * R + 0.7152 * G + 0.0722 * B);
  const z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** Écart entre deux couleurs tel que l'œil le voit (ΔE CIE 1976). */
export function deltaE(a: Rgb, b: Rgb): number {
  const [p, q] = [lab(a), lab(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

const dist = (a: Rgb, b: Rgb) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));

/** Pixels de l'élément (hors enfants), décalés dans l'image. */
function pixels(img: Raster, r: Rect, holes: Rect[], scale: number, dx: number, dy: number): Rgb[] {
  const out: Rgb[] = [];
  for (let y = Math.ceil(r.y * scale); y < Math.floor((r.y + r.h) * scale); y++)
    for (let x = Math.ceil(r.x * scale); x < Math.floor((r.x + r.w) * scale); x++) {
      if (holes.some((h) => x >= h.x * scale && x < (h.x + h.w) * scale && y >= h.y * scale && y < (h.y + h.h) * scale)) continue;
      const px = x + dx * scale;
      const py = y + dy * scale;
      if (px < 0 || py < 0 || px >= img.width || py >= img.height) continue;
      const p = (py * img.width + px) * 4;
      out.push([img.data[p], img.data[p + 1], img.data[p + 2]]);
    }
  return out;
}

const mean = (list: Rgb[]): Rgb => {
  const s: Rgb = [0, 0, 0];
  for (const c of list) for (let i = 0; i < 3; i++) s[i] += c[i];
  return [s[0] / list.length, s[1] / list.length, s[2] / list.length];
};

/** Couleur la plus présente, et la part des pixels qui l'ont. */
function dominant(px: Rgb[]): { color: Rgb; share: number } | null {
  if (px.length < 16) return null;
  const count = new Map<number, number>();
  let top = 0;
  let key = 0;
  for (const c of px) {
    const k = (c[0] << 16) | (c[1] << 8) | c[2];
    const n = (count.get(k) ?? 0) + 1;
    count.set(k, n);
    if (n > top) {
      top = n;
      key = k;
    }
  }
  const color: Rgb = [key >> 16, (key >> 8) & 255, key & 255];
  const close = px.filter((c) => dist(c, color) <= 6);
  return { color: mean(close), share: close.length / px.length };
}

/** Zone de l'élément où son texte ou son icône est dessiné. */
function inkArea(img: Raster, r: Rect, scale: number, bg: Rgb): Rect {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let y = Math.ceil(r.y * scale); y < Math.floor((r.y + r.h) * scale); y++)
    for (let x = Math.ceil(r.x * scale); x < Math.floor((r.x + r.w) * scale); x++) {
      const p = (y * img.width + x) * 4;
      if (dist([img.data[p], img.data[p + 1], img.data[p + 2]], bg) < 40) continue;
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x + 1);
      y1 = Math.max(y1, y + 1);
    }
  return x1 < x0 ? r : { x: x0 / scale, y: y0 / scale, w: (x1 - x0) / scale, h: (y1 - y0) / scale };
}

/** Couleur du texte ou de l'icône : ce qui s'éloigne le plus du fond. */
function ink(px: Rgb[], bg: Rgb): Rgb | null {
  const far = px.map((c) => dist(c, bg)).sort((a, b) => b - a);
  const max = far[Math.floor(far.length * 0.004)] ?? 0;
  if (max < 40) return null;
  const core = px.filter((c) => dist(c, bg) >= max * 0.85);
  return core.length < 4 ? null : mean(core);
}

/* ---------- Comparaison ---------- */

/** Distance de recherche autour des endroits attendus, en points. */
const REACH = { firstY: 100, y: 48, x: 40 };

const ORIGIN: Shift = { dx: 0, dy: 0 };

export function compareScreens(design: Raster, real: Raster, boxes: Box[], options: Options): Comparison {
  const { scale } = options;
  const exact = options.exactFont ?? true;
  if (design.width !== real.width) throw new Error("les deux images doivent avoir la même largeur");
  const blur = exact ? 2 : 4;
  const a = edges(design, scale, blur);
  const b = edges(real, scale, blur);

  const children = new Map<string | null, Box[]>();
  for (const box of boxes) children.set(box.parent, [...(children.get(box.parent) ?? []), box]);
  const inside = (id: string): Box[] => (children.get(id) ?? []).flatMap((c) => [c, ...inside(c.id)]);
  /** Ce qui cache le fond : les conteneurs transparents laissent voir à travers. */
  const covers = (id: string): Box[] => (children.get(id) ?? []).flatMap((c) => (c.container && !c.hasBackground ? covers(c.id) : [c]));

  const results = new Map<string, ElementResult>();
  const count = { compared: 0, ignored: 0, offscreen: 0 };
  let statusBar: number | null = null;

  /**
   * Rend le décalage de l'élément, ou `null` s'il n'est pas sûr. `hint` : où
   * se trouve le contenu du parent, utile pour chercher, pas pour juger.
   */
  const visit = (box: Box, parentShift: Shift, previous: Shift | null, hint: Shift, root: boolean): Shift | null => {
    const visible: Rect = { x: Math.max(0, box.x), y: Math.max(0, box.y), w: 0, h: 0 };
    visible.w = Math.min(a.width, box.x + box.w) - visible.x;
    visible.h = Math.min(a.height, box.y + box.h) - visible.y;
    if (visible.w < 2 || visible.h < 2 || visible.w * visible.h < 0.5 * box.w * box.h) {
      count.offscreen += 1 + inside(box.id).length;
      return null;
    }
    if (box.ignored) {
      count.ignored++;
      return null;
    }
    const kids = children.get(box.id) ?? [];
    const cover = covers(box.id);
    const photos = inside(box.id).filter((c) => c.ignored);
    // Un conteneur transparent sert à placer ses enfants, il n'est pas jugé.
    const judged = root || !box.container || box.hasBackground;
    if (judged) count.compared++;
    const result: ElementResult = { id: box.id, findings: [] };
    results.set(box.id, result);

    const expected = [previous ?? parentShift, parentShift, ORIGIN, { dx: 0, dy: statusBar ?? 0 }];
    /** Écart avec tous les décalages attendus, axe par axe. */
    const unexpected = (at: Shift): Shift => {
      const off = (k: "dx" | "dy") => (expected.some((e) => Math.abs(at[k] - e[k]) <= TOLERANCE.move) ? 0 : at[k] - expected[0][k]);
      // Dans une autre police, un texte n'a pas la même largeur.
      return { dx: exact || !box.singleInk ? off("dx") : 0, dy: off("dy") };
    };
    const moved = (at: Shift) => {
      const by = unexpected(at);
      if (by.dx || by.dy) result.findings.push({ kind: "moved", ...by });
    };

    let shift = expected[0];
    let certain = false;
    let found = true;
    // La racine remplit l'écran : elle ne peut pas avoir bougé.
    const s = root ? null : sample(a, visible, photos);
    if (s) {
      const m = search(s, b, [...expected, hint], REACH.x, statusBar === null ? REACH.firstY : REACH.y);
      found = certain = m.score >= TOLERANCE.match;
      if (found) shift = { dx: m.dx, dy: m.dy };
      if (found && statusBar === null && judged) {
        // Le design commence en haut de l'écran ; le vrai, sous la barre d'état.
        const under = m.dy >= 20 && m.dy <= 70 && box.y < 80;
        statusBar = under ? m.dy : 0;
        expected.push({ dx: 0, dy: statusBar });
      }
      if (found && !box.container) {
        const other = box.text && m.score < TOLERANCE.text;
        const by = unexpected(shift);
        if (other && Math.max(Math.abs(by.dx), Math.abs(by.dy)) > TOLERANCE.nearby) {
          // Un autre texte, ailleurs : ce n'est pas lui.
          found = certain = false;
          shift = expected[0];
        } else if (exact && other) result.findings.push({ kind: "content" });
        else moved(shift);
      }
    }
    if (!found && !box.container) result.findings.push({ kind: "missing" });

    // Une carte est jugée sur ses quatre côtés, pas sur son contenu.
    let place = shift;
    if (box.container && judged && !root && found) {
      const [left, right, top, bottom] = (["left", "right", "top", "bottom"] as const).map((k) => sideShift(a, b, visible, k, [shift, expected[0]]));
      place = { dx: left ?? right ?? shift.dx, dy: top ?? bottom ?? shift.dy };
      moved(place);
      const grown = (from: number | null, to: number | null) => (from === null || to === null || Math.abs(to - from) <= TOLERANCE.move ? 0 : to - from);
      // En haut de l'écran, une barre grandit de la hauteur de la barre d'état : c'est voulu.
      const bar = visible.y < 1 ? (statusBar ?? 0) : 0;
      const [dw, dh] = [grown(left, right), grown(top, bottom === null ? null : bottom - bar)];
      if (dw || dh) result.findings.push({ kind: "resized", dw, dh });
    }

    if (found) {
      const size = result.findings.find((f) => f.kind === "resized");
      result.seen = { x: visible.x + place.dx, y: visible.y + place.dy, w: visible.w + (size?.dw ?? 0), h: visible.h + (size?.dh ?? 0) };
      // Barre du haut : sa couleur se lit sous la barre d'état.
      const read = box.container && visible.y < 1 ? { dx: place.dx, dy: statusBar ?? 0 } : place;
      // Fond propre : on évite les coins arrondis, où l'on voit ce qu'il y a derrière.
      const inset = box.hasBackground && !root ? Math.min(6, visible.w * 0.15, visible.h * 0.15) : 0;
      const inner = { x: visible.x + inset, y: visible.y + inset, w: visible.w - 2 * inset, h: visible.h - 2 * inset };
      const da = judged ? dominant(pixels(design, inner, cover, scale, 0, 0)) : null;
      const db = da && dominant(pixels(real, inner, cover, scale, read.dx, read.dy));
      if (da && db) {
        if (box.hasBackground && da.share > 0.35 && deltaE(da.color, db.color) > TOLERANCE.background) {
          result.findings.push({ kind: "background", expected: hex(da.color), seen: hex(db.color) });
        }
        if (box.singleInk) {
          const area = inkArea(design, inner, scale, da.color);
          const ia = ink(pixels(design, area, [], scale, 0, 0), da.color);
          const ib = ink(pixels(real, area, [], scale, place.dx, place.dy), db.color);
          if (ia && ib && deltaE(ia, ib) > TOLERANCE.ink) result.findings.push({ kind: "ink", expected: hex(ia), seen: hex(ib) });
        }
      }
    }

    let last: Shift | null = null;
    for (const kid of kids) last = visit(kid, found ? place : parentShift, last, found ? shift : hint, false) ?? last;

    // Tout le contenu d'un conteneur est introuvable : on ne le dit qu'une fois.
    const leaves = inside(box.id).filter((c) => !c.container && results.has(c.id));
    if (box.container && !root && leaves.length > (judged ? 0 : 1) && leaves.every((c) => results.get(c.id)!.findings[0]?.kind === "missing")) {
      for (const c of inside(box.id)) results.delete(c.id);
      result.findings = [{ kind: "missing" }];
      delete result.seen;
      return null;
    }
    return certain ? place : null;
  };

  for (const root of children.get(null) ?? []) visit(root, ORIGIN, null, ORIGIN, true);
  const differences = boxes.map((x) => results.get(x.id)).filter((r): r is ElementResult => !!r && r.findings.length > 0);
  return { differences, ...count, statusBar: statusBar ?? 0 };
}
